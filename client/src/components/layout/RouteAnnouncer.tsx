import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { titleForPath } from "@/app/routes";
import { brand } from "@/lib/brand";

/**
 * Single-page apps don't tell screen readers that the "page" changed.
 * On every navigation we update document.title, announce the new page via an
 * aria-live region, and move focus to <main> so keyboard users start at the top.
 */
export function RouteAnnouncer({ mainId }: { mainId: string }) {
  const { pathname } = useLocation();
  const [message, setMessage] = useState("");
  const first = useRef(true);

  useEffect(() => {
    const title = titleForPath(pathname);
    document.title = `${title} · ${brand.name}`;
    if (first.current) {
      first.current = false;
      return;
    }
    setMessage(`${title} page`);
    document.getElementById(mainId)?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [pathname, mainId]);

  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {message}
    </div>
  );
}
