"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Lock, Mail, MailCheck, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { useAuth } from "@/components/providers/auth-provider";
import { FormAlert } from "@/components/ui/form-alert";
import { FormField, fieldA11y } from "@/components/ui/form-field";
import { Checkbox } from "@/components/ui/checkbox";
import { IconInput } from "@/components/ui/icon-input";
import { PasswordInput } from "@/components/ui/password-input";
import { SubmitButton } from "@/components/ui/submit-button";
import { ROUTES } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { signUpSchema, type SignUpFormValues, type SignUpInput } from "@/lib/schemas/auth";
import { useCaptcha } from "./captcha";
import { GoogleSignIn, useGoogleSignInAvailable } from "./google-button";
import { ResendConfirmation } from "./resend-confirmation";

export function SignUpForm() {
  const { auth } = useAuth();
  const router = useRouter();
  const captcha = useCaptcha();
  const googleAvailable = useGoogleSignInAvailable();
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpFormValues, unknown, SignUpInput>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { fullName: "", email: "", companyName: "", password: "", acceptTerms: false },
  });

  async function onSubmit({ fullName, email, password, companyName }: SignUpInput) {
    setFormError(null);
    try {
      const result = await auth.signUp({ fullName, email, password, companyName, captchaToken: captcha.token });
      if (result.needsEmailConfirmation) {
        setConfirmationEmail(email);
        return;
      }
      router.replace(ROUTES.overview);
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      captcha.reset();
    }
  }

  if (confirmationEmail) {
    return (
      <div className="space-y-5">
        <div className="rounded-2xl border bg-muted/50 p-6 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <MailCheck className="size-6" aria-hidden />
          </span>
          <h2 className="mt-4 text-lg font-semibold">Check your inbox</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            We sent a confirmation link to{" "}
            <span className="font-medium text-foreground">{confirmationEmail}</span>. Open it on any
            device to activate your account. It can take a minute, so check your spam folder too.
          </p>
        </div>
        <ResendConfirmation email={confirmationEmail} />
        <p className="text-center">
          <Link href={ROUTES.login} className="text-sm font-medium text-primary hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {googleAvailable && <GoogleSignIn next={ROUTES.overview} />}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        {formError && <FormAlert>{formError}</FormAlert>}

        <FormField id="fullName" label="Full name" error={errors.fullName?.message}>
          <IconInput
            icon={User}
            className="h-12 rounded-xl text-[0.9375rem]"
            {...fieldA11y("fullName", errors.fullName?.message)}
            autoComplete="name"
            placeholder="Alex Morgan"
            autoFocus
            {...register("fullName")}
          />
        </FormField>

        <FormField id="email" label="Work email" error={errors.email?.message}>
          <IconInput
            icon={Mail}
            className="h-12 rounded-xl text-[0.9375rem]"
            {...fieldA11y("email", errors.email?.message)}
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            {...register("email")}
          />
        </FormField>

        <FormField id="companyName" label="Company (optional)" error={errors.companyName?.message}>
          <IconInput
            icon={Building2}
            className="h-12 rounded-xl text-[0.9375rem]"
            {...fieldA11y("companyName", errors.companyName?.message)}
            autoComplete="organization"
            placeholder="Your store or brand"
            {...register("companyName")}
          />
        </FormField>

        <FormField
          id="password"
          label="Password"
          error={errors.password?.message}
          hint="At least 8 characters, with a letter and a number."
        >
          <PasswordInput
            icon={Lock}
            className="h-12 rounded-xl text-[0.9375rem]"
            {...fieldA11y("password", errors.password?.message, "hint")}
            autoComplete="new-password"
            placeholder="Create a password"
            {...register("password")}
          />
        </FormField>

        <div>
          <label htmlFor="acceptTerms" className="flex cursor-pointer items-start gap-3 text-sm leading-snug text-muted-foreground">
            <Checkbox
              id="acceptTerms"
              className="mt-px"
              aria-invalid={errors.acceptTerms ? true : undefined}
              aria-describedby={errors.acceptTerms ? "acceptTerms-error" : undefined}
              {...register("acceptTerms")}
            />
            <span>
              I agree to the{" "}
              <Link href={ROUTES.terms} target="_blank" className="font-medium text-primary hover:underline">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href={ROUTES.privacy} target="_blank" className="font-medium text-primary hover:underline">
                Privacy Policy
              </Link>
              .
            </span>
          </label>
          {errors.acceptTerms && (
            <p id="acceptTerms-error" role="alert" className="mt-1.5 text-sm text-destructive">
              {errors.acceptTerms.message}
            </p>
          )}
        </div>

        {captcha.widget}

        <SubmitButton
          size="lg"
          className="h-12 w-full rounded-xl text-[0.9375rem] font-semibold"
          loading={isSubmitting}
          loadingText="Creating account…"
          disabled={!captcha.ready}
        >
          Create account
        </SubmitButton>
      </form>
    </div>
  );
}
