import { describe, expect, it } from "vitest";

import { createDefaultBrandSite } from "@/lib/brand-site/schema";
import { parseBrandKit, type BrandSite, type ShareSnapshot, type SharedProduct } from "@/lib/catalog/snapshot";
import { createLocalAuth } from "@/lib/data/local/auth";
import { createLocalBrands } from "@/lib/data/local/brands";
import { createLocalPublish } from "@/lib/data/local/publish";
import { isKitToken, newKitToken } from "@/lib/delivery/kit-token";
import { buildArPack, planArPack } from "@/lib/delivery/pack";
import { crc32, createZip } from "@/lib/delivery/zip";

const ORIGIN = "https://placioo.app";

/* ---------------------------------------------------------------- reading a ZIP back */

/** Reads a stored ZIP through its central directory, as unzip tools do. */
async function readZip(blob: Blob): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i += 1) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const offset = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    expect(view.getUint32(offset, true)).toBe(0x04034b50);
    const localName = view.getUint16(offset + 26, true);
    const data = bytes.subarray(offset + 30 + localName, offset + 30 + localName + size);
    expect(crc32(data)).toBe(crc);
    files.set(name, data);
    at += 46 + nameLength;
  }
  return files;
}

const text = (data: Uint8Array | undefined) => new TextDecoder().decode(data);

describe("the ZIP writer", () => {
  it("writes files any unzip tool can read back exactly, with UTF-8 names", async () => {
    const encoder = new TextEncoder();
    const zip = createZip([
      { path: "pack/README.txt", data: encoder.encode("hello") },
      { path: "pack/café/model.glb", data: new Uint8Array([1, 2, 3, 250]) },
      { path: "pack/empty.txt", data: new Uint8Array() },
    ]);
    const files = await readZip(zip);
    expect([...files.keys()]).toEqual(["pack/README.txt", "pack/café/model.glb", "pack/empty.txt"]);
    expect(text(files.get("pack/README.txt"))).toBe("hello");
    expect([...files.get("pack/café/model.glb")!]).toEqual([1, 2, 3, 250]);
  });

  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});

/* ---------------------------------------------------------------- the AR files pack */

function product(slug: string, overrides: Partial<SharedProduct> = {}): SharedProduct {
  return {
    id: `id-${slug}`,
    slug,
    name: slug.replace(/-/g, " "),
    description: "",
    price: 129,
    currency: "GBP",
    posterUrl: `https://cdn.example/public/${slug}/poster.webp`,
    model: { url: `https://cdn.example/public/${slug}/model.glb`, sizeBytes: 10 },
    usdzUrl: `https://cdn.example/public/${slug}/model.usdz`,
    ar: { modes: "webxr scene-viewer quick-look", scale: "fixed", placement: "floor" },
    viewer: {} as SharedProduct["viewer"],
    ...overrides,
  };
}

function collection(slug: string, name: string, products: SharedProduct[]): ShareSnapshot {
  return {
    version: 2,
    site: { slug, name, publishedAt: "2026-12-19T00:00:00Z", arLabel: "View in your room", brand: { slug: "harbor-kitchens", name: "Harbor Kitchens" } },
    catalogue: null,
    products,
  };
}

const site: BrandSite = {
  brand: { slug: "harbor-kitchens", name: "Harbor Kitchens", description: "", site: createDefaultBrandSite() },
  collections: [
    collection("taps", "Taps", [product("kitchen-tap"), product("basin-mixer", { usdzUrl: null, price: null, name: 'Basin "Mixer", large' })]),
    collection("bathroom", "Bathroom", [product("rain-shower", { posterUrl: null })]),
  ],
};

describe("the AR files pack", () => {
  it("has a README, a links spreadsheet, the website QR code, and a folder per product", () => {
    const { folder, items } = planArPack(site, ORIGIN);
    expect(folder).toBe("harbor-kitchens-3d-and-ar");
    const paths = items.map((i) => i.path.replace(`${folder}/`, ""));
    expect(paths.slice(0, 4)).toEqual(["README.txt", "links.csv", "website-qr.png", "website-qr.svg"]);
    expect(paths).toContain("taps/kitchen-tap/model.glb");
    expect(paths).toContain("taps/kitchen-tap/model.usdz");
    expect(paths).toContain("taps/kitchen-tap/poster.webp");
    expect(paths).toContain("taps/kitchen-tap/qr-code.png");
    expect(paths).toContain("taps/kitchen-tap/website-code.txt");
    expect(paths).toContain("taps/collection-widget.txt");
    expect(paths).not.toContain("taps/basin-mixer/model.usdz"); // no iPhone file was made for it
    expect(paths.some((p) => p.startsWith("bathroom/rain-shower/poster"))).toBe(false); // no picture
  });

  it("lists every product in the spreadsheet with its public link, safely quoted", () => {
    const csv = planArPack(site, ORIGIN).items.find((i) => i.path.endsWith("links.csv"));
    const lines = (csv as { text: string }).text.replace(/^﻿/, "").trim().split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe(
      "Taps,kitchen tap,129,GBP,https://placioo.app/p/harbor-kitchens/kitchen-tap,https://placioo.app/embed/harbor-kitchens/kitchen-tap,taps/kitchen-tap/model.glb,taps/kitchen-tap/model.usdz,taps/kitchen-tap/poster.webp",
    );
    expect(lines[2]).toContain('"Basin ""Mixer"", large",,,'); // quotes escaped, no price
  });

  it("gives each product the code for its website, pointing at the brand's links", () => {
    const code = planArPack(site, ORIGIN).items.find((i) => i.path.endsWith("taps/kitchen-tap/website-code.txt"));
    const body = (code as { text: string }).text;
    expect(body).toContain('src="https://placioo.app/embed/harbor-kitchens/kitchen-tap"');
    expect(body).toContain('data-placioo-ar="harbor-kitchens/kitchen-tap"');
    expect(body).toContain("https://placioo.app/p/harbor-kitchens/kitchen-tap?ar=1");
  });

  it("zips the real files, and names any it couldn't fetch instead of failing", async () => {
    const progress: number[] = [];
    const pack = await buildArPack(site, ORIGIN, {
      fetchBytes: async (url) => {
        if (url.includes("rain-shower/model.glb")) throw new Error("gone");
        return new TextEncoder().encode(`bytes of ${url}`);
      },
      onProgress: (p) => progress.push(p.done),
    });
    expect(pack.fileName).toBe("harbor-kitchens-3d-and-ar.zip");
    expect(pack.missing).toEqual(["rain shower: 3D model"]);

    const files = await readZip(pack.blob);
    const root = "harbor-kitchens-3d-and-ar";
    expect(text(files.get(`${root}/taps/kitchen-tap/model.glb`))).toBe("bytes of https://cdn.example/public/kitchen-tap/model.glb");
    expect(files.has(`${root}/bathroom/rain-shower/model.glb`)).toBe(false);
    expect(text(files.get(`${root}/MISSING.txt`))).toContain("rain shower: 3D model");
    expect(text(files.get(`${root}/taps/kitchen-tap/qr-code.svg`))).toContain("<svg");
    const png = files.get(`${root}/website-qr.png`)!;
    expect([...png.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]); // a real PNG
    expect(progress.at(-1)).toBe(planArPack(site, ORIGIN).items.length);
  });
});

/* ---------------------------------------------------------------- the delivery page */

describe("delivery page links", () => {
  it("use long random codes", () => {
    const codes = new Set(Array.from({ length: 200 }, newKitToken));
    expect(codes.size).toBe(200);
    for (const code of codes) expect(isKitToken(code)).toBe(true);
    expect(isKitToken("short")).toBe(false);
    expect(isKitToken("../../etc/passwd-aaaaaaaaaaaaaaaa")).toBe(false);
  });

  it("read the brand's data and who prepared it, and nothing else", () => {
    const kit = parseBrandKit({ brand: { slug: "harbor-kitchens", name: "Harbor Kitchens" }, collections: [], preparedBy: "  TheNextDesign  " });
    expect(kit?.preparedBy).toBe("TheNextDesign");
    expect(kit?.site.brand.slug).toBe("harbor-kitchens");
    expect(parseBrandKit({ brand: { slug: "Bad Slug" } })).toBeNull();
  });

  async function setup() {
    const auth = createLocalAuth();
    await auth.signUp({ fullName: "Nina Grant", email: "nina@example.com", password: "passw0rd!", companyName: "TheNextDesign" });
    const brands = createLocalBrands();
    const brand = await brands.create({ name: "Harbor Kitchens", slug: "harbor-kitchens", description: "" });
    return { auth, brands, brand, publish: createLocalPublish() };
  }

  it("can be created, kept, replaced and turned off (local mode)", async () => {
    const { brands, brand, publish } = await setup();
    expect(brand.kitToken).toBeNull();

    const created = await brands.setKitLink(brand.id, "create");
    expect(isKitToken(created.kitToken!)).toBe(true);
    expect((await brands.setKitLink(brand.id, "create")).kitToken).toBe(created.kitToken); // creating again keeps the link

    const kit = (await publish.getBrandKit(created.kitToken!))!;
    expect(kit).toMatchObject({ preparedBy: "TheNextDesign", site: { brand: { slug: "harbor-kitchens" } } });

    const replaced = await brands.setKitLink(brand.id, "replace");
    expect(replaced.kitToken).not.toBe(created.kitToken);
    expect(await publish.getBrandKit(created.kitToken!)).toBeNull(); // the old link stops working
    expect(await publish.getBrandKit(replaced.kitToken!)).not.toBeNull();

    await brands.setKitLink(brand.id, "remove");
    expect(await publish.getBrandKit(replaced.kitToken!)).toBeNull();
    expect(await publish.getBrandKit("not-a-real-code")).toBeNull();
  });

  it("only the owner can change it", async () => {
    const { auth, brands, brand } = await setup();
    await auth.signOut();
    await auth.signUp({ fullName: "Sam Lee", email: "sam@example.com", password: "passw0rd!" });
    expect((await brands.setKitLink(brand.id, "create").catch((e) => e)).code).toBe("not_found");
  });
});

describe("the QR print sheet", () => {
  it("lists each live product once, in website order, filtered by collection", async () => {
    const { sheetItems, paginate } = await import("@/lib/delivery/qr-sheet");
    const all = sheetItems(site, null);
    expect(all.map((i) => i.product.slug)).toEqual(["kitchen-tap", "basin-mixer", "rain-shower"]);
    expect(all[2].collection).toBe("Bathroom");
    expect(sheetItems(site, new Set(["bathroom"])).map((i) => i.product.slug)).toEqual(["rain-shower"]);
    expect(sheetItems(site, new Set())).toEqual([]);

    const twice: BrandSite = { ...site, collections: [...site.collections, collection("again", "Again", [product("kitchen-tap")])] };
    expect(sheetItems(twice, null)).toHaveLength(3);

    expect(paginate([1, 2, 3, 4, 5, 6, 7], 6)).toEqual([[1, 2, 3, 4, 5, 6], [7]]);
    expect(paginate([], 6)).toEqual([]);
  });
});

describe("the turntable video", () => {
  it("starts from the product's saved camera, or a three-quarter view", async () => {
    const { startingOrbit } = await import("@/lib/media/turntable");
    expect(startingOrbit("45deg 70deg 2.5m")).toEqual({ theta: 45, phi: "70deg", radius: "2.5m" });
    expect(startingOrbit("-12.5deg 80deg 105%")).toEqual({ theta: -12.5, phi: "80deg", radius: "105%" });
    expect(startingOrbit(`${Math.PI}rad 1.2rad 3m`).theta).toBeCloseTo(180);
    expect(startingOrbit(null)).toEqual({ theta: 30, phi: "75deg", radius: "auto" });
    expect(startingOrbit("auto auto auto")).toEqual({ theta: 30, phi: "75deg", radius: "auto" });
  });

  it("records MP4 where the browser can, WebM otherwise, and names the file", async () => {
    const { pickVideoType, turntableFileName } = await import("@/lib/media/turntable");
    expect(pickVideoType((t) => t.startsWith("video/mp4"))?.extension).toBe("mp4");
    expect(pickVideoType((t) => t === "video/webm")?.mime).toBe("video/webm");
    expect(pickVideoType(() => false)).toBeNull();
    expect(turntableFileName("kitchen-tap", "story", "mp4")).toBe("kitchen-tap-360-story.mp4");
  });
});
