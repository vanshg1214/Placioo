import type { Metadata } from "next";

import { AdminActivityView } from "@/components/admin/activity-view";

export const metadata: Metadata = { title: "Activity" };

export default function AdminActivityPage() {
  return <AdminActivityView />;
}
