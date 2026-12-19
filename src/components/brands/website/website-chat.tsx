"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  AI_BRAND_SITE_ENDPOINT,
  AI_BRAND_SITE_HISTORY,
  AI_BRAND_SITE_MAX_COLLECTIONS,
  AI_BRAND_SITE_PRODUCTS_PER_COLLECTION,
  type AiBrandSiteRequest,
  type AiBrandSiteResponse,
} from "@/lib/ai/brand-site";
import type { BrandSiteConfig } from "@/lib/brand-site/schema";
import type { ShareSnapshot } from "@/lib/catalog/snapshot";
import { cn } from "@/lib/utils";
import type { Brand } from "@/types/domain";
import type { ChatMessage } from "./website-editor";

const SUGGESTIONS = [
  "A clean, modern page for a kitchen and bathroom brand",
  "Warm and premium, with a classic serif font",
  "Write an about section from our description",
  "Make it dark, with two products per row",
];

const storageKey = (brandId: string) => `placioo.website-chat.${brandId}`;

function loadMessages(brandId: string): ChatMessage[] {
  try {
    const raw = JSON.parse(sessionStorage.getItem(storageKey(brandId)) ?? "[]") as unknown;
    return Array.isArray(raw)
      ? raw.filter((m): m is ChatMessage => typeof m?.text === "string" && (m.role === "owner" || m.role === "assistant")).slice(-40)
      : [];
  } catch {
    return [];
  }
}

/**
 * The AI chat of the Website tab. Each message sends the current settings, the
 * brand's live collections and the recent conversation; the answer replaces the
 * draft (one undo step) and the reply appears in the chat. Nothing goes live
 * until the owner publishes.
 */
export function WebsiteChat({
  brand,
  draft,
  collections,
  onApply,
}: {
  brand: Brand;
  draft: BrandSiteConfig;
  collections: ShareSnapshot[];
  onApply: (next: BrandSiteConfig) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => (typeof window === "undefined" ? [] : loadMessages(brand.id)));
  const [input, setInput] = useState("");
  const [working, setWorking] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    sessionStorage.setItem(storageKey(brand.id), JSON.stringify(messages.slice(-40)));
  }, [brand.id, messages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages, working]);

  async function send(text: string) {
    const prompt = text.trim();
    if (prompt.length < 2 || working) return;

    const listed = collections.slice(0, AI_BRAND_SITE_MAX_COLLECTIONS);
    const hidden = new Set(draft.hiddenCollections);
    const { collectionOrder: _order, hiddenCollections: _hidden, version: _version, ...current } = draft;
    void _order;
    void _hidden;
    void _version;
    const body: AiBrandSiteRequest = {
      brandId: brand.id,
      prompt,
      brand: { name: brand.name.slice(0, 200), description: brand.description.slice(0, 600) },
      collections: listed.map((collection) => ({
        name: collection.site.name.slice(0, 200),
        hidden: hidden.has(collection.site.slug),
        productCount: collection.products.length,
        products: collection.products.slice(0, AI_BRAND_SITE_PRODUCTS_PER_COLLECTION).map((p) => ({
          name: p.name.slice(0, 200),
          price: p.price,
          currency: p.currency,
        })),
      })),
      history: messages
        .filter((m) => !m.failed)
        .slice(-AI_BRAND_SITE_HISTORY)
        .map((m) => ({ role: m.role, text: m.text.slice(0, 1500) })),
      current,
    };

    setMessages((list) => [...list, { role: "owner", text: prompt }]);
    setInput("");
    setWorking(true);
    try {
      const response = await fetch(AI_BRAND_SITE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await response.json().catch(() => null)) as (AiBrandSiteResponse & { error?: { message: string } }) | null;
      if (!response.ok || !json || json.error) throw new Error(json?.error?.message ?? "The AI request failed. Please try again.");

      const { collectionOrder, hiddenCollections, ...settings } = json.draft;
      const slugAt = (n: number) => listed[n - 1]?.site.slug;
      const unlisted = draft.hiddenCollections.filter((slug) => !listed.some((c) => c.site.slug === slug));
      onApply({
        ...settings,
        version: draft.version,
        collectionOrder: collectionOrder.flatMap((n) => slugAt(n) ?? []),
        hiddenCollections: [...hiddenCollections.flatMap((n) => slugAt(n) ?? []), ...unlisted],
      });
      setMessages((list) => [...list, { role: "assistant", text: json.reply }]);
      setRemaining(json.remaining);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The AI request failed. Please try again.";
      // The failed exchange stays visible but isn't sent as history (the message goes back in the box).
      setMessages((list) => [...list.slice(0, -1), { ...list.at(-1)!, failed: true }, { role: "assistant", text: message, failed: true }]);
      setInput(prompt); // nothing lost: the message is back in the box to try again
    } finally {
      setWorking(false);
      inputRef.current?.focus();
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 ? (
          <div>
            <h2 className="text-[0.9375rem] font-semibold">Describe the website you want</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              The AI sets the heading, text, colours, layout and order of collections. Products and prices always come from your live
              collections. Nothing goes live until you publish.
            </p>
            <ul className="mt-4 space-y-2">
              {SUGGESTIONS.map((suggestion) => (
                <li key={suggestion}>
                  <button
                    type="button"
                    onClick={() => void send(suggestion)}
                    disabled={working}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
                  >
                    {suggestion}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol className="space-y-3">
            {messages.map((message, index) => (
              <li key={index} className={cn("flex", message.role === "owner" ? "justify-end" : "justify-start")}>
                <p
                  className={cn(
                    "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed whitespace-pre-line",
                    message.role === "owner" && "rounded-br-md bg-primary text-primary-foreground",
                    message.role === "assistant" && !message.failed && "rounded-bl-md bg-muted text-foreground",
                    message.role === "assistant" && message.failed && "rounded-bl-md bg-destructive/10 text-destructive",
                    message.role === "owner" && message.failed && "opacity-60",
                  )}
                >
                  <span className="sr-only">{message.role === "owner" ? "You: " : "AI: "}</span>
                  {message.text}
                </p>
              </li>
            ))}
            {working && (
              <li className="flex justify-start">
                <p className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-muted px-3.5 py-3" aria-label="The AI is working">
                  {[0, 150, 300].map((delay) => (
                    <span
                      key={delay}
                      className="size-1.5 animate-pulse rounded-full bg-muted-foreground motion-reduce:animate-none"
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  ))}
                </p>
              </li>
            )}
          </ol>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="border-t p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
        }}
      >
        <div className="flex items-end gap-2 rounded-xl border bg-background p-1.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void send(input);
              }
            }}
            rows={2}
            maxLength={1500}
            placeholder={messages.length ? "Ask for a change…" : "e.g. Calm and premium, taps first, add our email hello@oakandco.com"}
            aria-label="Message to the AI"
            className="max-h-40 min-h-[2.75rem] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-muted-foreground"
          />
          <Button type="submit" size="icon-sm" disabled={working || input.trim().length < 2} aria-label="Send">
            <ArrowUp />
          </Button>
        </div>
        <p className="mt-2 px-1 text-xs text-muted-foreground">
          {remaining !== null ? `${remaining} AI requests left this month. ` : ""}Enter to send, Shift+Enter for a new line.
        </p>
      </form>
    </div>
  );
}
