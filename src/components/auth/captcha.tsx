"use client";

import { useEffect, useRef, useState } from "react";

import { env } from "@/lib/env";

/**
 * Cloudflare Turnstile CAPTCHA. Shown only when NEXT_PUBLIC_TURNSTILE_SITE_KEY
 * is set. The token goes to Supabase with the sign-up/sign-in/reset request,
 * and Supabase verifies it (enable CAPTCHA protection in its dashboard).
 */

interface TurnstileApi {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile missing")));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Turnstile failed to load"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

function TurnstileWidget({ siteKey, onToken }: { siteKey: string; onToken: (token: string | null) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  // The latest callback, without re-rendering the widget when it changes.
  const onTokenRef = useRef(onToken);
  useEffect(() => {
    onTokenRef.current = onToken;
  });

  useEffect(() => {
    let widgetId: string | null = null;
    let cancelled = false;

    loadTurnstile().then(
      (turnstile) => {
        if (cancelled || !container.current) return;
        widgetId = turnstile.render(container.current, {
          sitekey: siteKey,
          appearance: "interaction-only",
          callback: (token: string) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": () => onTokenRef.current(null),
        });
      },
      () => !cancelled && setFailed(true),
    );

    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [siteKey]);

  if (failed) {
    return (
      <p role="alert" className="text-sm text-destructive">
        The security check couldn&apos;t load. Check your connection or disable content blockers, then reload the page.
      </p>
    );
  }
  return <div ref={container} className="min-h-0 empty:hidden" />;
}

/**
 * CAPTCHA state for one form. `widget` is null when CAPTCHA is off.
 * Tokens are single-use: call `reset()` after every submit.
 */
export function useCaptcha() {
  const siteKey = env.turnstileSiteKey;
  const [token, setToken] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);

  return {
    enabled: Boolean(siteKey),
    /** Pass to the auth call; undefined when CAPTCHA is off. */
    token: token ?? undefined,
    /** True when the form may be submitted. */
    ready: !siteKey || token !== null,
    reset() {
      setToken(null);
      setGeneration((n) => n + 1);
    },
    // Remounting (new key) renders a fresh challenge.
    widget: siteKey ? <TurnstileWidget key={generation} siteKey={siteKey} onToken={setToken} /> : null,
  };
}
