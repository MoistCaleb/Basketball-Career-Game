/**
 * Career save slots. Saves are ~1 MB each, too big for several in localStorage,
 * so the data lives in IndexedDB; a small index of slots stays in localStorage
 * so the menu can list careers instantly.
 */
export interface SlotMeta { id: string; name: string; sub: string; ovr: number; at: number }
const INDEX = 'bcg-slots', ACTIVE = 'bcg-active', LEGACY = 'bcg-career-v2';
export const MAX_SLOTS = 5;

const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise(res => {
    try {
      const r = indexedDB.open('bcg', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('careers');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
  return dbp;
}
async function put(id: string, data: string) {
  const d = await db();
  if (!d) { ls.set('bcg-slot-' + id, data); return; }
  await new Promise<void>(res => { const tx = d.transaction('careers', 'readwrite'); tx.objectStore('careers').put(data, id); tx.oncomplete = () => res(); tx.onerror = () => res(); });
}
async function get(id: string): Promise<string | null> {
  const d = await db();
  if (!d) return ls.get('bcg-slot-' + id);
  return new Promise(res => { const r = d.transaction('careers').objectStore('careers').get(id); r.onsuccess = () => res((r.result as string) ?? null); r.onerror = () => res(null); });
}
async function del(id: string) {
  const d = await db();
  ls.del('bcg-slot-' + id);
  if (d) await new Promise<void>(res => { const tx = d.transaction('careers', 'readwrite'); tx.objectStore('careers').delete(id); tx.oncomplete = () => res(); tx.onerror = () => res(); });
}

export const listSlots = (): SlotMeta[] => { try { return JSON.parse(ls.get(INDEX) ?? '[]'); } catch { return []; } };
const writeIndex = (s: SlotMeta[]) => ls.set(INDEX, JSON.stringify(s));
export const activeSlot = () => ls.get(ACTIVE);
export const setActive = (id: string | null) => (id ? ls.set(ACTIVE, id) : ls.del(ACTIVE));
export const newSlotId = () => `s${Date.now().toString(36)}`;

/** Writes are queued so a slow write never lands after a newer one. */
let chain: Promise<void> = Promise.resolve();
export function writeSlot(meta: SlotMeta, data: string) {
  const all = listSlots().filter(s => s.id !== meta.id);
  writeIndex([meta, ...all]);
  setActive(meta.id);
  chain = chain.then(() => put(meta.id, data));
  return chain;
}
export const readSlot = (id: string) => chain.then(() => get(id));
export async function deleteSlot(id: string) {
  writeIndex(listSlots().filter(s => s.id !== id));
  if (activeSlot() === id) setActive(null);
  await del(id);
}

/** One-time move of the old single save into a slot. */
export async function migrateLegacy(name: (data: string) => SlotMeta | null) {
  const old = ls.get(LEGACY);
  if (!old) return;
  const meta = name(old);
  if (meta) await writeSlot(meta, old);
  ls.del(LEGACY);
}
