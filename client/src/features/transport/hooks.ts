import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { transportApi } from "@/api/transportApi";

export const useOverview = () => useQuery({ queryKey: ["transport", "overview"], queryFn: () => transportApi.overview(), refetchInterval: 60_000 });
export const useVehicles = () => useQuery({ queryKey: ["transport", "vehicles"], queryFn: () => transportApi.vehicles() });
export const useCrew = () => useQuery({ queryKey: ["transport", "crew"], queryFn: () => transportApi.crew() });
export const useRoutes = () => useQuery({ queryKey: ["transport", "routes"], queryFn: () => transportApi.routes() });
export const useRoute = (id: string | null) => useQuery({ queryKey: ["transport", "route", id], queryFn: () => transportApi.route(id!), enabled: Boolean(id) });
export const useCompliance = () => useQuery({ queryKey: ["transport", "compliance"], queryFn: () => transportApi.compliance() });
export const useTrip = (id: string | null) => useQuery({ queryKey: ["transport", "trip", id], queryFn: () => transportApi.trip(id!), enabled: Boolean(id), refetchInterval: 15_000 });
export const useFamily = () => useQuery({ queryKey: ["transport", "me"], queryFn: () => transportApi.mine(), refetchInterval: 30_000 });

/** Anything that changes transport refreshes every transport view and the bell (trips notify families). */
export function useTransportMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["transport"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
