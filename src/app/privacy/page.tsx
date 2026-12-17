import type { Metadata } from "next";

import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Privacy Policy" };

// TODO(before launch): replace with the real Privacy Policy.
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      mustCover={[
        "What we collect: account details (name, email, company), sign-in times and activity in the app",
        "Sign-in with Google: which profile data we receive",
        "Where data is stored and which providers process it (hosting, database, email)",
        "How long we keep data, and how to export or delete your account",
        "Cookies and your rights (e.g. GDPR access and deletion requests)",
      ]}
    />
  );
}
