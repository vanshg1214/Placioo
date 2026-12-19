import { uniqueSlug } from "@/lib/utils/slug";
import type { ActivityAction, Project } from "@/types/domain";
import type { ProjectRepository } from "../types";
import { blobUrl, forgetBlobUrls, getDefaultBlobStore, type BlobStore } from "./blob-store";
import { findOwnedBrand, findOwnedProject, ownedProjects, requireUserId } from "./guards";
import { cloneProjectContent, projectBlobKeys, type BlobCopy } from "./project-content";
import { newId, readDb, updateDb, type LocalDatabase } from "./store";

const MAX_ACTIVITY_ENTRIES = 200;
const COPY_SUFFIX = " (copy)";
const NAME_MAX = 80;

function logActivity(db: LocalDatabase, action: ActivityAction, project: Project): void {
  db.activity.unshift({
    id: newId(),
    userId: requireUserId(db),
    action,
    projectId: project.id,
    projectName: project.name,
    createdAt: new Date().toISOString(),
  });
  db.activity.length = Math.min(db.activity.length, MAX_ACTIVITY_ENTRIES);
}

function takenSlugs(db: LocalDatabase): Set<string> {
  return new Set(ownedProjects(db).map((p) => p.slug));
}

function createProjectRecord(db: LocalDatabase, brandId: string, name: string, description: string): Project {
  const now = new Date().toISOString();
  return {
    id: newId(),
    userId: requireUserId(db),
    brandId,
    name,
    slug: uniqueSlug(name, takenSlugs(db)),
    description,
    thumbnailUrl: null,
    status: "draft",
    modelCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function createLocalProjects(blobs: BlobStore = getDefaultBlobStore()): ProjectRepository {
  /** Adds the derived fields (model count, cover image) the stored record doesn't keep. */
  async function present(db: LocalDatabase, project: Project): Promise<Project> {
    const products = db.products.filter((p) => p.projectId === project.id);
    const cover = products
      .filter((p) => p.thumbnailKey)
      .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

    return {
      ...project,
      modelCount: products.length,
      thumbnailUrl: await blobUrl(blobs, cover?.thumbnailKey ?? null),
    };
  }

  async function copyBlobs(copies: readonly BlobCopy[]): Promise<void> {
    for (const { from, to } of copies) await blobs.copy(from, to);
  }

  return {
    async list() {
      const db = readDb();
      const sorted = ownedProjects(db).toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return Promise.all(sorted.map((project) => present(db, project)));
    },

    async get(id) {
      const db = readDb();
      const project = ownedProjects(db).find((p) => p.id === id);
      return project ? present(db, project) : null;
    },

    async create({ brandId, name, description }) {
      const created = updateDb((db) => {
        findOwnedBrand(db, brandId);
        const project = createProjectRecord(db, brandId, name, description);
        db.projects.push(project);
        logActivity(db, "project.created", project);
        return project;
      });
      return present(readDb(), created);
    },

    async update(id, input) {
      const updated = updateDb((db) => {
        const project = findOwnedProject(db, id);
        const previousName = project.name;

        if (input.name !== undefined) project.name = input.name;
        if (input.description !== undefined) project.description = input.description;
        project.updatedAt = new Date().toISOString();

        if (project.name !== previousName) logActivity(db, "project.renamed", project);
        return { ...project };
      });
      return present(readDb(), updated);
    },

    async duplicate(id) {
      const { copy, copies } = updateDb((db) => {
        const source = findOwnedProject(db, id);
        const name = `${source.name.slice(0, NAME_MAX - COPY_SUFFIX.length)}${COPY_SUFFIX}`;
        const created = createProjectRecord(db, source.brandId, name, source.description);
        db.projects.push(created);
        const fileCopies = cloneProjectContent(db, requireUserId(db), source.id, created.id);
        logActivity(db, "project.duplicated", created);
        return { copy: { ...created }, copies: fileCopies };
      });

      await copyBlobs(copies);
      return present(readDb(), copy);
    },

    async remove(id) {
      const keys = updateDb((db) => {
        const project = findOwnedProject(db, id);
        const collected = projectBlobKeys(db, id);
        logActivity(db, "project.deleted", project);

        db.projects = db.projects.filter((p) => p.id !== id);
        db.categories = db.categories.filter((c) => c.projectId !== id);
        db.products = db.products.filter((p) => p.projectId !== id);
        db.assets = db.assets.filter((a) => a.projectId !== id);
        db.images = db.images.filter((i) => i.projectId !== id);
        db.appearances = db.appearances.filter((a) => a.projectId !== id);
        db.lookPresets = db.lookPresets.filter((p) => p.projectId !== id);
        db.arConfigs = db.arConfigs.filter((a) => a.projectId !== id);
        db.catalogs = db.catalogs.filter((c) => c.projectId !== id);
        db.sites = db.sites.filter((s) => s.projectId !== id);
        // Keep the log entry but detach it from the deleted project.
        db.activity = db.activity.map((entry) =>
          entry.projectId === id ? { ...entry, projectId: null } : entry,
        );
        return collected;
      });

      forgetBlobUrls(keys);
      await blobs.remove(keys);
    },

    async recentActivity(limit) {
      const db = readDb();
      const userId = requireUserId(db);
      return db.activity
        .filter((entry) => entry.userId === userId)
        .slice(0, limit)
        .map(({ id, action, projectId, projectName, createdAt }) => ({
          id,
          action,
          projectId,
          projectName,
          createdAt,
        }));
    },
  };
}
