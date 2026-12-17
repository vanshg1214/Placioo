"use client";

import { Check, Copy, QrCode } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/* eslint-disable @next/next/no-img-element -- a generated data: URL needs no optimisation */

const isLocalHost = (hostname: string) =>
  ["localhost", "127.0.0.1", "[::1]"].includes(hostname) || hostname.endsWith(".localhost");

/**
 * "Scan to open on your phone". The code points at the AR page on whatever
 * address you are using now, so if your phone can't reach that address (for
 * example localhost), we say so instead of showing a code that silently fails.
 */
export function QrCard({ url }: { url: string }) {
  const [image, setImage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#0a0a0b", light: "#ffffff" } })
      .then((dataUrl) => !cancelled && setImage(dataUrl))
      .catch(() => !cancelled && setImage(null));
    return () => {
      cancelled = true;
    };
  }, [url]);

  const local = isLocalHost(new URL(url).hostname);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it manually.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-4">
        <div className="flex size-[7.5rem] shrink-0 items-center justify-center rounded-xl border bg-white p-1.5">
          {image ? <img src={image} alt="QR code that opens the AR page on a phone" className="size-full" /> : <QrCode className="size-8 text-muted-foreground" aria-hidden />}
        </div>
        <div className="min-w-0 space-y-2">
          <p className="text-sm font-semibold">Scan with your phone</p>
          <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
            Point your phone&apos;s camera at the code to open this product on your phone, then tap “View in your space”. You may
            need to sign in on your phone.
          </p>
          <Button variant="outline" size="sm" onClick={copy}>
            {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
          </Button>
        </div>
      </div>

      {local && (
        <p className="rounded-xl border border-warning/30 bg-warning-soft p-3.5 text-[0.8125rem] leading-relaxed">
          <strong className="font-semibold">Your phone can&apos;t open localhost.</strong> This code points to your own computer.
          To test AR on a phone, open this studio through your deployed site or a secure tunnel (an https:// address), then scan
          the code from there.
        </p>
      )}
    </div>
  );
}
