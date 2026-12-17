import type { Metadata } from "next";
import Link from "next/link";

import { AuthCard } from "@/components/auth/auth-card";
import { GuestGuard } from "@/components/auth/guest-guard";
import { SignUpForm } from "@/components/auth/signup-form";
import { ROUTES } from "@/lib/constants";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage() {
  return (
    <GuestGuard>
      <AuthCard
        eyebrow="Get started"
        title="Create your account"
        description="Set up your studio and publish your first AR-ready catalog in minutes."
        footer={
          <>
            Already have an account?{" "}
            <Link href={ROUTES.login} className="font-medium text-primary hover:underline">
              Sign in
            </Link>
          </>
        }
      >
        <SignUpForm />
      </AuthCard>
    </GuestGuard>
  );
}
