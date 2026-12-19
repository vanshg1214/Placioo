import { brandId } from "./helpers/brand";
import { describe, expect, it } from "vitest";

import { createLocalAuth } from "@/lib/data/local/auth";
import { createMemoryBlobStore } from "@/lib/data/local/blob-store";
import { createLocalCategories } from "@/lib/data/local/categories";
import { createLocalProducts } from "@/lib/data/local/products";
import { createLocalProjects } from "@/lib/data/local/projects";
import type { ModelUpload } from "@/lib/data/types";
import { AppError } from "@/lib/errors";
import { readDb } from "@/lib/data/local/store";

const alex = { fullName: "Alex Morgan", email: "alex@example.com", password: "passw0rd!" };
const sam = { fullName: "Sam Lee", email: "sam@example.com", password: "passw0rd!" };

function makeModel(name = "chair.glb", withThumbnail = true): ModelUpload {
  return {
    glb: new Blob([new Uint8Array([1, 2, 3, 4])], { type: "model/gltf-binary" }),
    fileName: name,
    format: "glb",
    stats: {
      triangles: 100,
      vertices: 60,
      meshes: 1,
      materials: 1,
      textures: 0,
      animations: 0,
      maxTextureSize: null,
      size: [1, 1, 1],
      extensionsUsed: [],
    },
    issues: [],
    thumbnail: withThumbnail ? new Blob(["thumb"], { type: "image/webp" }) : null,
  };
}

async function setup() {
  const blobs = createMemoryBlobStore();
  const auth = createLocalAuth();
  const projects = createLocalProjects(blobs);
  const products = createLocalProducts(blobs);
  const categories = createLocalCategories();
  await auth.signUp(alex);
  const project = await projects.create({ brandId: await brandId(), name: "Furniture", description: "" });
  return { blobs, auth, projects, products, categories, project };
}

/** Number of stored files, probed through every key the database knows about. */
async function storedFileCount(blobs: ReturnType<typeof createMemoryBlobStore>): Promise<number> {
  const db = readDb();
  const keys = [
    ...db.products.flatMap((p) => (p.thumbnailKey ? [p.thumbnailKey] : [])),
    ...db.assets.map((a) => a.modelKey),
    ...db.images.map((i) => i.key),
  ];
  const found = await Promise.all(keys.map((key) => blobs.get(key)));
  return found.filter(Boolean).length;
}

describe("local products", () => {
  it("creates a product with its model, stats and a generated slug", async () => {
    const { products, project } = await setup();
    const product = await products.create({ projectId: project.id, name: "Oak Chair" }, makeModel());

    expect(product.slug).toBe("oak-chair");
    expect(product.status).toBe("draft");
    expect(product.model?.stats.triangles).toBe(100);
    expect(product.model?.fileName).toBe("chair.glb");
    expect(product.thumbnailUrl).toMatch(/^blob:/);

    expect((await products.list(project.id)).map((p) => p.id)).toEqual([product.id]);
  });

  it("gives duplicate names distinct slugs", async () => {
    const { products, project } = await setup();
    const first = await products.create({ projectId: project.id, name: "Lamp" }, makeModel());
    const second = await products.create({ projectId: project.id, name: "Lamp" }, makeModel());
    expect([first.slug, second.slug]).toEqual(["lamp", "lamp-2"]);
  });

  it("updates details and clears the price", async () => {
    const { products, project } = await setup();
    const { id } = await products.create({ projectId: project.id, name: "Sofa" }, makeModel());

    const updated = await products.update(id, { price: 899.5, currency: "EUR", status: "active", arEnabled: false });
    expect(updated).toMatchObject({ price: 899.5, currency: "EUR", status: "active", arEnabled: false });

    expect((await products.update(id, { price: null })).price).toBeNull();
  });

  it("reflects products in the project's model count and cover image", async () => {
    const { products, projects, project } = await setup();
    await products.create({ projectId: project.id, name: "Table" }, makeModel());
    await products.create({ projectId: project.id, name: "Bed" }, makeModel("bed.glb", false));

    const refreshed = await projects.get(project.id);
    expect(refreshed?.modelCount).toBe(2);
    expect(refreshed?.thumbnailUrl).toMatch(/^blob:/);
  });

  it("replaces the model and deletes the old file", async () => {
    const { products, blobs, project } = await setup();
    const created = await products.create({ projectId: project.id, name: "Vase" }, makeModel("v1.glb"));
    const before = await storedFileCount(blobs);

    const replaced = await products.replaceModel(created.id, makeModel("v2.glb"));
    expect(replaced.model?.fileName).toBe("v2.glb");
    expect(await storedFileCount(blobs)).toBe(before); // one in, one out
  });

  it("deletes every file when a product is removed", async () => {
    const { products, blobs, project } = await setup();
    const { id } = await products.create({ projectId: project.id, name: "Desk" }, makeModel());
    await products.addImage(id, new File(["x"], "photo.png", { type: "image/png" }));
    expect(await storedFileCount(blobs)).toBe(3);

    // Capture keys before deletion, then verify nothing remains for them.
    const keys = [
      ...readDb().products.flatMap((p) => (p.thumbnailKey ? [p.thumbnailKey] : [])),
      ...readDb().assets.map((a) => a.modelKey),
      ...readDb().images.map((i) => i.key),
    ];
    await products.remove(id);

    expect(await products.get(id)).toBeNull();
    for (const key of keys) expect(await blobs.get(key)).toBeNull();
    expect(readDb().assets).toHaveLength(0);
    expect(readDb().images).toHaveLength(0);
  });

  it("deletes product files when the whole project is deleted", async () => {
    const { products, projects, blobs, project } = await setup();
    await products.create({ projectId: project.id, name: "A" }, makeModel());
    await products.create({ projectId: project.id, name: "B" }, makeModel());
    const keys = readDb().assets.map((a) => a.modelKey);

    await projects.remove(project.id);

    for (const key of keys) expect(await blobs.get(key)).toBeNull();
    expect(readDb().products).toHaveLength(0);
  });

  it("duplicates a project with independent copies of products and files", async () => {
    const { products, projects, categories, blobs, project } = await setup();
    const category = await categories.create(project.id, "Seating");
    const original = await products.create(
      { projectId: project.id, name: "Chair", categoryId: category.id },
      makeModel(),
    );

    const copy = await projects.duplicate(project.id);
    const copied = await products.list(copy.id);

    expect(copied).toHaveLength(1);
    expect(copied[0].name).toBe("Chair");
    expect(copied[0].id).not.toBe(original.id);
    expect(copied[0].categoryId).not.toBeNull();
    expect(copied[0].categoryId).not.toBe(category.id);

    // Deleting the original must not break the copy.
    await projects.remove(project.id);
    const survivor = (await products.list(copy.id))[0];
    expect(await products.getModelUrl(survivor.id)).toMatch(/^blob:/);
    expect(await storedFileCount(blobs)).toBe(2);
  });

  it("enforces the image limit and rejects unsupported image types", async () => {
    const { products, project } = await setup();
    const { id } = await products.create({ projectId: project.id, name: "Rug" }, makeModel());

    const bad = await products.addImage(id, new File(["x"], "a.gif", { type: "image/gif" })).catch((e) => e);
    expect(bad).toBeInstanceOf(AppError);

    for (let i = 0; i < 8; i += 1) {
      await products.addImage(id, new File(["x"], `p${i}.png`, { type: "image/png" }));
    }
    const over = await products.addImage(id, new File(["x"], "p9.png", { type: "image/png" })).catch((e) => e);
    expect(over.code).toBe("limit_reached");
  });

  it("keeps one user's products invisible to another", async () => {
    const { auth, products, project } = await setup();
    const { id } = await products.create({ projectId: project.id, name: "Secret" }, makeModel());

    await auth.signOut();
    await auth.signUp(sam);

    expect(await products.get(id)).toBeNull();
    const result = await products.list(project.id).catch((e) => e);
    expect(result).toBeInstanceOf(AppError);
    expect(result.code).toBe("not_found");
    expect(await products.remove(id).catch((e) => e.code)).toBe("not_found");
  });
});

describe("local categories", () => {
  it("creates, renames and rejects duplicate names (case-insensitive)", async () => {
    const { categories, project } = await setup();
    const sofas = await categories.create(project.id, "Sofas");
    await categories.create(project.id, "Tables");

    const clash = await categories.create(project.id, "sofas").catch((e) => e);
    expect(clash.code).toBe("conflict");

    expect((await categories.rename(sofas.id, "Couches")).name).toBe("Couches");
    expect((await categories.list(project.id)).map((c) => c.name)).toEqual(["Couches", "Tables"]);
  });

  it("un-assigns products when a category is deleted", async () => {
    const { categories, products, project } = await setup();
    const category = await categories.create(project.id, "Lighting");
    const product = await products.create(
      { projectId: project.id, name: "Lamp", categoryId: category.id },
      makeModel(),
    );

    await categories.remove(category.id);
    expect((await products.get(product.id))?.categoryId).toBeNull();
  });

  it("refuses a category from another project", async () => {
    const { categories, products, projects, project } = await setup();
    const other = await projects.create({ brandId: await brandId(), name: "Other", description: "" });
    const foreign = await categories.create(other.id, "Foreign");

    const error = await products
      .create({ projectId: project.id, name: "X", categoryId: foreign.id }, makeModel())
      .catch((e) => e);
    expect(error.code).toBe("not_found");
  });
});
