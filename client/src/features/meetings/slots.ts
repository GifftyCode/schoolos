import { formatDate } from "@/lib/format";

export const dayLabel = (iso: string) => formatDate(iso, { weekday: "long", day: "numeric", month: "long" });
