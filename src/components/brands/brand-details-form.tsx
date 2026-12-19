"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { useBrandSlugCheck } from "@/hooks/use-brands";
import { usePageOrigin } from "@/hooks/use-origin";
import { SITE_SLUG_MAX, suggestSiteSlug, validateSiteSlug } from "@/lib/catalog/slug";
import { getErrorMessage } from "@/lib/errors";
import { BRAND_DESCRIPTION_MAX, BRAND_NAME_MAX, createBrandSchema, type CreateBrandInput } from "@/lib/schemas/brand";
import { cn } from "@/lib/utils";

interface BrandDetailsFormProps {
  /** Set when editing; omitted when creating (the address then follows the name until edited). */
  brandId?: string;
  defaultValues?: Partial<CreateBrandInput>;
  submitLabel: string;
  pendingLabel: string;
  idPrefix?: string;
  autoFocus?: boolean;
  requireChanges?: boolean;
  /** Shown under the address field (e.g. what changing it does). */
  addressHint?: string;
  secondaryAction?: React.ReactNode;
  onSubmit: (values: CreateBrandInput) => Promise<void>;
}

/** Name, web address and description of a brand. Shared by "New brand" and brand settings. */
export function BrandDetailsForm({
  brandId,
  defaultValues,
  submitLabel,
  pendingLabel,
  idPrefix = "brand",
  autoFocus = false,
  requireChanges = false,
  addressHint,
  secondaryAction,
  onSubmit,
}: BrandDetailsFormProps) {
  const origin = usePageOrigin();
  const [formError, setFormError] = useState<string | null>(null);
  // While creating, the address follows the name until the user types their own.
  const [addressEdited, setAddressEdited] = useState(brandId !== undefined);

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CreateBrandInput>({
    resolver: zodResolver(createBrandSchema),
    defaultValues: { name: "", slug: "", description: "", ...defaultValues },
  });

  const name = useWatch({ control, name: "name" });
  const slug = useWatch({ control, name: "slug" });
  const [debounced, setDebounced] = useState(slug);

  useEffect(() => {
    if (!addressEdited) setValue("slug", name.trim() ? suggestSiteSlug(name) : "", { shouldDirty: true });
  }, [name, addressEdited, setValue]);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(slug), 350);
    return () => clearTimeout(timer);
  }, [slug]);

  const formatProblem = slug ? validateSiteSlug(slug) : null;
  const unchanged = brandId !== undefined && slug === defaultValues?.slug;
  const check = useBrandSlugCheck(debounced, brandId, Boolean(slug) && !formatProblem && debounced === slug && !unchanged);
  const taken = !unchanged && check.data === "taken";
  const checking = !unchanged && Boolean(slug) && !formatProblem && (check.isFetching || debounced !== slug);

  async function submit(values: CreateBrandInput) {
    setFormError(null);
    try {
      await onSubmit(values);
    } catch (error) {
      setFormError(getErrorMessage(error));
    }
  }

  const ids = { name: `${idPrefix}-name`, slug: `${idPrefix}-slug`, description: `${idPrefix}-description` };
  const slugError = errors.slug?.message ?? formatProblem ?? (taken ? "Another brand already uses this address. Try another." : undefined);
  const slugField = register("slug");

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
      {formError && <FormAlert>{formError}</FormAlert>}

      <FormField id={ids.name} label="Brand name" error={errors.name?.message}>
        <Input
          {...fieldA11y(ids.name, errors.name?.message)}
          placeholder="e.g. Harbor Kitchens"
          maxLength={BRAND_NAME_MAX}
          autoComplete="off"
          autoFocus={autoFocus}
          {...register("name")}
        />
      </FormField>

      <FormField
        id={ids.slug}
        label="Web address"
        error={slugError}
        hint={slugError ? undefined : (addressHint ?? "Every product link of the brand starts with this. Lowercase letters, numbers and dashes.")}
      >
        <div
          className={cn(
            "flex h-10 items-center overflow-hidden rounded-lg border bg-background text-sm focus-within:ring-3 focus-within:ring-ring/50",
            slugError ? "border-destructive" : "border-input",
          )}
        >
          <span className="max-w-[55%] shrink-0 truncate border-r bg-muted/50 px-3 py-2 font-mono text-[0.8125rem] text-muted-foreground">
            {origin.replace(/^https?:\/\//, "")}/p/
          </span>
          <input
            {...fieldA11y(ids.slug, slugError)}
            {...slugField}
            maxLength={SITE_SLUG_MAX}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              event.target.value = event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-");
              setAddressEdited(true);
              void slugField.onChange(event);
            }}
            className="h-full min-w-0 flex-1 bg-transparent px-3 font-mono text-[0.8125rem] outline-none"
          />
          <span className="pr-3">
            {checking && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />}
            {!checking && !unchanged && !formatProblem && check.data === "available" && debounced === slug && (
              <Check className="size-4 text-emerald-600" aria-label="Available" />
            )}
          </span>
        </div>
      </FormField>

      <FormField id={ids.description} label="About the brand (optional)" error={errors.description?.message} hint="Shown on the brand's page.">
        <Textarea
          {...fieldA11y(ids.description, errors.description?.message)}
          rows={3}
          placeholder="e.g. Kitchen taps and sinks, made in Portugal."
          maxLength={BRAND_DESCRIPTION_MAX}
          {...register("description")}
        />
      </FormField>

      <div className="flex items-center justify-end gap-2 pt-2">
        {secondaryAction}
        <SubmitButton
          loading={isSubmitting}
          loadingText={pendingLabel}
          disabled={(requireChanges && !isDirty) || taken || checking || Boolean(formatProblem)}
        >
          {submitLabel}
        </SubmitButton>
      </div>
    </form>
  );
}
