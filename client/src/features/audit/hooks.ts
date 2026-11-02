import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { auditApi } from "@/api/auditApi";
import type { AuditFilters } from "@/types/audit";

export const useAudit = (f: AuditFilters, page: number) =>
  useQuery({ queryKey: ["audit", f, page], queryFn: () => auditApi.list(f, page), placeholderData: keepPreviousData });
