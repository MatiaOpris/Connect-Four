import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HashRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AppRoutes } from './AppRouter';
import { ErrorBoundary } from './components/layout/ErrorBoundary';
import { type AppBackendGateway, GatewayProvider } from './lib/backend-types';
import { createInMemoryTestGateway } from './lib/mock-gateway';

function createDefaultQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  });
}

export function App({ gateway }: { gateway?: AppBackendGateway }) {
  const [queryClient] = React.useState(createDefaultQueryClient);
  const [resolvedGateway] = React.useState<AppBackendGateway>(
    () => gateway ?? createInMemoryTestGateway({ initialUser: null }),
  );

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <GatewayProvider gateway={resolvedGateway}>
          <HashRouter>
            <AppRoutes />
            <Toaster theme="dark" position="bottom-right" richColors />
          </HashRouter>
        </GatewayProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
