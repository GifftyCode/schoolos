import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { Toaster } from "@/components/ui/Toaster";
import { RegionProvider } from "./RegionProvider";
import { I18nProvider } from "@/lib/i18n";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000, // lists feel instant when revisited, still fresh enough
        gcTime: 5 * 60_000,
        retry: (count, error) => {
          // Never retry client errors (validation, auth, not found) — only network/5xx blips.
          const status = (error as { response?: { status?: number } })?.response?.status;
          return (status === undefined || status >= 500) && count < 2;
        },
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={200}>
          <I18nProvider><RegionProvider>{children}</RegionProvider></I18nProvider>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
