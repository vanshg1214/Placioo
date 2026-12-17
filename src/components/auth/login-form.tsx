"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Lock, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { useAuth } from "@/components/providers/auth-provider";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { IconInput } from "@/components/ui/icon-input";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";
import { ROUTES } from "@/lib/constants";
import { AppError, getErrorMessage } from "@/lib/errors";
import { loginSchema, type LoginInput } from "@/lib/schemas/auth";
import { safeRedirectPath } from "@/lib/utils/redirect";
import { useCaptcha } from "./captcha";
import { GoogleSignIn, useGoogleSignInAvailable } from "./google-button";
import { ResendConfirmation } from "./resend-confirmation";

/** Messages for `/login?error=…`, set by the auth routes. */
const LINK_ERRORS: Record<string, string> = {
  link_invalid: "That link is invalid or has expired. Please try again.",
  oauth_failed: "Google sign-in didn't complete. Please try again.",
  oauth_cancelled: "Google sign-in was cancelled.",
};

export function LoginForm() {
  const { auth } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const captcha = useCaptcha();
  const googleAvailable = useGoogleSignInAvailable();
  const [formError, setFormError] = useState<string | null>(null);
  // Set when the account exists but its email isn't confirmed yet.
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const next = safeRedirectPath(searchParams.get("next"), ROUTES.overview);
  const linkError = LINK_ERRORS[searchParams.get("error") ?? ""];

  async function onSubmit(values: LoginInput) {
    setFormError(null);
    setUnconfirmedEmail(null);
    try {
      await auth.signIn({ ...values, captchaToken: captcha.token });
      router.replace(next);
    } catch (error) {
      if (error instanceof AppError && error.code === "email_not_confirmed") setUnconfirmedEmail(values.email);
      setFormError(getErrorMessage(error));
    } finally {
      captcha.reset();
    }
  }

  return (
    <div className="space-y-6">
      {linkError && !formError && <FormAlert>{linkError}</FormAlert>}
      {googleAvailable && <GoogleSignIn next={next} />}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        {formError && <FormAlert>{formError}</FormAlert>}
        {unconfirmedEmail && <ResendConfirmation email={unconfirmedEmail} />}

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

        <FormField
          id="password"
          label="Password"
          error={errors.password?.message}
          labelAction={
            <Link
              href={ROUTES.forgotPassword}
              className="text-sm font-medium text-primary hover:underline"
            >
              Forgot password?
            </Link>
          }
        >
          <PasswordInput
            icon={Lock}
            className="h-12 rounded-xl text-[0.9375rem]"
            {...fieldA11y("password", errors.password?.message)}
            autoComplete="current-password"
            placeholder="Your password"
            {...register("password")}
          />
        </FormField>

        {captcha.widget}

        <SubmitButton
          size="lg"
          className="h-12 w-full rounded-xl text-[0.9375rem] font-semibold"
          loading={isSubmitting}
          loadingText="Signing in…"
          disabled={!captcha.ready}
        >
          Sign in
        </SubmitButton>
      </form>
    </div>
  );
}
