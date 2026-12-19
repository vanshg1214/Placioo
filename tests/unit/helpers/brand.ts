import { createLocalBrands } from "@/lib/data/local/brands";

/**
 * The signed-in test user's brand (made on first use). Every collection
 * belongs to a brand, so tests that create collections put them here.
 */
export async function brandId(): Promise<string> {
  const brands = createLocalBrands();
  const existing = (await brands.list())[0];
  if (existing) return existing.id;
  const brand = await brands.create({ name: "Test brand", slug: `brand-${crypto.randomUUID().slice(0, 8)}`, description: "" });
  return brand.id;
}
