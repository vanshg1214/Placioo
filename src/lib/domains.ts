/**
 * Custom domains: a brand's website on its own address, such as
 * ar.harborkitchens.com. The domain's DNS points at the app's hosting; the
 * proxy recognises the host and shows that brand's pages.
 */

const HOSTNAME = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Default DNS targets for Vercel hosting; override with NEXT_PUBLIC_DOMAIN_CNAME / NEXT_PUBLIC_DOMAIN_A_RECORD. */
export const DNS_TARGETS = {
  cname: process.env.NEXT_PUBLIC_DOMAIN_CNAME?.trim() || "cname.vercel-dns.com",
  a: process.env.NEXT_PUBLIC_DOMAIN_A_RECORD?.trim() || "76.76.21.21",
};

/** What the domain check found. */
export type DomainCheck =
  | { status: "connected" }
  | { status: "dns-missing" }
  | { status: "dns-elsewhere"; found: string[] }
  | { status: "pending"; detail: string };

/** The app's own domain (from NEXT_PUBLIC_SITE_URL), or null. */
export function appHost(): string | null {
  const url = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Hosts that are never a brand's domain. */
function isReservedHost(host: string, appHost: string | null): boolean {
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".vercel.app") ||
    host.endsWith(".supabase.co") ||
    (appHost !== null && (host === appHost || host.endsWith(`.${appHost}`)))
  );
}

/**
 * Cleans what someone typed ("https://AR.Example.com/shop/" → "ar.example.com")
 * and checks it. `appHost` is the app's own domain, which can't be a brand's.
 */
export function normalizeDomain(input: string, appHost: string | null = null): { domain: string } | { error: string } {
  let host = input.trim().toLowerCase();
  host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  host = host.split(/[/?#]/)[0];
  host = host.replace(/:\d+$/, "").replace(/\.$/, "");
  if (!host) return { error: "Enter a domain, such as ar.yourbrand.com." };
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) return { error: "Enter a domain name, not an IP address." };
  if (!HOSTNAME.test(host)) return { error: "That isn't a valid domain. It should look like ar.yourbrand.com." };
  if (isReservedHost(host, appHost)) return { error: "That domain can't be used. Use one the brand owns, such as ar.yourbrand.com." };
  return { domain: host };
}

/** The domain part of the DNS instructions: the record name to create, "@" for a main domain. */
export function dnsRecordName(domain: string): string {
  const labels = domain.split(".");
  // Two labels (example.com) is a main domain; for others the first label is usually the subdomain.
  // Country domains such as example.co.uk can't be told apart reliably, so the UI shows both options.
  return labels.length <= 2 ? "@" : labels.slice(0, -2).join(".");
}

/** Paths on a brand's domain that are served as they are. */
const PASS_THROUGH = /^\/(p|embed|kit|api|_next)(\/|$)|^\/(embed\.js|favicon\.ico|robots\.txt)$/;

/**
 * Where a request on a brand's own domain goes inside the app:
 * "/" → the brand's website, "/kitchen-tap" → that product,
 * "/collections/taps" → that collection. Null means "serve as it is".
 */
export function customDomainPath(brandSlug: string, pathname: string): string | null {
  if (PASS_THROUGH.test(pathname)) return null;
  const path = pathname.replace(/\/+$/, "");
  return path ? `/p/${brandSlug}${path}` : `/p/${brandSlug}`;
}

/**
 * Is this request for the app itself (dashboard, sign-in, previews), as
 * opposed to a brand's custom domain? `appHosts` lists the app's own hosts.
 */
export function isAppHost(hostHeader: string | null, appHosts: readonly string[]): boolean {
  if (!hostHeader) return true;
  const host = hostHeader.toLowerCase().replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".vercel.app")) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) return true;
  return appHosts.some((app) => host === app || host === `www.${app}`);
}
