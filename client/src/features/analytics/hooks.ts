import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { analyticsApi } from "@/api/analyticsApi";

export const useAnalytics = (days: number) => useQuery({ queryKey: ["analytics", days], queryFn: () => analyticsApi.get(days), placeholderData: keepPreviousData, staleTime: 60_000 });
