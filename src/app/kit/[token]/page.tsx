import type { Metadata } from "next";

import { ClientKitPage } from "@/components/delivery/kit-page";
import { getBrandKit, kitMetadata } from "@/lib/share/server";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/kit/[token]">): Promise<Metadata> {
  const { token } = await params;
  return kitMetadata(token);
}

/** A brand's client delivery page: every link, QR code, embed code and file, in one place. */
export default async function KitRoute({ params }: PageProps<"/kit/[token]">) {
  const { token } = await params;
  const initial = await getBrandKit(token);
  return <ClientKitPage token={token} initial={initial} />;
}
