import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { GuestGuard } from "@/components/auth/guest-guard";
import { LoginForm } from "@/components/auth/login-form";
import { APP_NAME, ROUTES } from "@/lib/constants";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <GuestGuard>
      <AuthCard
        eyebrow="Welcome back"
        title={`Sign in to ${APP_NAME}`}
        description="Pick up where you left off with your models, AR experiences and catalogs."
        footer={
          <>
            New here?{" "}
            <Link href={ROUTES.signup} className="font-medium text-primary hover:underline">
              Create an account
            </Link>
          </>
        }
      >
        {/* useSearchParams requires a Suspense boundary. */}
        <Suspense>
          <LoginForm />
        </Suspense>
      </AuthCard>
    </GuestGuard>
  );
}
