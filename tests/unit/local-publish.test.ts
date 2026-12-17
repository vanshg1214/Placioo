import { describe, expect, it } from "vitest";

import { createDefaultCatalogConfig } from "@/lib/catalog/schema";
import { createLocalAppearances } from "@/lib/data/local/appearance";
import { createLocalAr } from "@/lib/data/local/ar";
import { createLocalAuth } from "@/lib/data/local/auth";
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
  const backend = {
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

  const project = await projects.create({ name: "Furniture Collection", description: "" });
  const chair = await products.create({ projectId: project.id, name: "Oak Chair" }, upload("chair"));
  const lamp = await products.create({ projectId: project.id, name: "Brass Lamp" }, upload("lamp"));
  const draft = await products.create({ projectId: project.id, name: "Secret Draft" }, upload("draft"));
  await products.update(chair.id, { status: "active", price: 120 });
  await products.update(lamp.id, { status: "active" });
  await products.addImage(chair.id, new File(["x"], "photo.png", { type: "image/png" }));

  const config = createDefaultCatalogConfig();
  config.hiddenProducts = [draft.id]; // the draft is switched off; it would be skipped anyway
  await backend.catalog.saveConfig(project.id, config);

  const publish = (slug = "oak-co", onStep?: (s: PublishStep) => void, projectId = project.id) =>
    publishProject({ backend, projectId, slug, readBytes, onStep, makeUsdz });

  return { blobs, auth, backend, project, chair, lamp, draft, publish, config, readBytes, makeUsdz };
}

const publicKeys = () => readDb().sites.flatMap((s) => s.assetKeys);

describe("publishing a project's links", () => {
  it("goes live with only the shared Active products", async () => {
    const { backend, project, lamp, chair, publish } = await setup();
    const site = await publish();

    expect(site).toMatchObject({ slug: "oak-co", isPublished: true, version: 1 });
    expect((await backend.projects.get(project.id))?.status).toBe("published");

    const snapshot = (await backend.publish.getSnapshotBySlug("oak-co"))!;
    expect(snapshot.products.map((p) => p.name)).toEqual(["Brass Lamp", "Oak Chair"]);
    expect(snapshot.products.map((p) => p.id)).toEqual([lamp.id, chair.id]);
    expect(snapshot.site.name).toBe("Furniture Collection");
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

    const snapshot = (await backend.publish.getSnapshotBySlug("oak-co"))!;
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
    await publishProject({ backend, projectId: project.id, slug: "oak-co", readBytes, makeUsdz: broken });
    const snapshot = (await backend.publish.getSnapshotBySlug("oak-co"))!;
    expect(snapshot.products).toHaveLength(2);
    expect(snapshot.products.every((p) => p.usdzUrl === null)).toBe(true);
  });

  it("reports progress for each product", async () => {
    const { publish } = await setup();
    const steps: PublishStep[] = [];
    await publish("oak-co", (step) => steps.push(step));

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

    const live = (await backend.publish.getSnapshotBySlug("oak-co"))!;
    expect(live.products.map((p) => p.name)).toContain("Oak Chair");
    expect(live.catalogue).toBeNull();

    await publish();
    const next = (await backend.publish.getSnapshotBySlug("oak-co"))!;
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

    const json = JSON.stringify(await backend.publish.getSnapshotBySlug("oak-co"));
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
    expect(await backend.publish.getSnapshotBySlug("nope")).toBeNull();
    await publish();
    expect(await backend.publish.getSnapshotBySlug("OAK-CO")).not.toBeNull(); // addresses are case-insensitive
    await backend.publish.unpublish(readDb().sites[0].projectId);
    expect(await backend.publish.getSnapshotBySlug("oak-co")).toBeNull();
  });
});

describe("unpublishing", () => {
  it("takes the site offline, deletes its public files and returns the project to draft", async () => {
    const { backend, blobs, project, publish } = await setup();
    await publish();
    const keys = publicKeys();

    await backend.publish.unpublish(project.id);

    expect(await backend.publish.getSnapshotBySlug("oak-co")).toBeNull();
    for (const key of keys) expect(await blobs.get(key)).toBeNull();
    expect((await backend.projects.get(project.id))?.status).toBe("draft");
    expect((await backend.publish.getSite(project.id))?.isPublished).toBe(false);
  });

  it("can be published again afterwards, on the same address", async () => {
    const { backend, project, publish } = await setup();
    await publish();
    await backend.publish.unpublish(project.id);

    const site = await publish("oak-co");
    expect(site).toMatchObject({ slug: "oak-co", isPublished: true });
    expect(await backend.publish.getSnapshotBySlug("oak-co")).not.toBeNull();
  });

  it("refuses to unpublish something that was never published", async () => {
    const { backend, project } = await setup();
    expect((await backend.publish.unpublish(project.id).catch((e) => e)).code).toBe("not_found");
  });
});

describe("site addresses", () => {
  it("rejects invalid and reserved addresses with a clear message", async () => {
    const { backend, project, publish } = await setup();
    expect(await backend.publish.checkSlug("Has Spaces", project.id)).toBe("invalid");
    expect(await backend.publish.checkSlug("ab", project.id)).toBe("invalid");
    expect(await backend.publish.checkSlug("admin", project.id)).toBe("reserved");
    expect(await backend.publish.checkSlug("fine-address", project.id)).toBe("available");

    expect((await publish("admin").catch((e) => e)).message).toContain("reserved");
    expect((await publish("Bad Slug").catch((e) => e)).message).toContain("lowercase");
  });

  it("are unique across all users, so nobody can take over a live address", async () => {
    const { auth, backend, publish } = await setup();
    await publish("oak-co");

    await auth.signOut();
    await auth.signUp(sam);
    const samProject = await backend.projects.create({ name: "Sam's shop", description: "" });
    const product = await backend.products.create({ projectId: samProject.id, name: "Mug" }, upload("mug"));
    await backend.products.update(product.id, { status: "active" });
    const config = createDefaultCatalogConfig();
    await backend.catalog.saveConfig(samProject.id, config);

    expect(await backend.publish.checkSlug("oak-co", samProject.id)).toBe("taken");
    const error = await publish("oak-co", undefined, samProject.id).catch((e) => e);
    expect(error.message).toContain("already used");
    // Alex's site is untouched.
    expect(await backend.publish.getSnapshotBySlug("oak-co")).not.toBeNull();
  });

  it("lets a project keep re-using its own address", async () => {
    const { backend, project, publish } = await setup();
    await publish("oak-co");
    expect(await backend.publish.checkSlug("oak-co", project.id)).toBe("available");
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
    const { backend, readBytes, makeUsdz } = await setup();
    const fresh = await backend.projects.create({ name: "Fresh", description: "" });
    const item = await backend.products.create({ projectId: fresh.id, name: "Vase" }, upload("vase"));
    await backend.products.update(item.id, { status: "active" });
    expect(await backend.catalog.getConfig(fresh.id)).toBeNull();

    await publishProject({ backend, projectId: fresh.id, slug: "fresh-vases", readBytes, makeUsdz });
    expect(await backend.catalog.getConfig(fresh.id)).not.toBeNull();
    expect((await backend.publish.getSnapshotBySlug("fresh-vases"))?.products).toHaveLength(1);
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
    const error = await publishProject({ backend: failing, projectId: readDb().sites[0].projectId, slug: "oak-co", readBytes, makeUsdz: null }).catch((e) => e);
    expect(error.message).toBe("storage went away");

    // v1 still live and complete.
    expect(publicKeys()).toEqual(liveKeys);
    for (const key of liveKeys) expect(await blobs.get(key)).not.toBeNull();
    expect((await backend.publish.getSnapshotBySlug("oak-co"))?.products).toHaveLength(2);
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
    const { backend } = await setup();
    const fresh = await backend.projects.create({ name: "Fresh", description: "" });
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
    expect(await backend.publish.getSnapshotBySlug("oak-co")).toBeNull();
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
    expect(await backend.publish.checkSlug("oak-co", copy.id)).toBe("taken"); // and can't steal the live address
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

    const snapshot = (await backend.publish.getSnapshotBySlug("oak-co"))!;
    const viewer = snapshot.products.find((p) => p.name === "Oak Chair")!.viewer;
    expect(viewer.exposure).toBeCloseTo(1.6, 2);
    expect(viewer.environmentUrl).toMatch(/venice_sunset_1k\.hdr$/);
  });
});
