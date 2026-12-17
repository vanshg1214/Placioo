import type { Metadata } from "next";
import Link from "next/link";

import { AuthCard } from "@/components/auth/auth-card";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { GuestGuard } from "@/components/auth/guest-guard";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <GuestGuard>
      <AuthCard
        eyebrow="Account recovery"
        title="Reset your password"
        description="Enter your email and we'll send you a link to choose a new one."
        footer={
          <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
            Back to sign in
          </Link>
        }
      >
        <ForgotPasswordForm />
      </AuthCard>
    </GuestGuard>
  );
}
