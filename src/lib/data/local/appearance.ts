import { AppError } from "@/lib/errors";
import { parseEditorConfig, parseLook, type EditorConfig, type Look } from "@/lib/editor/schema";
import { copyName } from "@/lib/utils/names";
import type { AppearanceRepository, LookPreset, LookPresetRepository } from "../types";
import { findOwnedProduct, findOwnedProject, requireUserId } from "./guards";
import { newId, readDb, updateDb, type LocalDatabase, type LocalLookPresetRecord } from "./store";

export function createLocalAppearances(): AppearanceRepository {
  return {
    async get(productId) {
      const db = readDb();
      findOwnedProduct(db, productId);
      const record = db.appearances.find((a) => a.productId === productId);
      // Re-validate on read: stored data may predate the current schema.
      return record
        ? { productId, config: parseEditorConfig(record.config), updatedAt: record.updatedAt }
        : null;
    },

    async save(productId, config: EditorConfig) {
      return updateDb((db) => {
        const userId = requireUserId(db);
        const product = findOwnedProduct(db, productId);
        const now = new Date().toISOString();
        const validated = parseEditorConfig(structuredClone(config));

        const existing = db.appearances.find((a) => a.productId === productId);
        if (existing) {
          existing.config = validated;
          existing.updatedAt = now;
        } else {
          db.appearances.push({ userId, projectId: product.projectId, productId, config: validated, updatedAt: now });
        }
        return { productId, config: validated, updatedAt: now };
      });
    },

    async clear(productId) {
      updateDb((db) => {
        findOwnedProduct(db, productId);
        db.appearances = db.appearances.filter((a) => a.productId !== productId);
      });
    },
  };
}

function toPreset(record: LocalLookPresetRecord): LookPreset {
  return {
    id: record.id,
    projectId: record.projectId,
    name: record.name,
    look: parseLook(record.look),
    createdAt: record.createdAt,
  };
}

const DUPLICATE_MESSAGE = "A preset with that name already exists in this project.";

export function createLocalLookPresets(): LookPresetRepository {
  const nameTaken = (db: LocalDatabase, projectId: string, name: string, exceptId?: string) =>
    db.lookPresets.some(
      (p) => p.projectId === projectId && p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase(),
    );

  function findOwnedPreset(db: LocalDatabase, id: string): LocalLookPresetRecord {
    const userId = requireUserId(db);
    const preset = db.lookPresets.find((p) => p.id === id && p.userId === userId);
    if (!preset) throw new AppError("not_found", "This preset no longer exists.");
    return preset;
  }

  return {
    async list(projectId) {
      const db = readDb();
      const userId = requireUserId(db);
      findOwnedProject(db, projectId);
      return db.lookPresets
        .filter((p) => p.projectId === projectId && p.userId === userId)
        .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map(toPreset);
    },

    async create(projectId, name, look: Look) {
      return updateDb((db) => {
        const userId = requireUserId(db);
        findOwnedProject(db, projectId);
        if (nameTaken(db, projectId, name)) throw new AppError("conflict", DUPLICATE_MESSAGE);

        const record: LocalLookPresetRecord = {
          id: newId(),
          userId,
          projectId,
          name,
          look: parseLook(structuredClone(look)),
          createdAt: new Date().toISOString(),
        };
        db.lookPresets.push(record);
        return toPreset(record);
      });
    },

    async rename(id, name) {
      return updateDb((db) => {
        const preset = findOwnedPreset(db, id);
        if (nameTaken(db, preset.projectId, name, id)) throw new AppError("conflict", DUPLICATE_MESSAGE);
        preset.name = name;
        return toPreset(preset);
      });
    },

    async duplicate(id) {
      return updateDb((db) => {
        const source = findOwnedPreset(db, id);
        const taken = db.lookPresets.filter((p) => p.projectId === source.projectId).map((p) => p.name);
        const record: LocalLookPresetRecord = {
          ...structuredClone(source),
          id: newId(),
          name: copyName(source.name, taken),
          createdAt: new Date().toISOString(),
        };
        db.lookPresets.push(record);
        return toPreset(record);
      });
    },

    async remove(id) {
      updateDb((db) => {
        findOwnedPreset(db, id);
        db.lookPresets = db.lookPresets.filter((p) => p.id !== id);
      });
    },
  };
}
