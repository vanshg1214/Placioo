"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";
import { getErrorMessage } from "@/lib/errors";
import { updatePasswordSchema, type UpdatePasswordInput } from "@/lib/schemas/auth";

export function PasswordForm() {
  const { auth } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<UpdatePasswordInput>({
    resolver: zodResolver(updatePasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  async function onSubmit({ password }: UpdatePasswordInput) {
    setFormError(null);
    try {
      await auth.updatePassword(password);
      reset();
      toast.success("Password changed");
    } catch (error) {
      setFormError(getErrorMessage(error));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {formError && <FormAlert>{formError}</FormAlert>}

      <FormField
        id="settings-password"
        label="New password"
        error={errors.password?.message}
        hint="At least 8 characters, with a letter and a number."
      >
        <PasswordInput
          {...fieldA11y("settings-password", errors.password?.message, "hint")}
          autoComplete="new-password"
          {...register("password")}
        />
      </FormField>

      <FormField
        id="settings-confirm"
        label="Confirm new password"
        error={errors.confirmPassword?.message}
      >
        <PasswordInput
          {...fieldA11y("settings-confirm", errors.confirmPassword?.message)}
          autoComplete="new-password"
          {...register("confirmPassword")}
        />
      </FormField>

      <div className="flex justify-end pt-2">
        <SubmitButton loading={isSubmitting} loadingText="Updating…">
          Change password
        </SubmitButton>
      </div>
    </form>
  );
}
