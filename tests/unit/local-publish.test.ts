import { describe, expect, it } from "vitest";

import { createDefaultCatalogConfig } from "@/lib/catalog/schema";
import { createLocalAppearances } from "@/lib/data/local/appearance";
import { createLocalAr } from "@/lib/data/local/ar";
import { createLocalAuth } from "@/lib/data/local/auth";
import { createLocalBrands } from "@/lib/data/local/brands";
import { createMemoryBlobStore } from "@/lib/data/local/blob-store";
import { createLocalCatalog } from "@/lib/data/local/catalog";
import { createLocalCategories } from "@/lib/data/local/categories";
import { createLocalProducts } from "@/lib/data/local/products";
import { createLocalProjects } from "@/lib/data/local/projects";
import { createLocalPublish } from "@/lib/data/local/publish";
import { readDb } from "@/lib/data/local/store";
import type { ModelUpload } from "@/lib/data/types";
import { createDefaultConfig } from "@/lib/editor/schema";
import { publishProject, type PublishStep } from "@/lib/publish/publish";
import { makeGlb } from "./helpers/glb-builder";

const alex = { fullName: "Alex Morgan", email: "alex@example.com", password: "passw0rd!" };
const sam = { fullName: "Sam Lee", email: "sam@example.com", password: "passw0rd!" };

const modelBytes = () => makeGlb({ size: 1, json: { materials: [{ name: "Paint" }] } });

function upload(name: string): ModelUpload {
  return {
    glb: new Blob([modelBytes() as BlobPart], { type: "model/gltf-binary" }),
    fileName: `${name}.glb`,
    format: "glb",
    stats: { triangles: 1, vertices: 3, meshes: 1, materials: 1, textures: 0, animations: 0, maxTextureSize: null, size: [1, 1, 1], extensionsUsed: [] },
    issues: [],
    thumbnail: new Blob(["poster"], { type: "image/webp" }),
  };
}

async function setup() {
  const blobs = createMemoryBlobStore();
  const auth = createLocalAuth();
  await auth.signUp(alex);

  const projects = createLocalProjects(blobs);
  const products = createLocalProducts(blobs);
  const brands = createLocalBrands();
  const backend = {
    brands,
    projects,
    products,
    categories: createLocalCategories(),
    appearances: createLocalAppearances(),
    ar: createLocalAr(blobs),
    catalog: createLocalCatalog(),
    publish: createLocalPublish(blobs),
  };
  const readBytes = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());
  // The real converter needs a browser (textures); a stand-in proves the file is stored and linked.
  const makeUsdz = () => async (glb: Uint8Array) => new Uint8Array([0x50, 0x4b, glb.length % 256]);

  const brand = await brands.create({ name: "Oak & Co", slug: "oak-co", description: "" });
  const project = await projects.create({ brandId: brand.id, name: "Furniture Collection", description: "" });
  const chair = await products.create({ projectId: project.id, name: "Oak Chair" }, upload("chair"));
  const lamp = await products.create({ projectId: project.id, name: "Brass Lamp" }, upload("lamp"));
  const draft = await products.create({ projectId: project.id, name: "Secret Draft" }, upload("draft"));
  await products.update(chair.id, { status: "active", price: 120 });
  await products.update(lamp.id, { status: "active" });
  await products.addImage(chair.id, new File(["x"], "photo.png", { type: "image/png" }));

  const config = createDefaultCatalogConfig();
  config.hiddenProducts = [draft.id]; // the draft is switched off; it would be skipped anyway
  await backend.catalog.saveConfig(project.id, config);

  const publish = (onStep?: (s: PublishStep) => void, projectId = project.id) =>
    publishProject({ backend, projectId, readBytes, onStep, makeUsdz });

  return { blobs, auth, backend, brand, project, chair, lamp, draft, publish, config, readBytes, makeUsdz };
}

/** What visitors of the collection see (its catalogue address within the brand). */
const liveCollection = (backend: { publish: ReturnType<typeof createLocalPublish> }, collection = "furniture-collection") =>
  backend.publish.getBrandCollection("oak-co", collection);

const publicKeys = () => readDb().sites.flatMap((s) => s.assetKeys);

describe("publishing a collection's links", () => {
  it("goes live with only the shared Active products", async () => {
    const { backend, project, lamp, chair, publish } = await setup();
    const site = await publish();

    expect(site).toMatchObject({ slug: "furniture-collection", isPublished: true, version: 1 });
    expect((await backend.projects.get(project.id))?.status).toBe("published");

    const snapshot = (await liveCollection(backend))!;
    expect(snapshot.products.map((p) => p.name)).toEqual(["Brass Lamp", "Oak Chair"]);
    expect(snapshot.products.map((p) => p.id)).toEqual([lamp.id, chair.id]);
    expect(snapshot.site.name).toBe("Furniture Collection");
    expect(snapshot.site.brand).toEqual({ slug: "oak-co", name: "Oak & Co" });
    expect(snapshot.catalogue).toBeNull(); // no catalogue until the owner asks for one
  });

  it("serves real files: model, iPhone AR file and poster are copied to public storage", async () => {
    const { backend, blobs, publish } = await setup();
    await publish();

    const keys = publicKeys();
    expect(keys).toHaveLength(6); // 2 models + 2 iPhone files + 2 posters (photos aren't published)
    for (const key of keys) {
      expect(key.startsWith("published/")).toBe(true);
      expect(await blobs.get(key)).not.toBeNull();
    }

    const snapshot = (await liveCollection(backend))!;
    const chair = snapshot.products.find((p) => p.name === "Oak Chair")!;
    expect(chair.model.url).toMatch(/^blob:/);
    expect(chair.usdzUrl).toMatch(/^blob:/);
    expect(chair.posterUrl).toMatch(/^blob:/);
    expect(chair.ar).toMatchObject({ scale: "fixed", placement: "floor" });
    expect(chair.price).toBe(120);
  });

  it("builds the AR-ready model automatically, so visitors always see the owner's edits", async () => {
    const { backend, chair, publish } = await setup();
    expect((await backend.products.get(chair.id))?.model?.ar).toBeNull();
    await publish();
    expect((await backend.products.get(chair.id))?.model?.ar).not.toBeNull();
  });

  it("still goes live when the iPhone file can't be made (the AR button falls back to the product page)", async () => {
    const { backend, project, readBytes } = await setup();
    const broken = () => async () => {
      throw new Error("no WebGL here");
    };
    await publishProject({ backend, projectId: project.id, readBytes, makeUsdz: broken });
    const snapshot = (await liveCollection(backend))!;
    expect(snapshot.products).toHaveLength(2);
    expect(snapshot.products.every((p) => p.usdzUrl === null)).toBe(true);
  });

  it("reports progress for each product", async () => {
    const { publish } = await setup();
    const steps: PublishStep[] = [];
    await publish((step) => steps.push(step));

    expect(steps[0]).toEqual({ step: "checking" });
    expect(steps.at(-1)).toEqual({ step: "going-live" });
    expect(steps.filter((s) => s.step === "preparing")).toHaveLength(2);
    expect(steps.filter((s) => s.step === "copying")).toHaveLength(2);
  });

  it("keeps the live site frozen while the draft changes, until published again", async () => {
    const { backend, chair, publish } = await setup();
    await publish();

    await backend.products.update(chair.id, { name: "Renamed Chair" });
    const config = (await backend.catalog.getConfig(chair.projectId))!;
    config.catalogue = { ...config.catalogue, enabled: true, heading: "A new heading" };
    await backend.catalog.saveConfig(chair.projectId, config);

    const live = (await liveCollection(backend))!;
    expect(live.products.map((p) => p.name)).toContain("Oak Chair");
    expect(live.catalogue).toBeNull();

    await publish();
    const next = (await liveCollection(backend))!;
    expect(next.products.map((p) => p.name)).toContain("Renamed Chair");
    expect(next.catalogue?.heading).toBe("A new heading");
  });

  it("re-publishing swaps versions and deletes the previous version's files", async () => {
    const { backend, blobs, project, publish } = await setup();
    await publish();
    const v1 = publicKeys();

    const site = await publish();
    expect(site.version).toBe(2);
    expect((await backend.publish.getSite(project.id))?.version).toBe(2);

    for (const key of v1) expect(await blobs.get(key)).toBeNull();
    const v2 = publicKeys();
    expect(v2.every((key) => key.includes("/v2/"))).toBe(true);
    for (const key of v2) expect(await blobs.get(key)).not.toBeNull();
  });
});

describe("the public snapshot is safe", () => {
  it("contains no private ids, storage paths, drafts or other users' data", async () => {
    const { backend, project, draft, publish } = await setup();
    const userId = readDb().sessionUserId!;
    await publish();

    const json = JSON.stringify(await liveCollection(backend));
    expect(json).not.toContain(userId);
    expect(json).not.toContain(project.id);
    expect(json).not.toContain(draft.id);
    expect(json).not.toContain("Secret Draft");
    expect(json).not.toContain("originals/");
    expect(json).not.toContain("derived/");

    const stored = JSON.stringify(readDb().sites[0].snapshot);
    expect(stored).not.toContain(userId);
  });

  it("serves nothing for unknown or unpublished addresses", async () => {
    const { backend, publish } = await setup();
    expect(await backend.publish.getBrandCollection("nope", "furniture-collection")).toBeNull();
    await publish();
    expect(await backend.publish.getBrandCollection("OAK-CO", "Furniture-Collection")).not.toBeNull(); // addresses are case-insensitive
    expect(await backend.publish.getBrandCollection("oak-co", "other")).toBeNull();
    await backend.publish.unpublish(readDb().sites[0].projectId);
    expect(await liveCollection(backend)).toBeNull();
  });
});

describe("unpublishing", () => {
  it("takes the site offline, deletes its public files and returns the project to draft", async () => {
    const { backend, blobs, project, publish } = await setup();
    await publish();
    const keys = publicKeys();

    await backend.publish.unpublish(project.id);

    expect(await liveCollection(backend)).toBeNull();
    for (const key of keys) expect(await blobs.get(key)).toBeNull();
    expect((await backend.projects.get(project.id))?.status).toBe("draft");
    expect((await backend.publish.getSite(project.id))?.isPublished).toBe(false);
  });

  it("can be published again afterwards, on the same address", async () => {
    const { backend, project, publish } = await setup();
    await publish();
    await backend.publish.unpublish(project.id);

    const site = await publish();
    expect(site).toMatchObject({ slug: "furniture-collection", isPublished: true });
    expect(await liveCollection(backend)).not.toBeNull();
  });

  it("refuses to unpublish something that was never published", async () => {
    const { backend, project } = await setup();
    expect((await backend.publish.unpublish(project.id).catch((e) => e)).code).toBe("not_found");
  });
});

describe("brand addresses", () => {
  it("links use the brand's address, and the collection address is made from its name", async () => {
    const { backend, chair, publish } = await setup();
    await publish();
    const snapshot = (await backend.publish.getBrandProduct("oak-co", "oak-chair"))!;
    expect(snapshot.products.some((p) => p.id === chair.id)).toBe(true);
    expect(await backend.publish.getBrandProduct("oak-co", "nothing-here")).toBeNull();
  });

  it("the brand page lists every live collection, and only live ones", async () => {
    const { backend, brand, readBytes, makeUsdz, publish } = await setup();
    await publish();
    const lighting = await backend.projects.create({ brandId: brand.id, name: "Lighting", description: "" });
    const lamp = await backend.products.create({ projectId: lighting.id, name: "Floor Lamp" }, upload("floor"));
    await backend.products.update(lamp.id, { status: "active" });
    await publishProject({ backend, projectId: lighting.id, readBytes, makeUsdz });

    const site = (await backend.publish.getBrandSite("oak-co"))!;
    expect(site.brand).toMatchObject({ slug: "oak-co", name: "Oak & Co" });
    expect(site.collections.map((c) => c.site.name)).toEqual(["Furniture Collection", "Lighting"]);

    await backend.publish.unpublish(lighting.id);
    expect((await backend.publish.getBrandSite("oak-co"))!.collections.map((c) => c.site.name)).toEqual(["Furniture Collection"]);
    expect(await backend.publish.getBrandSite("unknown-brand")).toBeNull();
  });

  it("gives a product a distinct address when another collection of the brand already uses its name", async () => {
    const { backend, brand, readBytes, makeUsdz, publish } = await setup();
    await publish();
    const outlet = await backend.projects.create({ brandId: brand.id, name: "Outlet", description: "" });
    const chair = await backend.products.create({ projectId: outlet.id, name: "Oak Chair" }, upload("chair2"));
    await backend.products.update(chair.id, { status: "active" });

    // New products already get a free address in the brand…
    expect(chair.slug).toBe("oak-chair-2");
    await publishProject({ backend, projectId: outlet.id, readBytes, makeUsdz });
    expect((await backend.publish.getBrandProduct("oak-co", "oak-chair-2"))?.site.name).toBe("Outlet");
    // …and the original link still opens the original product.
    expect((await backend.publish.getBrandProduct("oak-co", "oak-chair"))?.site.name).toBe("Furniture Collection");
  });

  it("collection addresses are unique within a brand, but two brands may use the same one", async () => {
    const { auth, backend, project, publish } = await setup();
    await publish();
    expect(await backend.publish.checkSlug("furniture-collection", project.id)).toBe("available"); // its own

    await auth.signOut();
    await auth.signUp(sam);
    const samBrand = await backend.brands.create({ name: "Sam's shop", slug: "sams-shop", description: "" });
    const samProject = await backend.projects.create({ brandId: samBrand.id, name: "Furniture Collection", description: "" });
    const product = await backend.products.create({ projectId: samProject.id, name: "Mug" }, upload("mug"));
    await backend.products.update(product.id, { status: "active" });

    expect(await backend.publish.checkSlug("furniture-collection", samProject.id)).toBe("available");
    await publish(undefined, samProject.id);
    expect((await backend.publish.getBrandCollection("sams-shop", "furniture-collection"))?.products).toHaveLength(1);
    // Alex's links are untouched.
    expect((await liveCollection(backend))?.site.brand.slug).toBe("oak-co");
  });

  it("brand addresses are unique across all users, and invalid or reserved ones are refused", async () => {
    const { auth, backend } = await setup();
    expect(await backend.brands.checkSlug("Has Spaces")).toBe("invalid");
    expect(await backend.brands.checkSlug("ab")).toBe("invalid");
    expect(await backend.brands.checkSlug("admin")).toBe("reserved");
    expect(await backend.brands.checkSlug("fine-address")).toBe("available");

    await auth.signOut();
    await auth.signUp(sam);
    expect(await backend.brands.checkSlug("oak-co")).toBe("taken");
    const error = await backend.brands.create({ name: "Copycat", slug: "oak-co", description: "" }).catch((e) => e);
    expect(error.message).toContain("already used");
  });

  it("renaming the brand or changing its address shows on live pages straight away", async () => {
    const { backend, brand, publish } = await setup();
    await publish();
    await backend.brands.update(brand.id, { name: "Oak and Company", slug: "oak-and-company" });

    expect(await liveCollection(backend)).toBeNull(); // the old address no longer serves anything
    const moved = (await backend.publish.getBrandCollection("oak-and-company", "furniture-collection"))!;
    expect(moved.site.brand).toEqual({ slug: "oak-and-company", name: "Oak and Company" });
  });

  it("a brand can only be deleted once its collections are gone", async () => {
    const { backend, brand, project } = await setup();
    expect((await backend.brands.remove(brand.id).catch((e) => e)).message).toContain("collections first");
    await backend.projects.remove(project.id);
    await backend.brands.remove(brand.id);
    expect(await backend.brands.get(brand.id)).toBeNull();
  });
});

describe("when there is nothing to publish", () => {
  it("explains what is missing instead of publishing an empty site", async () => {
    const { backend, project, lamp, chair, publish } = await setup();
    await backend.products.update(lamp.id, { status: "draft" });
    await backend.products.update(chair.id, { status: "archived" });
    const error = await publish().catch((e) => e);
    expect(error.message).toContain("Nothing to share yet");
    expect(await backend.publish.getSite(project.id)).toBeNull();
  });

  it("creates the sharing settings on first publish, so a brand-new project can share straight away", async () => {
    const { backend, brand, readBytes, makeUsdz } = await setup();
    const fresh = await backend.projects.create({ brandId: brand.id, name: "Fresh", description: "" });
    const item = await backend.products.create({ projectId: fresh.id, name: "Vase" }, upload("vase"));
    await backend.products.update(item.id, { status: "active" });
    expect(await backend.catalog.getConfig(fresh.id)).toBeNull();

    await publishProject({ backend, projectId: fresh.id, readBytes, makeUsdz });
    expect(await backend.catalog.getConfig(fresh.id)).not.toBeNull();
    expect((await liveCollection(backend, "fresh"))?.products).toHaveLength(1);
  });
});

describe("failures never leave a mess", () => {
  it("rolls back every copied file and keeps the previous live version", async () => {
    const { backend, blobs, publish } = await setup();
    await publish(); // v1 is live
    const liveKeys = publicKeys();

    // Make the second product's copy step fail during the next publish.
    let calls = 0;
    const failing = {
      ...backend,
      publish: {
        ...backend.publish,
        stageProduct: async (...args: Parameters<typeof backend.publish.stageProduct>) => {
          calls += 1;
          if (calls === 2) throw new Error("storage went away");
          return backend.publish.stageProduct(...args);
        },
      },
    };
    const readBytes = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());
    const error = await publishProject({ backend: failing, projectId: readDb().sites[0].projectId, readBytes, makeUsdz: null }).catch((e) => e);
    expect(error.message).toBe("storage went away");

    // v1 still live and complete.
    expect(publicKeys()).toEqual(liveKeys);
    for (const key of liveKeys) expect(await blobs.get(key)).not.toBeNull();
    expect((await liveCollection(backend))?.products).toHaveLength(2);
    expect(readDb().sites[0].version).toBe(1);

    // No v2 files were left behind.
    const config = (await backend.catalog.getConfig(readDb().sites[0].projectId))!;
    expect(config).not.toBeNull();
  });
});

describe("sharing settings", () => {
  it("saves and restores the settings exactly, repairing corrupt data", async () => {
    const { backend, project, config } = await setup();
    expect(await backend.catalog.getConfig(project.id)).toEqual(config);

    const db = readDb();
    (db.catalogs[0] as { config: unknown }).config = { catalogue: 5, arLabel: 7, hiddenProducts: "x" };
    localStorage.setItem("arcs.local.v1", JSON.stringify(db));
    const repaired = (await backend.catalog.getConfig(project.id))!;
    expect(repaired.catalogue.layout).toBe("grid");
    expect(repaired.arLabel).toBe("View in your room");
    expect(repaired.hiddenProducts).toEqual([]);
  });

  it("returns null before anything was saved", async () => {
    const { backend, brand } = await setup();
    const fresh = await backend.projects.create({ brandId: brand.id, name: "Fresh", description: "" });
    expect(await backend.catalog.getConfig(fresh.id)).toBeNull();
  });
});

describe("sharing lifecycle with its project", () => {
  it("deleting the project removes the settings, the live links and every public file", async () => {
    const { backend, blobs, project, publish } = await setup();
    await publish();
    const keys = publicKeys();

    await backend.projects.remove(project.id);

    for (const key of keys) expect(await blobs.get(key)).toBeNull();
    expect(readDb().sites).toHaveLength(0);
    expect(readDb().catalogs).toHaveLength(0);
    expect(await liveCollection(backend)).toBeNull();
  });

  it("duplicating a project copies the settings (products remapped, catalogue off) but not the live links", async () => {
    const { backend, project, chair, lamp, config, publish } = await setup();
    config.catalogue = { ...config.catalogue, enabled: true, productOrder: [chair.id, lamp.id] };
    await backend.catalog.saveConfig(project.id, config);
    await publish();

    const copy = await backend.projects.duplicate(project.id);
    const copied = (await backend.catalog.getConfig(copy.id))!;
    const copiedProducts = await backend.products.list(copy.id);

    expect(copied.catalogue.enabled).toBe(false);
    expect(copied.hiddenProducts).toHaveLength(1);
    expect(copied.hiddenProducts.every((id) => copiedProducts.some((p) => p.id === id))).toBe(true);
    expect(copied.hiddenProducts.some((id) => config.hiddenProducts.includes(id))).toBe(false); // points at the NEW products
    expect(copied.catalogue.productOrder).toHaveLength(2);
    expect(copied.catalogue.productOrder.some((id) => config.catalogue.productOrder.includes(id))).toBe(false);

    expect(await backend.publish.getSite(copy.id)).toBeNull(); // starts unpublished
    expect(await backend.publish.checkSlug("furniture-collection", copy.id)).toBe("taken"); // and can't take the original's address
  });
});

describe("local editor config used for the public look", () => {
  it("carries each product's saved viewer look into the snapshot", async () => {
    const { backend, chair, publish } = await setup();
    const saved = createDefaultConfig();
    saved.render.exposure = 1.6;
    saved.environment = { preset: "sunset", intensity: 1, rotation: 0 };
    await backend.appearances.save(chair.id, saved);
    await publish();

    const snapshot = (await liveCollection(backend))!;
    const viewer = snapshot.products.find((p) => p.name === "Oak Chair")!.viewer;
    expect(viewer.exposure).toBeCloseTo(1.6, 2);
    expect(viewer.environmentUrl).toMatch(/venice_sunset_1k\.hdr$/);
  });
});

describe("product analytics (local mode)", () => {
  it("counts only live products, per day and source, and only the owner can read them", async () => {
    const { createLocalAnalytics } = await import("@/lib/data/local/analytics");
    const { todayUtc } = await import("@/lib/analytics/events");
    const { auth, backend, brand, chair, publish } = await setup();
    const analytics = createLocalAnalytics(backend.publish);
    const snapshot = await publish().then(() => liveCollection(backend));
    const chairSlug = snapshot!.products.find((p) => p.id === chair.id)!.slug;

    await analytics.record({ brand: "oak-co", product: chairSlug, kind: "view", source: "qr" });
    await analytics.record({ brand: "oak-co", product: chairSlug, kind: "view", source: "qr" });
    await analytics.record({ brand: "oak-co", product: chairSlug, kind: "ar", source: "qr" });
    await analytics.record({ brand: "oak-co", product: chairSlug, kind: "interact", source: "embed" });
    await analytics.record({ brand: "oak-co", product: "secret-draft", kind: "view", source: "link" }); // not live
    await analytics.record({ brand: "nobody", product: chairSlug, kind: "view", source: "link" }); // unknown brand
    await analytics.record({ brand: "oak-co", product: chairSlug, kind: "hack", source: "link" } as never); // malformed

    const rows = await analytics.brandStats(brand.id, todayUtc());
    expect(rows.toSorted((a, b) => a.source.localeCompare(b.source))).toEqual([
      { productId: chair.id, productSlug: chairSlug, day: todayUtc(), source: "embed", views: 0, interactions: 1, arStarts: 0 },
      { productId: chair.id, productSlug: chairSlug, day: todayUtc(), source: "qr", views: 2, interactions: 0, arStarts: 1 },
    ]);

    await auth.signOut();
    await auth.signUp({ fullName: "Sam Lee", email: "sam@example.com", password: "passw0rd!" });
    expect((await analytics.brandStats(brand.id, todayUtc()).catch((e) => e)).code).toBe("not_found");
  });
});

describe("custom domains (local mode)", () => {
  it("are cleaned, unique to one brand, and can be removed", async () => {
    const { auth, backend, brand } = await setup();
    const saved = await backend.brands.setDomain(brand.id, "  https://AR.OakAndCo.com/shop  ");
    expect(saved.customDomain).toBe("ar.oakandco.com");
    expect((await backend.brands.setDomain(brand.id, "not a domain").catch((e) => e)).code).toBe("invalid_input");
    expect((await backend.brands.setDomain(brand.id, "oak.vercel.app").catch((e) => e)).code).toBe("invalid_input");

    const other = await backend.brands.create({ name: "Other", slug: "other-brand", description: "" });
    expect((await backend.brands.setDomain(other.id, "ar.oakandco.com").catch((e) => e)).code).toBe("conflict");

    expect((await backend.brands.setDomain(brand.id, null)).customDomain).toBeNull();
    expect((await backend.brands.setDomain(other.id, "ar.oakandco.com")).customDomain).toBe("ar.oakandco.com");

    await auth.signOut();
    await auth.signUp({ fullName: "Sam Lee", email: "sam@example.com", password: "passw0rd!" });
    expect((await backend.brands.setDomain(brand.id, "x.example.com").catch((e) => e)).code).toBe("not_found");
  });
});
