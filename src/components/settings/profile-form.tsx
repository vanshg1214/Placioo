"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { getErrorMessage } from "@/lib/errors";
import { profileSchema, type ProfileFormValues, type ProfileInput } from "@/lib/schemas/auth";

export function ProfileForm() {
  const { user, auth } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileFormValues, unknown, ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: user?.fullName ?? "", companyName: user?.companyName ?? "" },
  });

  async function onSubmit(values: ProfileInput) {
    setFormError(null);
    try {
      const updated = await auth.updateProfile(values);
      reset({ fullName: updated.fullName ?? "", companyName: updated.companyName ?? "" });
      toast.success("Profile updated");
    } catch (error) {
      setFormError(getErrorMessage(error));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {formError && <FormAlert>{formError}</FormAlert>}

      <FormField id="profile-email" label="Email">
        <Input id="profile-email" value={user?.email ?? ""} readOnly disabled />
      </FormField>

      <FormField id="profile-name" label="Full name" error={errors.fullName?.message}>
        <Input
          {...fieldA11y("profile-name", errors.fullName?.message)}
          autoComplete="name"
          {...register("fullName")}
        />
      </FormField>

      <FormField id="profile-company" label="Company (optional)" error={errors.companyName?.message}>
        <Input
          {...fieldA11y("profile-company", errors.companyName?.message)}
          autoComplete="organization"
          {...register("companyName")}
        />
      </FormField>

      <div className="flex justify-end pt-2">
        <SubmitButton loading={isSubmitting} loadingText="Saving…" disabled={!isDirty}>
          Save profile
        </SubmitButton>
      </div>
    </form>
  );
}
