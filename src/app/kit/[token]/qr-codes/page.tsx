import type { Metadata } from "next";

import { KitQrSheet } from "@/components/delivery/kit-page";
import { getBrandKit } from "@/lib/share/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "QR codes to print", robots: { index: false, follow: false } };

/** The delivery page's QR codes, laid out on A4 pages for printing. */
export default async function KitQrCodesRoute({ params }: PageProps<"/kit/[token]/qr-codes">) {
  const { token } = await params;
  const initial = await getBrandKit(token);
  return <KitQrSheet token={token} initial={initial} />;
}
