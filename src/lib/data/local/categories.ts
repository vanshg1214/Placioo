import { AppError } from "@/lib/errors";
import type { Category } from "@/types/domain";
import type { CategoryRepository } from "../types";
import { findOwnedProject, requireUserId } from "./guards";
import { newId, readDb, updateDb, type LocalCategoryRecord, type LocalDatabase } from "./store";

const DUPLICATE_MESSAGE = "A category with that name already exists in this project.";

function toCategory(record: LocalCategoryRecord): Category {
  return {
    id: record.id,
    projectId: record.projectId,
    name: record.name,
    sortOrder: record.sortOrder,
  };
}

function findOwnedCategory(db: LocalDatabase, id: string): LocalCategoryRecord {
  const userId = requireUserId(db);
  const category = db.categories.find((c) => c.id === id && c.userId === userId);
  if (!category) throw new AppError("not_found", "This category no longer exists.");
  return category;
}

function nameTaken(db: LocalDatabase, projectId: string, name: string, exceptId?: string): boolean {
  const lower = name.toLowerCase();
  return db.categories.some(
    (c) => c.projectId === projectId && c.id !== exceptId && c.name.toLowerCase() === lower,
  );
}

export function createLocalCategories(): CategoryRepository {
  return {
    async list(projectId) {
      const db = readDb();
      const userId = requireUserId(db);
      findOwnedProject(db, projectId);
      return db.categories
        .filter((c) => c.projectId === projectId && c.userId === userId)
        .toSorted((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
        .map(toCategory);
    },

    async create(projectId, name) {
      return updateDb((db) => {
        const userId = requireUserId(db);
        findOwnedProject(db, projectId);
        if (nameTaken(db, projectId, name)) throw new AppError("conflict", DUPLICATE_MESSAGE);

        const siblings = db.categories.filter((c) => c.projectId === projectId);
        const record: LocalCategoryRecord = {
          id: newId(),
          userId,
          projectId,
          name,
          sortOrder: Math.max(-1, ...siblings.map((c) => c.sortOrder)) + 1,
        };
        db.categories.push(record);
        return toCategory(record);
      });
    },

    async rename(id, name) {
      return updateDb((db) => {
        const category = findOwnedCategory(db, id);
        if (nameTaken(db, category.projectId, name, id)) throw new AppError("conflict", DUPLICATE_MESSAGE);
        category.name = name;
        return toCategory(category);
      });
    },

    async remove(id) {
      updateDb((db) => {
        const category = findOwnedCategory(db, id);
        db.categories = db.categories.filter((c) => c.id !== id);
        for (const product of db.products) {
          if (product.categoryId === category.id) product.categoryId = null;
        }
      });
    },
  };
}
