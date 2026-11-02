import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { libraryApi } from "@/api/libraryApi";

export const useBooks = (p: { q: string; category: string; available: boolean; page: number }) =>
  useQuery({ queryKey: ["library", "books", p], queryFn: () => libraryApi.books({ q: p.q || undefined, category: p.category || undefined, available: p.available, page: p.page, limit: 12 }), placeholderData: keepPreviousData });
export const useBook = (id: string | null) => useQuery({ queryKey: ["library", "book", id], queryFn: () => libraryApi.book(id!), enabled: Boolean(id) });
export const useMyLibrary = () => useQuery({ queryKey: ["library", "me"], queryFn: () => libraryApi.me() });
export const useChildren = (enabled: boolean) => useQuery({ queryKey: ["library", "children"], queryFn: () => libraryApi.children(), enabled });
export const useLoans = (status: string, q: string) => useQuery({ queryKey: ["library", "loans", status, q], queryFn: () => libraryApi.loans({ status, q: q || undefined }), placeholderData: keepPreviousData });
export const useFines = (status: string) => useQuery({ queryKey: ["library", "fines", status], queryFn: () => libraryApi.fines({ status }), placeholderData: keepPreviousData });
export const useStats = () => useQuery({ queryKey: ["library", "stats"], queryFn: () => libraryApi.stats() });
export const useLibrarySettings = () => useQuery({ queryKey: ["library", "settings"], queryFn: () => libraryApi.settings() });

/** Anything that changes the library refreshes every library view, and the bell (returns can notify people). */
export function useLibraryMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["library"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
