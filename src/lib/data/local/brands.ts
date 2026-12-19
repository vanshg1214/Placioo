import { createDefaultBrandSite, parseBrandSiteConfig } from "@/lib/brand-site/schema";
import { newKitToken } from "@/lib/delivery/kit-token";
import { RESERVED_SLUGS, validateSiteSlug } from "@/lib/catalog/slug";
import { appHost, normalizeDomain } from "@/lib/domains";
import { AppError } from "@/lib/errors";
import type { Brand } from "@/types/domain";
import type { BrandRepository, SlugStatus } from "../types";
import { findOwnedBrand, ownedBrands, requireUserId } from "./guards";
import { newId, readDb, updateDb, type LocalDatabase } from "./store";

function slugStatus(db: LocalDatabase, slug: string, brandId?: string): SlugStatus {
  if (validateSiteSlug(slug)) return RESERVED_SLUGS.includes(slug) ? "reserved" : "invalid";
  // Addresses are global: another brand (of any user) holding it makes it taken.
  return db.brands.some((b) => b.slug === slug && b.id !== brandId) ? "taken" : "available";
}

function requireFreeSlug(db: LocalDatabase, slug: string, brandId?: string): void {
  const status = slugStatus(db, slug, brandId);
  if (status === "taken") throw new AppError("conflict", "That address is already used by another brand. Please choose a different one.");
  if (status !== "available") throw new AppError("invalid_input", validateSiteSlug(slug) ?? "That address isn't valid.");
}

/** A copy for callers; brands saved before websites existed get the default website. */
const toBrand = (brand: Brand): Brand => ({
  ...brand,
  site: parseBrandSiteConfig(brand.site),
  kitToken: brand.kitToken ?? null,
  customDomain: brand.customDomain ?? null,
});

export function createLocalBrands(): BrandRepository {
  return {
    async list() {
      return ownedBrands(readDb())
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map(toBrand);
    },

    async get(id) {
      const brand = ownedBrands(readDb()).find((b) => b.id === id);
      return brand ? toBrand(brand) : null;
    },

    async create({ name, slug, description }) {
      return updateDb((db) => {
        const userId = requireUserId(db);
        requireFreeSlug(db, slug);
        const now = new Date().toISOString();
        const brand: Brand = { id: newId(), userId, name, slug, description, site: createDefaultBrandSite(), kitToken: null, customDomain: null, createdAt: now, updatedAt: now };
        db.brands.push(brand);
        return toBrand(brand);
      });
    },

    async update(id, input) {
      return updateDb((db) => {
        const brand = findOwnedBrand(db, id);
        if (input.slug !== undefined && input.slug !== brand.slug) {
          requireFreeSlug(db, input.slug, id);
          brand.slug = input.slug;
        }
        if (input.name !== undefined) brand.name = input.name;
        if (input.description !== undefined) brand.description = input.description;
        brand.updatedAt = new Date().toISOString();
        return toBrand(brand);
      });
    },

    async saveSite(id, site) {
      return updateDb((db) => {
        const brand = findOwnedBrand(db, id);
        brand.site = parseBrandSiteConfig(site);
        brand.updatedAt = new Date().toISOString();
        return toBrand(brand);
      });
    },

    async setKitLink(id, action) {
      return updateDb((db) => {
        const brand = findOwnedBrand(db, id);
        if (action === "remove") brand.kitToken = null;
        else if (action === "replace" || !brand.kitToken) brand.kitToken = newKitToken();
        brand.updatedAt = new Date().toISOString();
        return toBrand(brand);
      });
    },

    async setDomain(id, input) {
      return updateDb((db) => {
        const brand = findOwnedBrand(db, id);
        if (input === null) brand.customDomain = null;
        else {
          const result = normalizeDomain(input, appHost());
          if ("error" in result) throw new AppError("invalid_input", result.error);
          if (db.brands.some((b) => b.id !== id && b.customDomain === result.domain)) {
            throw new AppError("conflict", "That domain is already connected to another brand.");
          }
          brand.customDomain = result.domain;
        }
        brand.updatedAt = new Date().toISOString();
        return toBrand(brand);
      });
    },

    async remove(id) {
      updateDb((db) => {
        findOwnedBrand(db, id);
        if (db.projects.some((p) => p.brandId === id)) {
          throw new AppError("conflict", "Delete the brand's collections first.");
        }
        db.brands = db.brands.filter((b) => b.id !== id);
      });
    },

    async checkSlug(slug, brandId) {
      const db = readDb();
      requireUserId(db);
      return slugStatus(db, slug, brandId);
    },
  };
}
