import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { useOnline } from "@/lib/useOnline";
import { ROLES } from "@/utils/roles";
import { attachUser, refreshPack, syncQueue } from "./sync";

const SEND_EVERY_MS = 60_000;
const REFRESH_PACK_EVERY_MS = 20 * 60_000;
const TAKES_REGISTERS = [ROLES.TEACHER, ROLES.FORM_TUTOR] as string[];

/**
 * Keeps teachers able to take registers with no signal: it saves today's class lists on the device while there's a
 * connection, and sends any registers taken offline as soon as the connection returns. Renders nothing.
 */
export function SyncProvider() {
  const { user } = useAuth();
  const online = useOnline();
  const qc = useQueryClient();
  const id = user && TAKES_REGISTERS.includes(user.role) ? user._id : null;

  // Follow the signed-in teacher's queue.
  useEffect(() => { void attachUser(id); return () => { void attachUser(null); }; }, [id]);

  useEffect(() => {
    if (!id || !online) return;
    let live = true;
    const send = async () => {
      const sent = await syncQueue();
      if (live && sent > 0) { void qc.invalidateQueries({ queryKey: ["attendance"] }); void qc.invalidateQueries({ queryKey: ["dashboard"] }); }
    };
    // The attendance screens load their code on demand: fetch it now, while there's a connection, so it opens offline too.
    void import("@/pages/dashboard/AttendancePage").catch(() => undefined);
    void refreshPack(id).then(send); // refresh the saved class lists first, then send what's waiting
    const sendTimer = setInterval(() => void send(), SEND_EVERY_MS);
    const packTimer = setInterval(() => void refreshPack(id), REFRESH_PACK_EVERY_MS);
    return () => { live = false; clearInterval(sendTimer); clearInterval(packTimer); };
  }, [id, online, qc]);

  return null;
}
