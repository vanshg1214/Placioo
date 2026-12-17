"use client";

import { useEffect, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/errors";
import { useCaptcha } from "./captcha";

const COOLDOWN_SECONDS = 60;

/** "Resend confirmation email" with a cooldown, so people can't flood the mailer. */
export function ResendConfirmation({ email }: { email: string }) {
  const { auth } = useAuth();
  const captcha = useCaptcha();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleResend() {
    setPending(true);
    setMessage(null);
    try {
      await auth.resendConfirmation(email, { captchaToken: captcha.token });
      setMessage({ tone: "ok", text: `A new link is on its way to ${email}.` });
      setCooldown(COOLDOWN_SECONDS);
    } catch (error) {
      setMessage({ tone: "error", text: getErrorMessage(error) });
    } finally {
      captcha.reset();
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      {captcha.widget}
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={handleResend}
        disabled={pending || cooldown > 0 || !captcha.ready}
      >
        {pending ? "Sending…" : cooldown > 0 ? `Resend available in ${cooldown}s` : "Resend confirmation email"}
      </Button>
      {message && (
        <p role="status" className={message.tone === "ok" ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
