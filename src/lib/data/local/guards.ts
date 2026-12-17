import { AppError } from "@/lib/errors";
import type { Project } from "@/types/domain";
import type { LocalDatabase, LocalProductRecord } from "./store";

/**
 * Signed-in user id, or an "unauthorized" AppError. A suspended account gets a
 * "suspended" error, mirroring the database's restrictive policies.
 */
export function requireUserId(db: LocalDatabase): string {
  if (!db.sessionUserId) throw new AppError("unauthorized", "Please sign in to continue.");
  const sessionUserId = db.sessionUserId;
  if (db.users.find((u) => u.id === sessionUserId)?.status === "suspended") {
    throw new AppError("suspended", "Your account is suspended.");
  }
  return sessionUserId;
}

export function ownedProjects(db: LocalDatabase): Project[] {
  const userId = requireUserId(db);
  return db.projects.filter((project) => project.userId === userId);
}

export function findOwnedProject(db: LocalDatabase, id: string): Project {
  const project = ownedProjects(db).find((candidate) => candidate.id === id);
  if (!project) throw new AppError("not_found", "This project no longer exists.");
  return project;
}

export function findOwnedProduct(db: LocalDatabase, id: string): LocalProductRecord {
  const userId = requireUserId(db);
  const product = db.products.find((candidate) => candidate.id === id && candidate.userId === userId);
  if (!product) throw new AppError("not_found", "This product no longer exists.");
  return product;
}
