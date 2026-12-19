import { Loader2 } from "lucide-react";

/** Full-page states for public pages: loading, and nothing live at this address. */
export function PublicLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center text-[#71717a]" role="status">
      <Loader2 className="size-6 animate-spin" aria-hidden />
      <span className="sr-only">Loading</span>
    </div>
  );
}

export function PublicNotFound({ local, title = "This product isn’t available" }: { local?: boolean; title?: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-white p-8 text-center text-[#18181b]">
      <div className="max-w-sm">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-[#52525b]">
          The link may be mistyped, or the owner has stopped sharing it.
          {local && " In local development mode, shared links only open in the browser that published them."}
        </p>
      </div>
    </main>
  );
}
