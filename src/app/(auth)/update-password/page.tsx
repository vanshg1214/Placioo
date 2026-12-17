import type { Metadata } from "next";

import { AuthCard } from "@/components/auth/auth-card";
import { UpdatePasswordForm } from "@/components/auth/update-password-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default function UpdatePasswordPage() {
  return (
    <AuthCard
      eyebrow="Almost done"
      title="Choose a new password"
      description="Pick something strong that you don't use anywhere else."
    >
      <UpdatePasswordForm />
    </AuthCard>
  );
}
