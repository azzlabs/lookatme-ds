import { QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiClientError } from './api.js';

export const ME_QUERY_KEY = ['auth', 'me'] as const;

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (err, query) => {
      // Sessione scaduta durante l'uso: si ricarica l'utente, le guardie portano al login.
      if (
        err instanceof ApiClientError &&
        err.status === 401 &&
        query.queryKey[0] !== ME_QUERY_KEY[0]
      ) {
        void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
      }
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, err) =>
        !(err instanceof ApiClientError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});
