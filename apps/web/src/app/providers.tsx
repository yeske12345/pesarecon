import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BusinessContextProvider } from "@/hooks/use-business-context";
import { AuthProvider, useAuth } from "@/features/auth/auth-context";
import { ThemeProvider } from "@/contexts/theme-context";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AuthenticatedBusinessContext({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  return <BusinessContextProvider enabled={!isLoading && Boolean(user)}>{children}</BusinessContextProvider>;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <TooltipProvider delayDuration={200}>
            <AuthenticatedBusinessContext>{children}</AuthenticatedBusinessContext>
          </TooltipProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
