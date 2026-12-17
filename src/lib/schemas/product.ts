import { z } from "zod";

export const PRODUCT_NAME_MAX = 100;
export const PRODUCT_DESCRIPTION_MAX = 2000;
export const CATEGORY_NAME_MAX = 40;
export const IMAGE_ALT_MAX = 200;
export const METADATA_MAX_PAIRS = 12;
export const METADATA_LABEL_MAX = 40;
export const METADATA_VALUE_MAX = 200;

export const CURRENCIES = ["USD", "EUR", "GBP", "INR", "AUD", "CAD", "JPY", "AED"] as const;
export const PRODUCT_STATUSES = ["draft", "active", "archived"] as const;

export const productNameSchema = z
  .string()
  .trim()
  .min(1, "Give your product a name")
  .max(PRODUCT_NAME_MAX, `Use at most ${PRODUCT_NAME_MAX} characters`);

export const categoryNameSchema = z
  .string()
  .trim()
  .min(1, "Give the category a name")
  .max(CATEGORY_NAME_MAX, `Use at most ${CATEGORY_NAME_MAX} characters`);

/** Custom specifications as stored: label → value. */
export const metadataSchema = z
  .record(
    z.string().trim().min(1, "Give each specification a name").max(METADATA_LABEL_MAX, `Names can be up to ${METADATA_LABEL_MAX} characters`),
    z.string().trim().max(METADATA_VALUE_MAX, `Values can be up to ${METADATA_VALUE_MAX} characters`),
  )
  .refine((value) => Object.keys(value).length <= METADATA_MAX_PAIRS, `Add up to ${METADATA_MAX_PAIRS} specifications`);

/** Repository-level update. Every field optional; at least one required. */
export const updateProductSchema = z
  .object({
    name: productNameSchema,
    description: z.string().trim().max(PRODUCT_DESCRIPTION_MAX, `Use at most ${PRODUCT_DESCRIPTION_MAX} characters`),
    categoryId: z.string().min(1).nullable(),
    price: z.number().min(0, "Price can't be negative").max(9_999_999.99, "That price is too high").nullable(),
    currency: z.enum(CURRENCIES),
    status: z.enum(PRODUCT_STATUSES),
    arEnabled: z.boolean(),
    metadata: metadataSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "Nothing to update" });

export type UpdateProductInput = z.infer<typeof updateProductSchema>;

/**
 * Form-level schema. Price is typed by people as text, so it stays a string
 * here and is converted with `parsePrice` on submit.
 */
export const productFormSchema = z.object({
  name: productNameSchema,
  description: z.string().trim().max(PRODUCT_DESCRIPTION_MAX, `Use at most ${PRODUCT_DESCRIPTION_MAX} characters`),
  categoryId: z.string(), // "" means uncategorised
  price: z
    .string()
    .trim()
    .refine((value) => value === "" || /^\d{1,7}(\.\d{1,2})?$/.test(value), "Enter a price like 49 or 49.99"),
  currency: z.enum(CURRENCIES),
  status: z.enum(PRODUCT_STATUSES),
  arEnabled: z.boolean(),
  /** Editable rows. Blank rows are ignored; see `specsToMetadata`. */
  specs: z
    .array(
      z.object({
        label: z.string().trim().max(METADATA_LABEL_MAX, `Up to ${METADATA_LABEL_MAX} characters`),
        value: z.string().trim().max(METADATA_VALUE_MAX, `Up to ${METADATA_VALUE_MAX} characters`),
      }),
    )
    .max(METADATA_MAX_PAIRS, `Add up to ${METADATA_MAX_PAIRS} specifications`)
    .superRefine((rows, context) => {
      const seen = new Set<string>();
      rows.forEach((row, index) => {
        if (row.label === "" && row.value === "") return; // an untouched blank row
        if (row.label === "") {
          context.addIssue({ code: "custom", path: [index, "label"], message: "Add a name for this value" });
          return;
        }
        const key = row.label.toLowerCase();
        if (seen.has(key)) context.addIssue({ code: "custom", path: [index, "label"], message: "That name is already used" });
        seen.add(key);
      });
    }),
});

export type ProductFormValues = z.infer<typeof productFormSchema>;

/** Form rows → stored metadata. Blank rows are dropped; later rows never overwrite earlier ones. */
export function specsToMetadata(rows: ReadonlyArray<{ label: string; value: string }>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const { label, value } of rows) {
    const name = label.trim();
    if (name !== "" && !(name in result)) result[name] = value.trim();
  }
  return result;
}

export function metadataToSpecs(metadata: Record<string, string>): Array<{ label: string; value: string }> {
  return Object.entries(metadata).map(([label, value]) => ({ label, value }));
}

/** Anything stored → clean string pairs (the database column is free-form JSON). */
export function sanitizeMetadata(raw: unknown): Record<string, string> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string" || typeof value === "number") {
      const label = key.trim().slice(0, METADATA_LABEL_MAX);
      if (label !== "" && Object.keys(result).length < METADATA_MAX_PAIRS) result[label] = String(value).slice(0, METADATA_VALUE_MAX);
    }
  }
  return result;
}

/** "" → null (no price shown); otherwise a number. Assumes the string already passed the schema. */
export function parsePrice(value: string): number | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : Number(trimmed);
}

/** Derives a readable default product name from a file name: "oak_chair-v2.glb" → "Oak chair v2". */
export function nameFromFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
  if (!base) return "Untitled product";
  const name = base.charAt(0).toUpperCase() + base.slice(1);
  return name.slice(0, PRODUCT_NAME_MAX);
}
