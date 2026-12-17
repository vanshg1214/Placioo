import type { Metadata } from "next";

import { AdminUserDetailView } from "@/components/admin/user-detail-view";

export const metadata: Metadata = { title: "User" };

export default async function AdminUserPage({ params }: PageProps<"/admin/users/[userId]">) {
  const { userId } = await params;
  return <AdminUserDetailView userId={userId} />;
}
