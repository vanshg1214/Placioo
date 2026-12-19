import { brandId } from "./helpers/brand";
import { describe, expect, it } from "vitest";

import { createLocalAppearances, createLocalLookPresets } from "@/lib/data/local/appearance";
import { createLocalAuth } from "@/lib/data/local/auth";
import { createMemoryBlobStore } from "@/lib/data/local/blob-store";
import { createLocalProducts } from "@/lib/data/local/products";
import { createLocalProjects } from "@/lib/data/local/projects";
import { readDb } from "@/lib/data/local/store";
import type { ModelUpload } from "@/lib/data/types";
import { BUILTIN_LOOKS, instantiateLook } from "@/lib/editor/presets";
import { createDefaultConfig, lookOf } from "@/lib/editor/schema";
import { copyName } from "@/lib/utils/names";

const model: ModelUpload = {
  glb: new Blob([new Uint8Array([1, 2, 3, 4])]),
  fileName: "m.glb",
  format: "glb",
  stats: {
    triangles: 1, vertices: 3, meshes: 1, materials: 1, textures: 0, animations: 0,
    maxTextureSize: null, size: [1, 1, 1], extensionsUsed: [],
  },
  issues: [],
  thumbnail: null,
};

async function setup() {
  const blobs = createMemoryBlobStore();
  const auth = createLocalAuth();
  await auth.signUp({ fullName: "Alex", email: "alex@example.com", password: "passw0rd!" });
  const projects = createLocalProjects(blobs);
  const products = createLocalProducts(blobs);
  const project = await projects.create({ brandId: await brandId(), name: "P", description: "" });
  const product = await products.create({ projectId: project.id, name: "Chair" }, model);
  return {
    auth,
    projects,
    products,
    project,
    product,
    appearances: createLocalAppearances(),
    presets: createLocalLookPresets(),
  };
}

describe("copyName", () => {
  it("finds the first free copy name, case-insensitively and within the length limit", () => {
    expect(copyName("Studio", [])).toBe("Studio (copy)");
    expect(copyName("Studio", ["Studio (copy)"])).toBe("Studio (copy 2)");
    expect(copyName("Studio", ["studio (COPY)", "Studio (copy 2)"])).toBe("Studio (copy 3)");
    expect(copyName("x".repeat(60), []).length).toBeLessThanOrEqual(40);
  });
});

describe("local appearance storage", () => {
  it("returns null before anything is saved", async () => {
    const { appearances, product } = await setup();
    expect(await appearances.get(product.id)).toBeNull();
  });

  it("restores a saved config exactly", async () => {
    const { appearances, product } = await setup();
    const config = createDefaultConfig();
    config.materials = { "0:Body": { baseColor: "#336699", roughness: 0.15 } };
    config.camera = { fov: 50, position: [1, 1.5, 2], target: [0, 0.4, 0] };
    config.transform = { position: [0, 0.2, 0], rotation: [0, 30, 0], scale: 1.25 };
    config.environment = { preset: "sunset", intensity: 1.8, rotation: -45 };

    await appearances.save(product.id, config);
    expect((await appearances.get(product.id))?.config).toEqual(config);
  });

  it("overwrites rather than duplicating on repeated saves", async () => {
    const { appearances, product } = await setup();
    const config = createDefaultConfig();
    await appearances.save(product.id, config);
    config.render.exposure = 2;
    await appearances.save(product.id, config);

    expect(readDb().appearances).toHaveLength(1);
    expect((await appearances.get(product.id))?.config.render.exposure).toBe(2);
  });

  it("repairs corrupt stored data instead of failing to open", async () => {
    const { appearances, product } = await setup();
    await appearances.save(product.id, createDefaultConfig());
    const db = readDb();
    (db.appearances[0] as { config: unknown }).config = { render: { exposure: "lots" }, lights: 7 };
    localStorage.setItem("arcs.local.v1", JSON.stringify(db));

    const restored = await appearances.get(product.id);
    expect(restored?.config.render.exposure).toBe(1);
    expect(restored?.config.lights).toEqual([]);
  });

  it("clears to defaults", async () => {
    const { appearances, product } = await setup();
    await appearances.save(product.id, createDefaultConfig());
    await appearances.clear(product.id);
    expect(await appearances.get(product.id)).toBeNull();
  });

  it("is removed with its product and with its project", async () => {
    const { appearances, products, projects, project, product } = await setup();
    await appearances.save(product.id, createDefaultConfig());
    await products.remove(product.id);
    expect(readDb().appearances).toHaveLength(0);

    const second = await products.create({ projectId: project.id, name: "Table" }, model);
    await appearances.save(second.id, createDefaultConfig());
    await projects.remove(project.id);
    expect(readDb().appearances).toHaveLength(0);
  });

  it("is isolated between users", async () => {
    const { auth, appearances, product } = await setup();
    await appearances.save(product.id, createDefaultConfig());
    await auth.signOut();
    await auth.signUp({ fullName: "Sam", email: "sam@example.com", password: "passw0rd!" });

    const error = await appearances.get(product.id).catch((e) => e);
    expect(error.code).toBe("not_found");
  });

  it("is copied when a project is duplicated", async () => {
    const { appearances, products, projects, project, product } = await setup();
    const config = createDefaultConfig();
    config.render.exposure = 1.7;
    await appearances.save(product.id, config);

    const copy = await projects.duplicate(project.id);
    const [copiedProduct] = await products.list(copy.id);
    expect((await appearances.get(copiedProduct.id))?.config.render.exposure).toBe(1.7);
    expect(copiedProduct.id).not.toBe(product.id);
  });
});

describe("local look presets", () => {
  it("creates, lists, renames, duplicates and deletes", async () => {
    const { presets, project } = await setup();
    const look = lookOf(createDefaultConfig());

    const created = await presets.create(project.id, "Warm", look);
    expect(created.look).toEqual(look);

    expect((await presets.rename(created.id, "Cool")).name).toBe("Cool");
    const copy = await presets.duplicate(created.id);
    expect(copy.name).toBe("Cool (copy)");
    expect((await presets.duplicate(created.id)).name).toBe("Cool (copy 2)");
    expect(await presets.list(project.id)).toHaveLength(3);

    await presets.remove(copy.id);
    expect((await presets.list(project.id)).map((p) => p.name)).toEqual(["Cool", "Cool (copy 2)"]);
  });

  it("rejects duplicate names", async () => {
    const { presets, project } = await setup();
    const look = instantiateLook(BUILTIN_LOOKS[0].look);
    await presets.create(project.id, "Mine", look);
    const clash = await presets.create(project.id, "mine", look).catch((e) => e);
    expect(clash.code).toBe("conflict");
  });

  it("is copied with a duplicated project and deleted with its project", async () => {
    const { presets, projects, project } = await setup();
    await presets.create(project.id, "Mine", lookOf(createDefaultConfig()));

    const copy = await projects.duplicate(project.id);
    expect((await presets.list(copy.id)).map((p) => p.name)).toEqual(["Mine"]);

    await projects.remove(project.id);
    await projects.remove(copy.id);
    expect(readDb().lookPresets).toHaveLength(0);
  });
});
