import { useSyncExternalStore } from "react";
import { getSnapshot, subscribe, type SyncSnapshot } from "./sync";

export const useSyncSnapshot = (): SyncSnapshot => useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
