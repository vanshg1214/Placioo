import { z } from "zod";

import { validateSiteSlug } from "@/lib/catalog/slug";

export const BRAND_NAME_MAX = 80;
export const BRAND_DESCRIPTION_MAX = 500;

export const brandNameSchema = z
  .string()
  .trim()
  .min(1, "Give the brand a name")
  .max(BRAND_NAME_MAX, `Use at most ${BRAND_NAME_MAX} characters`);

export const brandDescriptionSchema = z
  .string()
  .trim()
  .max(BRAND_DESCRIPTION_MAX, `Use at most ${BRAND_DESCRIPTION_MAX} characters`);

/** The brand's web address. Availability is checked separately. */
export const brandSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .superRefine((value, ctx) => {
    const problem = validateSiteSlug(value);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });

export const createBrandSchema = z.object({
  name: brandNameSchema,
  slug: brandSlugSchema,
  description: brandDescriptionSchema,
});

export const updateBrandSchema = z
  .object({
    name: brandNameSchema.optional(),
    slug: brandSlugSchema.optional(),
    description: brandDescriptionSchema.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), { message: "Nothing to update" });

export type CreateBrandInput = z.infer<typeof createBrandSchema>;
export type UpdateBrandInput = z.infer<typeof updateBrandSchema>;
