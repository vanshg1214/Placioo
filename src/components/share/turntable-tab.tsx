"use client";

import { Download, Loader2, RotateCw, Square, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { readableOn } from "@/lib/ai/catalogue";
import type { SharedProduct } from "@/lib/catalog/snapshot";
import { canRecordVideo, recordTurntable, turntableFileName, VIDEO_SIZES, type Turntable, type VideoShape } from "@/lib/media/turntable";
import { cn } from "@/lib/utils";
import { formatPrice } from "./public/public-theme";
import { ColorField, Segmented } from "./controls";

const SHAPES = (Object.keys(VIDEO_SIZES) as VideoShape[]).map((id) => ({ value: id, label: VIDEO_SIZES[id].label }));

const isHex = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value);

/** Records the product turning once, as a video file to post or send. */
export function TurntableTab({ product }: { product: SharedProduct }) {
  const [shape, setShape] = useState<VideoShape>("square");
  const [seconds, setSeconds] = useState<6 | 10>(6);
  const [background, setBackground] = useState(product.viewer.background && isHex(product.viewer.background) ? product.viewer.background : "#ffffff");
  const [caption, setCaption] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<(Turntable & { url: string; name: string }) | null>(null);
  const [supported] = useState(canRecordVideo);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => (result ? () => URL.revokeObjectURL(result.url) : undefined), [result]);

  const price = formatPrice(product.price, product.currency);
  const size = VIDEO_SIZES[shape];

  async function record() {
    const controller = new AbortController();
    abort.current = controller;
    setResult(null);
    setProgress(0);
    try {
      const video = await recordTurntable(
        product,
        {
          shape,
          seconds,
          background: isHex(background) ? background : "#ffffff",
          caption: caption ? { title: product.name, subtitle: price, color: readableOn("#18181b", isHex(background) ? background : "#ffffff") } : null,
        },
        setProgress,
        controller.signal,
      );
      setResult({ ...video, url: URL.createObjectURL(video.blob), name: turntableFileName(product.slug, shape, video.extension) });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        toast.error(error instanceof Error ? error.message : "The video couldn't be made.");
      }
    } finally {
      abort.current = null;
      setProgress(null);
    }
  }

  if (!supported) {
    return (
      <p className="flex items-start gap-2 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        This browser can&apos;t record video. Open this page in Chrome, Edge or Safari to make a turntable video.
      </p>
    );
  }

  const busy = progress !== null;
  return (
    <div className="space-y-5">
      <p className="text-sm leading-relaxed text-muted-foreground">
        A short video of {product.name} turning once, made from its 3D model with the same lighting. For social posts, adverts and
        product pages. It&apos;s made on this computer in a few seconds; keep this window open until it&apos;s done.
      </p>
      <div className="grid gap-6 md:grid-cols-[15rem_1fr]">
        <fieldset disabled={busy} className="space-y-5 disabled:opacity-60">
          <div>
            <Segmented label="Shape" value={shape} options={SHAPES} onChange={setShape} />
            <p className="mt-1.5 text-xs text-muted-foreground">
              {size.width} × {size.height}, for {size.hint.toLowerCase()}.
            </p>
          </div>
          <Segmented
            label="Length"
            value={seconds}
            options={[
              { value: 6, label: "6 seconds" },
              { value: 10, label: "10 seconds" },
            ]}
            onChange={setSeconds}
          />
          <ColorField label="Background" value={background} onChange={setBackground} />
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="video-caption">Name{price ? " and price" : ""} at the bottom</Label>
            <Switch id="video-caption" checked={caption} onCheckedChange={setCaption} />
          </div>
        </fieldset>

        <div className="min-w-0">
          <div
            className={cn("mx-auto flex max-h-[22rem] items-center justify-center overflow-hidden rounded-xl border", shape === "story" ? "max-w-[12.4rem]" : "w-full")}
            style={{ aspectRatio: `${size.width} / ${size.height}`, background: isHex(background) ? background : "#ffffff" }}
          >
            {result ? (
              <video src={result.url} className="size-full" autoPlay loop muted playsInline controls aria-label={`Turntable video of ${product.name}`} />
            ) : busy ? (
              <div className="text-center text-sm" style={{ color: readableOn("#52525b", isHex(background) ? background : "#ffffff") }} role="status">
                <Loader2 className="mx-auto mb-2 size-5 animate-spin" aria-hidden />
                Making the video… {Math.round((progress ?? 0) * 100)}%
              </div>
            ) : (
              <div className="p-6 text-center text-sm" style={{ color: readableOn("#71717a", isHex(background) ? background : "#ffffff") }}>
                <RotateCw className="mx-auto mb-2 size-5 opacity-70" aria-hidden />
                The video appears here
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {busy ? (
              <Button variant="outline" onClick={() => abort.current?.abort()}>
                <Square className="size-3.5" aria-hidden /> Stop
              </Button>
            ) : (
              <Button variant={result ? "outline" : "default"} onClick={record}>
                <RotateCw className="size-4" aria-hidden /> {result ? "Make it again" : "Make video"}
              </Button>
            )}
            {result && !busy && (
              <Button nativeButton={false} render={<a href={result.url} download={result.name} />}>
                <Download className="size-4" aria-hidden /> Download {result.extension.toUpperCase()}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
