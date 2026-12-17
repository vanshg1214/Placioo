"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { getErrorMessage } from "@/lib/errors";
import {
  CURRENCIES,
  METADATA_LABEL_MAX,
  METADATA_MAX_PAIRS,
  METADATA_VALUE_MAX,
  metadataToSpecs,
  specsToMetadata,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_NAME_MAX,
  parsePrice,
  productFormSchema,
  type ProductFormValues,
  type UpdateProductInput,
} from "@/lib/schemas/product";
import type { Category, Product } from "@/types/domain";

interface ProductFormProps {
  product: Product;
  categories: readonly Category[];
  onSubmit: (input: UpdateProductInput) => Promise<void>;
}

function toFormValues(product: Product): ProductFormValues {
  return {
    name: product.name,
    description: product.description,
    categoryId: product.categoryId ?? "",
    price: product.price === null ? "" : String(product.price),
    currency: (CURRENCIES as readonly string[]).includes(product.currency)
      ? (product.currency as ProductFormValues["currency"])
      : "USD",
    status: product.status,
    arEnabled: product.arEnabled,
    specs: metadataToSpecs(product.metadata),
  };
}

export function ProductForm({ product, categories, onSubmit }: ProductFormProps) {
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: toFormValues(product),
  });

  const specs = useFieldArray({ control, name: "specs" });

  async function submit(values: ProductFormValues) {
    setFormError(null);
    try {
      await onSubmit({
        name: values.name,
        description: values.description,
        categoryId: values.categoryId === "" ? null : values.categoryId,
        price: parsePrice(values.price),
        currency: values.currency,
        status: values.status,
        arEnabled: values.arEnabled,
        metadata: specsToMetadata(values.specs),
      });
      reset(values); // saved values become the new baseline, so "Save" disables again
    } catch (error) {
      setFormError(getErrorMessage(error));
    }
  }

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
      {formError && <FormAlert>{formError}</FormAlert>}

      <FormField id="product-name" label="Product name" error={errors.name?.message}>
        <Input {...fieldA11y("product-name", errors.name?.message)} maxLength={PRODUCT_NAME_MAX} autoComplete="off" {...register("name")} />
      </FormField>

      <FormField id="product-description" label="Description" error={errors.description?.message}>
        <Textarea
          {...fieldA11y("product-description", errors.description?.message)}
          rows={4}
          maxLength={PRODUCT_DESCRIPTION_MAX}
          placeholder="Materials, dimensions, what makes it special…"
          {...register("description")}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="product-category" label="Category">
          <NativeSelect id="product-category" {...register("categoryId")}>
            <option value="">Uncategorised</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </NativeSelect>
        </FormField>

        <FormField id="product-status" label="Status">
          <NativeSelect id="product-status" {...register("status")}>
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </NativeSelect>
        </FormField>
      </div>

      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <FormField id="product-price" label="Price (optional)" error={errors.price?.message}>
          <Input
            {...fieldA11y("product-price", errors.price?.message)}
            inputMode="decimal"
            placeholder="0.00"
            autoComplete="off"
            {...register("price")}
          />
        </FormField>
        <FormField id="product-currency" label="Currency">
          <NativeSelect id="product-currency" {...register("currency")}>
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </div>

      <Controller
        control={control}
        name="arEnabled"
        render={({ field }) => (
          <div className="flex items-center justify-between gap-4 rounded-xl border p-4">
            <div>
              <label htmlFor="product-ar" className="text-sm font-medium">
                Offer AR
              </label>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Let customers place this product in their room from its link, embeds and catalogue.
              </p>
            </div>
            <Switch id="product-ar" checked={field.value} onCheckedChange={field.onChange} />
          </div>
        )}
      />

      <fieldset className="space-y-3 rounded-xl border p-4">
        <legend className="px-1 text-sm font-medium">Specifications</legend>
        <p className="-mt-1 text-xs text-muted-foreground">
          Optional details shown on your product page, like Material: Oak or Weight: 4.5 kg. Up to {METADATA_MAX_PAIRS}.
        </p>

        {specs.fields.length > 0 && (
          <ul className="space-y-2.5">
            {specs.fields.map((field, index) => {
              const labelError = errors.specs?.[index]?.label?.message;
              const valueError = errors.specs?.[index]?.value?.message;
              return (
                <li key={field.id} className="space-y-1">
                  <div className="flex items-start gap-2">
                    <Input
                      aria-label={`Specification ${index + 1} name`}
                      aria-invalid={labelError ? true : undefined}
                      placeholder="Name, e.g. Material"
                      maxLength={METADATA_LABEL_MAX}
                      autoComplete="off"
                      {...register(`specs.${index}.label`)}
                    />
                    <Input
                      aria-label={`Specification ${index + 1} value`}
                      aria-invalid={valueError ? true : undefined}
                      placeholder="Value, e.g. Oak"
                      maxLength={METADATA_VALUE_MAX}
                      autoComplete="off"
                      {...register(`specs.${index}.value`)}
                    />
                    <Button type="button" variant="ghost" size="icon" aria-label={`Remove specification ${index + 1}`} onClick={() => specs.remove(index)}>
                      <Trash2 />
                    </Button>
                  </div>
                  {(labelError || valueError) && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {labelError ?? valueError}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {errors.specs?.root?.message && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {errors.specs.root.message}
          </p>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={specs.fields.length >= METADATA_MAX_PAIRS}
          onClick={() => specs.append({ label: "", value: "" })}
        >
          <Plus /> Add specification
        </Button>
      </fieldset>

      <div className="flex items-center justify-between gap-3 pt-1">
        {/* Says why the button is (in)active, so a greyed-out button never looks broken. */}
        <p className="text-[0.8125rem] text-muted-foreground" role="status" aria-live="polite">
          {isDirty ? (
            <span className="font-medium text-foreground">You have unsaved changes</span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-3.5 text-success" aria-hidden /> All changes saved
            </span>
          )}
        </p>
        <SubmitButton loading={isSubmitting} loadingText="Saving…" disabled={!isDirty}>
          Save changes
        </SubmitButton>
      </div>
    </form>
  );
}
