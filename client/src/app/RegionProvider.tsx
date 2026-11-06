import { Fragment, useEffect, useState, type ReactNode } from "react";
import { api } from "@/api/axios";
import type { ApiResponse } from "@/types/api";
import { getRegion, setRegion, type Region } from "@/lib/region";

/**
 * Loads how the school writes dates, money and numbers, once, when the app opens. The last known profile is used
 * straight away (so nothing waits on the network, and it works offline); if the school's profile turns out to be
 * different, the screen refreshes once to show it.
 */
export function RegionProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    api.get<ApiResponse<Region>>("/settings/region").then((r) => {
      const next = r.data.data;
      const now = getRegion();
      if (!live || (next.locale === now.locale && next.timezone === now.timezone && next.currency === now.currency)) return;
      setRegion(next);
      setVersion((v) => v + 1);
    }).catch(() => { /* keep the last known profile */ });
    return () => { live = false; };
  }, []);
  return <Fragment key={version}>{children}</Fragment>;
}
