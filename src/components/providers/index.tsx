"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Toaster } from "sonner";

import { AuthProvider } from "./auth-provider";

export function Providers({ children }: { children: React.ReactNode }) {
  // One client per browser session (created lazily so it is never shared between requests).
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 },
        },
      }),
  );

  // Public pages (shared links, embeds on other websites, client delivery pages) are for anonymous visitors: no account check.
  const isPublic = /^\/(p|embed|kit)\//.test(usePathname() ?? "");

  return (
    <QueryClientProvider client={queryClient}>
      {isPublic ? children : <AuthProvider>{children}</AuthProvider>}
      <Toaster position="bottom-right" closeButton richColors />
    </QueryClientProvider>
  );
}
