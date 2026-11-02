import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { inventoryApi } from "@/api/inventoryApi";

export const useOverview = () => useQuery({ queryKey: ["inventory", "overview"], queryFn: () => inventoryApi.overview() });
export const useItems = (p: { q: string; category: string; low: boolean; page: number }) => useQuery({ queryKey: ["inventory", "items", p], queryFn: () => inventoryApi.items({ q: p.q || undefined, category: p.category || undefined, low: p.low, page: p.page }), placeholderData: keepPreviousData });
export const useItem = (id: string | null) => useQuery({ queryKey: ["inventory", "item", id], queryFn: () => inventoryApi.item(id!), enabled: Boolean(id) });
export const useAssets = (p: { q: string; status: string; page: number }) => useQuery({ queryKey: ["inventory", "assets", p], queryFn: () => inventoryApi.assets({ q: p.q || undefined, status: p.status || undefined, page: p.page }), placeholderData: keepPreviousData });
export const useAsset = (id: string | null) => useQuery({ queryKey: ["inventory", "asset", id], queryFn: () => inventoryApi.asset(id!), enabled: Boolean(id) });
export const useSuppliers = () => useQuery({ queryKey: ["inventory", "suppliers"], queryFn: () => inventoryApi.suppliers() });
export const useCatalogue = (q: string) => useQuery({ queryKey: ["inventory", "catalogue", q], queryFn: () => inventoryApi.catalogue(q), placeholderData: keepPreviousData });
export const useRequisitions = (scope: "mine" | "all", status?: string) => useQuery({ queryKey: ["inventory", "requisitions", scope, status ?? "any"], queryFn: () => inventoryApi.requisitions({ scope, status }), placeholderData: keepPreviousData });

/** Anything that changes the stores refreshes every inventory view, and the bell (requests notify people). */
export function useInventoryMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["inventory"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
