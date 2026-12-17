"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Mail } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { useAuth } from "@/components/providers/auth-provider";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { IconInput } from "@/components/ui/icon-input";
import { SubmitButton } from "@/components/ui/submit-button";
import { getErrorMessage } from "@/lib/errors";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@/lib/schemas/auth";
import { useCaptcha } from "./captcha";

export function ForgotPasswordForm() {
  const { auth, backendKind } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const captcha = useCaptcha();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit({ email }: ForgotPasswordInput) {
    setFormError(null);
    try {
      await auth.requestPasswordReset(email, { captchaToken: captcha.token });
      setSentTo(email);
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      captcha.reset();
    }
  }

  if (sentTo) {
    return (
      <div className="space-y-4">
        {/* Wording does not reveal whether the account exists. */}
        <FormAlert variant="success">
          If an account exists for <span className="font-medium">{sentTo}</span>, a reset link is
          on its way. It expires in one hour.
        </FormAlert>
        {backendKind === "local" && (
          <FormAlert variant="info">
            Local dev mode has no mailer, so no email is sent. Sign in and change your password
            from Settings instead.
          </FormAlert>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      {formError && <FormAlert>{formError}</FormAlert>}

      <FormField id="email" label="Email" error={errors.email?.message}>
        <IconInput
          icon={Mail}
          className="h-12 rounded-xl text-[0.9375rem]"
          {...fieldA11y("email", errors.email?.message)}
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          autoFocus
          {...register("email")}
        />
      </FormField>

      {captcha.widget}

      <SubmitButton size="lg" className="h-12 w-full rounded-xl text-[0.9375rem] font-semibold" loading={isSubmitting} loadingText="Sending link…" disabled={!captcha.ready}>
        Send reset link
      </SubmitButton>
    </form>
  );
}
