// A tiny wrapper around the browser's built-in database (IndexedDB), for the few things the app keeps on a teacher's
// device so registers can be taken with no signal: today's class lists and the registers waiting to be sent. Nothing
// else is stored here, and it's all wiped when the person signs out (see clearOfflineData).

const NAME = "ivory-hall-offline";
const VERSION = 1;
export type StoreName = "kv" | "queue";

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("This browser can't keep data for offline use."));
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv", { keyPath: "key" });
      if (!db.objectStoreNames.contains("queue")) db.createObjectStore("queue", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error ?? new Error("Couldn't open the offline store.")); };
  });
  return opening;
}

async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error ?? new Error("Couldn't use the offline store."));
    tx.onabort = () => reject(tx.error ?? new Error("The offline store was interrupted."));
  });
}

export const dbGet = <T>(store: StoreName, key: string) => run<T | undefined>(store, "readonly", (s) => s.get(key) as IDBRequest<T | undefined>);
export const dbAll = <T>(store: StoreName) => run<T[]>(store, "readonly", (s) => s.getAll() as IDBRequest<T[]>);
export const dbPut = (store: StoreName, value: unknown) => run(store, "readwrite", (s) => s.put(value));
export const dbDelete = (store: StoreName, key: string) => run(store, "readwrite", (s) => s.delete(key));
export const dbClear = (store: StoreName) => run(store, "readwrite", (s) => s.clear());

/** Test helper: forget the open connection and delete the database. */
export async function resetOfflineDb(): Promise<void> {
  if (opening) { try { (await opening).close(); } catch { /* already closed */ } }
  opening = null;
  if (typeof indexedDB !== "undefined") await new Promise<void>((r) => { const d = indexedDB.deleteDatabase(NAME); d.onsuccess = d.onerror = d.onblocked = () => r(); });
}
