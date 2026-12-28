/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Saved values live in two places: localStorage, which is read synchronously so the
// first paint is already right, and chrome.storage.sync (free, built into Chrome), which
// carries them to the user's other devices. Outside an extension only the first is used.
//
// Every save is stamped with the time it was made, stored beside the value in both
// places, and the newer stamp always wins. That keeps a sync copy that is behind (a
// failed write, Chrome's write limit) from undoing a change, and lets a tab tell its own
// writes from someone else's. Values are only ever written because the user changed
// something, never because one was received, so tabs can't echo each other.

// chrome.storage.sync rejects any single item over 8,192 bytes (key + JSON value).
// Values that fit are stored as-is; larger ones (a long pinned-site list) are split
// into string chunks under `<key>__<n>`, with `{ __chunks: n }` left at `<key>`.
const SYNC_ITEM_BUDGET_BYTES = 7500;
// Characters per chunk. A chunk is JSON-encoded again when stored, which can double
// its length through escaping, and non-ASCII characters take up to 3 bytes each.
const CHUNK_LENGTH = 2000;
// Changes made in quick succession (typing a name) go to sync as one write, since Chrome
// allows 120 a minute.
const SYNC_DELAY_MS = 500;

interface ChunkHeader {
  __chunks: number;
}

const chunkKey = (key: string, index: number) => `${key}__${index}`;
const stampKey = (key: string) => `${key}__savedAt`;

// Stamps known to this tab, in case localStorage is unavailable
const stamps = new Map<string, number>();
const syncTimers = new Map<string, ReturnType<typeof setTimeout>>();
// How many chunks each key currently occupies in sync, so a shrinking value can
// remove the chunks it no longer needs.
const chunkCounts = new Map<string, number>();

function isChunkHeader(value: unknown): value is ChunkHeader {
  return (
    !!value &&
    typeof value === "object" &&
    Number.isInteger((value as ChunkHeader).__chunks) &&
    (value as ChunkHeader).__chunks > 0
  );
}

function isSyncAvailable(): boolean {
  return (
    typeof chrome !== "undefined" &&
    !!chrome.storage &&
    !!chrome.storage.sync &&
    typeof chrome.runtime !== "undefined" &&
    !!chrome.runtime.id
  );
}

// The locally saved value, or null when there is none.
export function readLocal(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function localStamp(key: string): number {
  const stored = readLocal(stampKey(key));
  return Math.max(
    stamps.get(key) ?? 0,
    typeof stored === "number" ? stored : 0,
  );
}

function writeLocal(key: string, value: unknown, stamp: number): void {
  stamps.set(key, stamp);
  try {
    localStorage.setItem(key, JSON.stringify(value));
    // Written last: other tabs watch the stamp and read the value when it changes
    localStorage.setItem(stampKey(key), String(stamp));
  } catch {
    // Local storage full or unavailable — nothing more we can do locally.
  }
}

// Reads everything in one call, so a value, its chunks and its stamp always belong to
// the same save. Resolves to null when the read fails.
function readAllSync(): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    try {
      chrome.storage.sync.get(null, (items) => {
        resolve(chrome.runtime.lastError ? null : (items ?? {}));
      });
    } catch {
      resolve(null);
    }
  });
}

// Picks one value out of a full read, reassembling it from chunks if it was split.
// `value` is undefined when nothing usable is stored.
function extract(
  items: Record<string, unknown>,
  key: string,
): { value: unknown; stamp: number } {
  const rawStamp = items[stampKey(key)];
  const stamp = typeof rawStamp === "number" ? rawStamp : 0;
  const stored = items[key];
  if (!isChunkHeader(stored)) {
    chunkCounts.set(key, 0);
    return { value: stored, stamp };
  }

  const count = stored.__chunks;
  chunkCounts.set(key, count);
  let json = "";
  for (let i = 0; i < count; i++) json += items[chunkKey(key, i)] ?? "";
  try {
    return { value: JSON.parse(json), stamp };
  } catch {
    return { value: undefined, stamp };
  }
}

function pushToSync(key: string, value: unknown, stamp: number): void {
  // Another tab has saved something newer since, and will push it itself
  if (localStamp(key) > stamp) return;

  const json = JSON.stringify(value);
  const items: Record<string, unknown> = { [stampKey(key)]: stamp };
  let count = 0;
  if (
    new TextEncoder().encode(json).length + key.length <=
    SYNC_ITEM_BUDGET_BYTES
  ) {
    items[key] = value;
  } else {
    count = Math.ceil(json.length / CHUNK_LENGTH);
    for (let i = 0; i < count; i++) {
      items[chunkKey(key, i)] = json.slice(
        i * CHUNK_LENGTH,
        (i + 1) * CHUNK_LENGTH,
      );
    }
    items[key] = { __chunks: count } satisfies ChunkHeader;
  }

  const staleChunks: string[] = [];
  for (let i = count; i < (chunkCounts.get(key) ?? 0); i++) {
    staleChunks.push(chunkKey(key, i));
  }

  try {
    chrome.storage.sync.set(items, () => {
      if (chrome.runtime.lastError) {
        // The local copy is newer than sync's, so the next tab to open sends it again
        console.warn(
          `Sync write failed for "${key}":`,
          chrome.runtime.lastError.message,
        );
        return;
      }
      chunkCounts.set(key, count);
      if (staleChunks.length > 0) chrome.storage.sync.remove(staleChunks);
    });
  } catch {
    // Same as above: retried by the next tab
  }
}

// Saves a value the user has just changed: locally right away, to sync shortly after.
export function saveValue(key: string, value: unknown): void {
  // Always later than the save it replaces, even if a clock is off
  const stamp = Math.max(Date.now(), localStamp(key) + 1);
  writeLocal(key, value, stamp);
  if (!isSyncAvailable()) return;

  clearTimeout(syncTimers.get(key));
  syncTimers.set(
    key,
    setTimeout(() => pushToSync(key, value, stamp), SYNC_DELAY_MS),
  );
}

// Keeps a value current: calls `onNewer` with any newer copy found in sync now, or saved
// later by another tab or device. Returns an unsubscribe function.
export function followValue(
  key: string,
  onNewer: (value: unknown) => void,
): () => void {
  let active = true;

  // Other tabs in this browser
  const handleStorage = (e: StorageEvent) => {
    if (e.key !== stampKey(key) || !e.newValue) return;
    const value = readLocal(key);
    if (value !== null) onNewer(value);
  };
  window.addEventListener("storage", handleStorage);

  if (!isSyncAvailable()) {
    return () => window.removeEventListener("storage", handleStorage);
  }

  const receive = (value: unknown, stamp: number) => {
    writeLocal(key, value, stamp);
    onNewer(value);
  };

  readAllSync().then((items) => {
    if (!active || !items) return;
    const remote = extract(items, key);
    const local = localStamp(key);
    if (remote.value !== undefined && (remote.stamp > local || local === 0)) {
      // An unstamped local copy was saved before stamps existed (2.1.0 or older)
      receive(remote.value, Math.max(remote.stamp, 1));
      return;
    }
    // Local is ahead, because an earlier write failed or its tab closed first. With
    // nothing saved locally either, this is a fresh install and there's nothing to send.
    if (remote.value === undefined || remote.stamp < local) {
      const value = readLocal(key);
      if (value !== null) pushToSync(key, value, Math.max(local, 1));
    }
  });

  const handleSyncChange = (changes: Record<string, unknown>, area: string) => {
    if (area !== "sync" || !(stampKey(key) in changes)) return;
    readAllSync().then((items) => {
      if (!active || !items) return;
      const remote = extract(items, key);
      if (remote.value !== undefined && remote.stamp > localStamp(key))
        receive(remote.value, remote.stamp);
    });
  };
  chrome.storage.onChanged.addListener(handleSyncChange);

  return () => {
    active = false;
    window.removeEventListener("storage", handleStorage);
    chrome.storage.onChanged.removeListener(handleSyncChange);
  };
}
