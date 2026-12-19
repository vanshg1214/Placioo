import { brandId } from "./helpers/brand";
import { describe, expect, it } from "vitest";

import { generateArModel } from "@/lib/ar/generate";
import { arSourceHash } from "@/lib/ar/source-hash";
import { createLocalAppearances } from "@/lib/data/local/appearance";
import { createLocalAr } from "@/lib/data/local/ar";
import { createLocalAuth } from "@/lib/data/local/auth";
import { createMemoryBlobStore } from "@/lib/data/local/blob-store";
import { createLocalProducts } from "@/lib/data/local/products";
import { createLocalProjects } from "@/lib/data/local/projects";
import { readDb } from "@/lib/data/local/store";
import type { ModelUpload } from "@/lib/data/types";
import { createDefaultConfig } from "@/lib/editor/schema";
import { analyzeGltf } from "@/lib/models/analyze";
import { parseGlb } from "@/lib/models/glb";
import { makeGlb } from "./helpers/glb-builder";

const modelBytes = () => makeGlb({ size: 1, json: { materials: [{ name: "Paint" }] } });

function upload(bytes: Uint8Array, name = "chair.glb"): ModelUpload {
  return {
    glb: new Blob([bytes as BlobPart], { type: "model/gltf-binary" }),
    fileName: name,
    format: "glb",
    stats: { triangles: 1, vertices: 3, meshes: 1, materials: 1, textures: 0, animations: 0, maxTextureSize: null, size: [1, 1, 1], extensionsUsed: [] },
    issues: [],
    thumbnail: null,
  };
}

async function setup() {
  const blobs = createMemoryBlobStore();
  const auth = createLocalAuth();
  await auth.signUp({ fullName: "Alex", email: "alex@example.com", password: "passw0rd!" });
  const projects = createLocalProjects(blobs);
  const products = createLocalProducts(blobs);
  const appearances = createLocalAppearances();
  const ar = createLocalAr(blobs);
  const project = await projects.create({ brandId: await brandId(), name: "P", description: "" });
  const product = await products.create({ projectId: project.id, name: "Chair" }, upload(modelBytes()));
  const backend = { products, appearances, ar };
  const readBytes = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());
  const generate = (productId = product.id) => generateArModel({ backend, productId, readBytes });
  return { blobs, auth, projects, products, appearances, ar, project, product, generate, readBytes };
}

const arBlobKeys = () => readDb().assets.flatMap((a) => (a.arKey ? [a.arKey] : []));

describe("AR settings storage", () => {
  it("returns defaults until saved, then round-trips", async () => {
    const { ar, product } = await setup();
    expect(await ar.getConfig(product.id)).toMatchObject({ scale: "fixed", placement: "floor" });

    await ar.saveConfig(product.id, { scale: "auto", placement: "wall", webxr: false, sceneViewer: true, quickLook: true });
    expect(await ar.getConfig(product.id)).toEqual({ scale: "auto", placement: "wall", webxr: false, sceneViewer: true, quickLook: true });
  });

  it("is isolated between users", async () => {
    const { auth, ar, product } = await setup();
    await auth.signOut();
    await auth.signUp({ fullName: "Sam", email: "sam@example.com", password: "passw0rd!" });
    expect((await ar.getConfig(product.id).catch((e) => e)).code).toBe("not_found");
  });
});

describe("generating the AR model", () => {
  it("bakes saved size and material edits into a new file", async () => {
    const { appearances, ar, products, product, generate, readBytes } = await setup();
    const config = createDefaultConfig();
    config.transform = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 0.5 };
    config.materials = { "0:Paint": { baseColor: "#ff0000", roughness: 0.2 } };
    await appearances.save(product.id, config);

    const { info, skipped } = await generate();
    expect(skipped).toEqual([]);
    expect(info.edits).toEqual({ materialsEdited: 1, partsHidden: 0, transformApplied: true });
    expect(info.size![0]).toBeCloseTo(0.5, 5);
    expect(info.fileSize).toBeGreaterThan(0);
    expect(info.sourceHash).toBe(await arSourceHash(config.transform, config.materials));

    // The stored file really contains the edits…
    const baked = parseGlb(await readBytes((await ar.getModelUrl(product.id))!));
    const material = baked.json.materials![0] as { pbrMetallicRoughness: { baseColorFactor: number[]; roughnessFactor: number } };
    expect(material.pbrMetallicRoughness.baseColorFactor.slice(0, 3)).toEqual([1, 0, 0]);
    expect(analyzeGltf(baked.json, baked.bin).size![0]).toBeCloseTo(0.5, 5);

    // …and the product now reports it.
    expect((await products.get(product.id))?.model?.ar?.sourceHash).toBe(info.sourceHash);
  });

  it("works for a product that was never edited", async () => {
    const { generate } = await setup();
    const { info } = await generate();
    expect(info.edits.transformApplied).toBe(false);
    expect(info.edits.materialsEdited).toBe(0);
  });

  it("starts from the original each time, so regenerating never compounds edits", async () => {
    const { appearances, ar, product, generate, readBytes } = await setup();
    const config = createDefaultConfig();
    config.transform = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 0.5 };
    await appearances.save(product.id, config);

    await generate();
    await generate();
    const baked = parseGlb(await readBytes((await ar.getModelUrl(product.id))!));
    expect(analyzeGltf(baked.json, baked.bin).size![0]).toBeCloseTo(0.5, 5); // not 0.25
  });

  it("replaces the previous AR file instead of piling them up", async () => {
    const { generate } = await setup();
    await generate();
    await generate();
    expect(arBlobKeys()).toHaveLength(1);
  });

  it("reports edits that no longer match the model instead of failing", async () => {
    const { appearances, product, generate } = await setup();
    const config = createDefaultConfig();
    config.materials = { "5:Gone": { roughness: 0.4 } };
    await appearances.save(product.id, config);
    const { skipped, info } = await generate();
    expect(skipped).toHaveLength(1);
    expect(info.edits.materialsEdited).toBe(0);
  });

  it("refuses when the product has no model", async () => {
    const { generate } = await setup();
    const error = await generate("00000000-0000-0000-0000-000000000000").catch((e) => e);
    expect(error.code).toBe("not_found");
  });
});

describe("AR file lifecycle", () => {
  it("is discarded when the model is replaced, because it was built from the old one", async () => {
    const { products, product, generate, blobs } = await setup();
    await generate();
    const [oldKey] = arBlobKeys();

    await products.replaceModel(product.id, upload(modelBytes(), "v2.glb"));
    expect((await products.get(product.id))?.model?.ar).toBeNull();
    expect(await blobs.get(oldKey)).toBeNull();
  });

  it("can be cleared without touching the original model", async () => {
    const { ar, products, product, generate } = await setup();
    await generate();
    await ar.clearModel(product.id);
    expect(await ar.getModelUrl(product.id)).toBeNull();
    expect((await products.get(product.id))?.model?.ar).toBeNull();
    expect(await products.getModelUrl(product.id)).toMatch(/^blob:/);
  });

  it("is deleted with its product and with its project", async () => {
    const { products, projects, project, product, generate, blobs } = await setup();
    await generate();
    const [key] = arBlobKeys();
    await products.remove(product.id);
    expect(await blobs.get(key)).toBeNull();

    const second = await products.create({ projectId: project.id, name: "Table" }, upload(modelBytes(), "t.glb"));
    await generate(second.id);
    const [secondKey] = arBlobKeys();
    await projects.remove(project.id);
    expect(await blobs.get(secondKey)).toBeNull();
    expect(readDb().arConfigs).toHaveLength(0);
  });

  it("is copied, independently, when a project is duplicated", async () => {
    const { ar, products, projects, appearances, project, generate } = await setup();
    const original = (await products.list(project.id))[0];
    await ar.saveConfig((await products.list(project.id))[0].id, { scale: "auto", placement: "wall", webxr: true, sceneViewer: true, quickLook: false });
    await generate();

    const copy = await projects.duplicate(project.id);
    const [copied] = await products.list(copy.id);
    expect(copied.model?.ar).not.toBeNull();
    // Regression: a copy has new record ids but identical edits, so its AR file must NOT look stale.
    expect(copied.model?.id).not.toBe(original.model?.id);
    const saved = await appearances.get(copied.id);
    const current = await arSourceHash(saved?.config.transform ?? createDefaultConfig().transform, saved?.config.materials ?? {});
    expect(copied.model?.ar?.sourceHash).toBe(current);
    expect(await ar.getConfig(copied.id)).toMatchObject({ scale: "auto", placement: "wall", quickLook: false });
    expect(arBlobKeys()).toHaveLength(2);

    await projects.remove(project.id); // deleting the original must not break the copy
    expect(await ar.getModelUrl(copied.id)).toMatch(/^blob:/);
  });
});
