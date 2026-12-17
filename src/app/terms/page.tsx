import type { Metadata } from "next";

import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Terms of Service" };

// TODO(before launch): replace with the real Terms of Service.
export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      mustCover={[
        "Who may use the service and account responsibilities",
        "Content you upload (3D models, images): your ownership and the licence you give us to host it",
        "Acceptable use, and our right to suspend accounts or take sites offline",
        "Plans, payment and cancellation",
        "Liability, warranties and governing law",
      ]}
    />
  );
}
