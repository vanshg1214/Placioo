"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { getErrorMessage } from "@/lib/errors";
import {
  createProjectSchema,
  PROJECT_DESCRIPTION_MAX,
  PROJECT_NAME_MAX,
  type CreateProjectInput,
} from "@/lib/schemas/project";

interface ProjectDetailsFormProps {
  defaultValues?: Partial<CreateProjectInput>;
  submitLabel: string;
  pendingLabel: string;
  /** Prefix for DOM ids so two forms can coexist on a page. */
  idPrefix?: string;
  autoFocus?: boolean;
  /** Disable submit until the user changes something (edit forms). */
  requireChanges?: boolean;
  /** Rendered beside the submit button (e.g. a Cancel button). */
  secondaryAction?: React.ReactNode;
  onSubmit: (values: CreateProjectInput) => Promise<void>;
}

/** Shared by New Collection and collection settings so validation stays identical. */
export function ProjectDetailsForm({
  defaultValues,
  submitLabel,
  pendingLabel,
  idPrefix = "project",
  autoFocus = false,
  requireChanges = false,
  secondaryAction,
  onSubmit,
}: ProjectDetailsFormProps) {
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CreateProjectInput>({
    resolver: zodResolver(createProjectSchema),
    defaultValues: { name: "", description: "", ...defaultValues },
  });

  async function submit(values: CreateProjectInput) {
    setFormError(null);
    try {
      await onSubmit(values);
    } catch (error) {
      setFormError(getErrorMessage(error));
    }
  }

  const nameId = `${idPrefix}-name`;
  const descriptionId = `${idPrefix}-description`;

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
      {formError && <FormAlert>{formError}</FormAlert>}

      <FormField id={nameId} label="Collection name" error={errors.name?.message}>
        <Input
          {...fieldA11y(nameId, errors.name?.message)}
          placeholder="e.g. Bathroom 2026"
          maxLength={PROJECT_NAME_MAX}
          autoComplete="off"
          autoFocus={autoFocus}
          {...register("name")}
        />
      </FormField>

      <FormField
        id={descriptionId}
        label="Description (optional)"
        error={errors.description?.message}
      >
        <Textarea
          {...fieldA11y(descriptionId, errors.description?.message)}
          rows={3}
          placeholder="What is in this collection?"
          maxLength={PROJECT_DESCRIPTION_MAX}
          {...register("description")}
        />
      </FormField>

      <div className="flex items-center justify-end gap-2 pt-2">
        {secondaryAction}
        <SubmitButton loading={isSubmitting} loadingText={pendingLabel} disabled={requireChanges && !isDirty}>
          {submitLabel}
        </SubmitButton>
      </div>
    </form>
  );
}
