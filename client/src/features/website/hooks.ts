import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { websiteApi } from "@/api/websiteApi";

export const useSiteContent = () => useQuery({ queryKey: ["website", "content"], queryFn: () => websiteApi.content() });
export const useImages = () => useQuery({ queryKey: ["website", "images"], queryFn: () => websiteApi.images() });
export const useNews = (status: string, page: number) => useQuery({ queryKey: ["website", "news", status, page], queryFn: () => websiteApi.news(status, page), placeholderData: keepPreviousData });
export const useEnquiries = (status: string, page: number) => useQuery({ queryKey: ["website", "enquiries", status, page], queryFn: () => websiteApi.enquiries(status, page), placeholderData: keepPreviousData, refetchInterval: 120_000 });

export function useWebsiteMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => { void qc.invalidateQueries({ queryKey: ["website"] }); void qc.invalidateQueries({ queryKey: ["notifications"] }); } });
}
