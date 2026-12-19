import { AppError } from "@/lib/errors";
import type { Brand, Project } from "@/types/domain";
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
  if (!project) throw new AppError("not_found", "This collection no longer exists.");
  return project;
}

export function ownedBrands(db: LocalDatabase): Brand[] {
  const userId = requireUserId(db);
  return db.brands.filter((brand) => brand.userId === userId);
}

export function findOwnedBrand(db: LocalDatabase, id: string): Brand {
  const brand = ownedBrands(db).find((candidate) => candidate.id === id);
  if (!brand) throw new AppError("not_found", "This brand no longer exists.");
  return brand;
}

/** Product addresses taken in a brand (product links are `/p/<brand>/<product>`, so they are unique per brand). */
export function brandProductSlugs(db: LocalDatabase, brandId: string): Set<string> {
  const projectIds = new Set(db.projects.filter((p) => p.brandId === brandId).map((p) => p.id));
  return new Set(db.products.filter((p) => projectIds.has(p.projectId)).map((p) => p.slug));
}

export function findOwnedProduct(db: LocalDatabase, id: string): LocalProductRecord {
  const userId = requireUserId(db);
  const product = db.products.find((candidate) => candidate.id === id && candidate.userId === userId);
  if (!product) throw new AppError("not_found", "This product no longer exists.");
  return product;
}
