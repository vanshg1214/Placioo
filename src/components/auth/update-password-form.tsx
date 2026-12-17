"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/password-input";
import { Skeleton } from "@/components/ui/skeleton";
import { SubmitButton } from "@/components/ui/submit-button";
import { ROUTES } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { updatePasswordSchema, type UpdatePasswordInput } from "@/lib/schemas/auth";

/** Used after following a recovery link (the callback route has already created a session). */
export function UpdatePasswordForm() {
  const { auth, status } = useAuth();
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<UpdatePasswordInput>({
    resolver: zodResolver(updatePasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  async function onSubmit({ password }: UpdatePasswordInput) {
    setFormError(null);
    try {
      await auth.updatePassword(password);
      toast.success("Password updated");
      router.replace(ROUTES.overview);
    } catch (error) {
      setFormError(getErrorMessage(error));
    }
  }

  if (status === "loading") return <Skeleton className="h-48 w-full" />;

  if (status === "unauthenticated") {
    return (
      <div className="space-y-4">
        <FormAlert>This reset link is invalid or has expired.</FormAlert>
        <Link
          href={ROUTES.forgotPassword}
          className="inline-block text-sm font-medium text-primary hover:underline"
        >
          Request a new link
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      {formError && <FormAlert>{formError}</FormAlert>}

      <FormField
        id="password"
        label="New password"
        error={errors.password?.message}
        hint="At least 8 characters, with a letter and a number."
      >
        <PasswordInput
          icon={Lock}
          className="h-12 rounded-xl text-[0.9375rem]"
          {...fieldA11y("password", errors.password?.message, "hint")}
          autoComplete="new-password"
          autoFocus
          {...register("password")}
        />
      </FormField>

      <FormField id="confirmPassword" label="Confirm password" error={errors.confirmPassword?.message}>
        <PasswordInput
          icon={Lock}
          className="h-12 rounded-xl text-[0.9375rem]"
          {...fieldA11y("confirmPassword", errors.confirmPassword?.message)}
          autoComplete="new-password"
          {...register("confirmPassword")}
        />
      </FormField>

      <SubmitButton size="lg" className="h-12 w-full rounded-xl text-[0.9375rem] font-semibold" loading={isSubmitting} loadingText="Updating…">
        Update password
      </SubmitButton>
    </form>
  );
}
