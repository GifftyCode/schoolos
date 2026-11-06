import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { boardingApi } from "@/api/boardingApi";

export const useOverview = () => useQuery({ queryKey: ["boarding", "overview"], queryFn: () => boardingApi.overview(), refetchInterval: 60_000 });
export const useHouses = (enabled = true) => useQuery({ queryKey: ["boarding", "houses"], queryFn: () => boardingApi.houses(), enabled });
export const useHouse = (id: string | null) => useQuery({ queryKey: ["boarding", "house", id], queryFn: () => boardingApi.house(id!), enabled: Boolean(id) });
export const useExeats = (status: string, house: string) => useQuery({ queryKey: ["boarding", "exeats", status, house], queryFn: () => boardingApi.exeats({ status: status || undefined, house: house || undefined }), refetchInterval: 60_000 });
export const useRoll = (id: string | null) => useQuery({ queryKey: ["boarding", "roll", id], queryFn: () => boardingApi.roll(id!), enabled: Boolean(id), refetchInterval: 15_000 });
export const useVisitors = (house: string | null) => useQuery({ queryKey: ["boarding", "visitors", house], queryFn: () => boardingApi.visitors(house!), enabled: Boolean(house) });
export const useFamily = () => useQuery({ queryKey: ["boarding", "me"], queryFn: () => boardingApi.mine(), refetchInterval: 60_000 });

/** Anything that changes boarding refreshes every boarding view, and the bell (exeats and roll calls notify people). */
export function useBoardingMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["boarding"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
