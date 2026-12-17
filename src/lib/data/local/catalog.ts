import { parseCatalogConfig } from "@/lib/catalog/schema";
import type { CatalogRepository } from "../types";
import { findOwnedProject, requireUserId } from "./guards";
import { newId, readDb, updateDb } from "./store";

export function createLocalCatalog(): CatalogRepository {
  return {
    async getConfig(projectId) {
      const db = readDb();
      findOwnedProject(db, projectId);
      const record = db.catalogs.find((c) => c.projectId === projectId);
      return record ? parseCatalogConfig(record.config) : null;
    },

    async saveConfig(projectId, config) {
      updateDb((db) => {
        const userId = requireUserId(db);
        findOwnedProject(db, projectId);
        const validated = parseCatalogConfig(structuredClone(config));
        const now = new Date().toISOString();
        const existing = db.catalogs.find((c) => c.projectId === projectId);
        if (existing) {
          existing.config = validated;
          existing.updatedAt = now;
        } else {
          db.catalogs.push({ userId, projectId, publicId: newId(), config: validated, updatedAt: now });
        }
      });
    },
  };
}
