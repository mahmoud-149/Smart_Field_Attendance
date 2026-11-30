import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useToast } from '@/components/ui/Feedback';
import { ApiError } from '@/types/models';

/**
 * Mutation helper: shows a success toast, surfaces API errors as an error toast, and invalidates the given
 * query roots so every dependent screen (tables, dashboard cards, charts) refreshes after a change.
 */
export function useAction<TArgs extends unknown[], TRes>(fn: (...a: TArgs) => Promise<TRes>, opts: { success: string | ((r: TRes) => string); invalidate?: string[]; onSuccess?: (r: TRes) => void; silentError?: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const m = useMutation<TRes, ApiError, TArgs>({
    mutationFn: (args) => fn(...args),
    onSuccess: async (res) => {
      await Promise.all((opts.invalidate ?? ['overview']).map((k) => qc.invalidateQueries({ queryKey: [k] as QueryKey })));
      await qc.invalidateQueries({ queryKey: ['overview'] });
      toast.success(typeof opts.success === 'function' ? opts.success(res) : opts.success);
      opts.onSuccess?.(res);
    },
    onError: (e) => { if (!opts.silentError) toast.error(e.message); },
  });
  return {
    mutate: (...a: TArgs) => m.mutate(a),
    mutateAsync: (...a: TArgs) => m.mutateAsync(a),
    isPending: m.isPending,
    error: m.error,
    reset: m.reset,
  };
}

export function fieldErrors(e: unknown): Record<string, string> {
  if (e instanceof ApiError && e.details && typeof e.details === 'object') return e.details as Record<string, string>;
  return {};
}
