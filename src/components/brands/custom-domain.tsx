"use client";

import { CircleCheck, CircleDashed, ExternalLink, Globe, RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBrandDomain, useDomainCheck } from "@/hooks/use-brands";
import { getBackend } from "@/lib/data";
import { dnsRecordName, DNS_TARGETS, type DomainCheck } from "@/lib/domains";
import { getErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { Brand } from "@/types/domain";

/**
 * The brand's website on its own address, such as ar.harborkitchens.com:
 * connect it, follow the DNS steps, and see when it works.
 */
export function CustomDomain({ brand }: { brand: Brand }) {
  const setDomain = useBrandDomain();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const domain = brand.customDomain;
  const local = getBackend().kind === "local";

  async function connect(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await setDomain.mutateAsync({ id: brand.id, domain: value });
      setValue("");
      toast.success("Domain saved. Now set up its DNS.");
    } catch (cause) {
      setError(getErrorMessage(cause));
    }
  }

  async function remove() {
    try {
      await setDomain.mutateAsync({ id: brand.id, domain: null });
      setConfirmRemove(false);
      toast.success("Domain disconnected");
    } catch (cause) {
      toast.error(getErrorMessage(cause));
    }
  }

  return (
    <section aria-labelledby="brand-domain-heading" className="rounded-2xl border bg-card p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Globe className="size-[1.125rem]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="brand-domain-heading" className="text-base font-semibold">
            Custom domain
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Show {brand.name}&rsquo;s website on its own address, such as ar.{brand.slug.replace(/-/g, "")}.com. Products open at
            that address too, for example /{"product-name"}.
          </p>
        </div>
      </div>

      {local && (
        <p className="mt-4 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[0.8125rem] text-foreground">
          In local development mode you can save a domain, but it only starts working once the app runs on its real address with Supabase.
        </p>
      )}

      {!domain ? (
        <form onSubmit={connect} className="mt-5">
          <Label htmlFor="custom-domain">Domain</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            <Input
              id="custom-domain"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="ar.yourbrand.com"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "custom-domain-error" : "custom-domain-hint"}
              className="max-w-sm flex-1 font-mono text-sm"
            />
            <Button type="submit" disabled={!value.trim() || setDomain.isPending}>
              {setDomain.isPending ? "Saving…" : "Connect domain"}
            </Button>
          </div>
          {error ? (
            <p id="custom-domain-error" role="alert" className="mt-2 text-sm text-destructive">
              {error}
            </p>
          ) : (
            <p id="custom-domain-hint" className="mt-2 text-xs text-muted-foreground">
              A subdomain such as ar. or 3d. works best: the brand&rsquo;s main website stays where it is.
            </p>
          )}
        </form>
      ) : (
        <div className="mt-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3">
            <div className="min-w-0">
              <p className="truncate font-mono text-sm font-medium">{domain}</p>
              <DomainStatus domain={domain} />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" nativeButton={false} render={<a href={`https://${domain}`} target="_blank" rel="noreferrer" />}>
                <ExternalLink /> Open
              </Button>
              {!confirmRemove && (
                <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(true)}>
                  Disconnect
                </Button>
              )}
            </div>
          </div>

          {confirmRemove && (
            <div role="alert" className="rounded-lg bg-muted/60 p-3 text-sm">
              <p>The website stops opening on {domain}. Its normal links keep working.</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="destructive" onClick={() => void remove()} disabled={setDomain.isPending}>
                  Disconnect domain
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          <DnsSteps domain={domain} />
        </div>
      )}
    </section>
  );
}

function DomainStatus({ domain }: { domain: string }) {
  const check = useDomainCheck(domain);
  const state: DomainCheck | null = check.data ?? null;

  let icon = <CircleDashed className="size-3.5" aria-hidden />;
  let text = "Checking…";
  let tone = "text-muted-foreground";
  if (check.error) {
    icon = <TriangleAlert className="size-3.5" aria-hidden />;
    text = "Couldn't check right now";
  } else if (state?.status === "connected") {
    icon = <CircleCheck className="size-3.5" aria-hidden />;
    text = "Connected: the website opens on this domain";
    tone = "text-success";
  } else if (state?.status === "dns-missing") {
    text = "Waiting for DNS: add the record below";
  } else if (state?.status === "dns-elsewhere") {
    icon = <TriangleAlert className="size-3.5" aria-hidden />;
    text = `The DNS points somewhere else (${state.found.join(", ")})`;
    tone = "text-warning";
  } else if (state?.status === "pending") {
    text = state.detail;
  }

  return (
    <p className={cn("mt-1 flex items-start gap-1.5 text-xs", tone)} aria-live="polite">
      <span className="mt-px">{icon}</span>
      <span>{text}</span>
      {!check.isFetching && state?.status !== "connected" && (
        <button
          type="button"
          onClick={() => void check.refetch()}
          className="ml-1 inline-flex items-center gap-1 font-medium text-foreground underline-offset-2 hover:underline"
        >
          <RefreshCw className="size-3" aria-hidden /> Check again
        </button>
      )}
    </p>
  );
}

function DnsSteps({ domain }: { domain: string }) {
  const name = dnsRecordName(domain);
  return (
    <div>
      <h3 className="text-sm font-semibold">Connect it in three steps</h3>
      <ol className="mt-3 space-y-4 text-sm">
        <li className="flex gap-3">
          <Step n={1} />
          <div className="min-w-0 flex-1">
            <p>Where the brand&rsquo;s domain is managed (GoDaddy, Namecheap, Cloudflare…), add this DNS record:</p>
            <div className="mt-2 overflow-x-auto rounded-lg border">
              <table className="w-full text-left font-mono text-[0.8125rem]">
                <thead className="bg-muted/60 font-sans text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-1.5 font-medium">Type</th>
                    <th className="px-3 py-1.5 font-medium">Name</th>
                    <th className="px-3 py-1.5 font-medium">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {name === "@" ? (
                    <tr className="border-t">
                      <td className="px-3 py-2">A</td>
                      <td className="px-3 py-2">@</td>
                      <td className="px-3 py-2">{DNS_TARGETS.a}</td>
                    </tr>
                  ) : (
                    <tr className="border-t">
                      <td className="px-3 py-2">CNAME</td>
                      <td className="px-3 py-2">{name}</td>
                      <td className="px-3 py-2">{DNS_TARGETS.cname}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {name === "@"
                ? "For a main domain (no subdomain)."
                : `If ${domain} is a main domain (such as example.co.uk), use an A record for @ with ${DNS_TARGETS.a} instead.`}
            </p>
          </div>
        </li>
        <li className="flex gap-3">
          <Step n={2} />
          <p className="min-w-0 flex-1">
            Add <span className="font-mono">{domain}</span> to the app&rsquo;s hosting project. On Vercel: Project → Settings → Domains → Add.
          </p>
        </li>
        <li className="flex gap-3">
          <Step n={3} />
          <p className="min-w-0 flex-1">Wait a few minutes. The status above turns to Connected once it works, with HTTPS.</p>
        </li>
      </ol>
    </div>
  );
}

function Step({ n }: { n: number }) {
  return (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold" aria-hidden>
      {n}
    </span>
  );
}
