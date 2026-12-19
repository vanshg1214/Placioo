/**
 * What a product's QR code opens: its page, ready to start AR, marked as
 * coming from a QR code (so analytics can tell scans from clicks).
 */
export function qrTargetUrl(pageUrl: string): string {
  const url = new URL(pageUrl);
  url.searchParams.set("ar", "1");
  url.searchParams.set("src", "qr");
  return url.toString();
}
