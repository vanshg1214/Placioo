"use client";

import { PageHeader } from "@/components/layout/page-header";
import { useAuth } from "@/components/providers/auth-provider";
import { FormAlert } from "@/components/ui/form-alert";
import { PasswordForm } from "./password-form";
import { ProfileForm } from "./profile-form";

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="rounded-2xl border bg-card p-6">
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      <p className="mt-1 mb-5 text-sm text-muted-foreground">{description}</p>
      {children}
    </section>
  );
}

export function SettingsView() {
  const { backendKind } = useAuth();

  return (
    <div className="space-y-8">
      <PageHeader title="Settings" description="Manage your account and security." />

      <div className="max-w-2xl space-y-6">
        {backendKind === "local" && (
          <FormAlert variant="info">
            <strong className="font-semibold">Local dev mode.</strong> Your data is stored in this
            browser only. Add your Supabase credentials to <code>.env.local</code> to use the real
            backend.
          </FormAlert>
        )}

        <Section id="profile-heading" title="Profile" description="How your name appears in the studio.">
          <ProfileForm />
        </Section>

        <Section
          id="password-heading"
          title="Password"
          description="Use a strong password you don't use anywhere else."
        >
          <PasswordForm />
        </Section>
      </div>
    </div>
  );
}
