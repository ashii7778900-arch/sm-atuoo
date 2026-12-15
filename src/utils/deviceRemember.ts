const DB_NAME = "sm_automations_device_vault";
const STORE_NAME = "device_session";
const RECORD_KEY = "active";
const CACHE_NAME = "sm_automations_device_vault_v1";
const CACHE_URL = "/__sm_device_vault_record__.json";
const OPFS_FILE = "sm_device_vault_v1.json";
const SAVED_ACCOUNT_HINT_KEY = "sm_saved_account_hint";

export interface StoredDeviceRecord {
  deviceToken: string;
  identifier?: string;
  displayName?: string;
  savedAt: string;
}

export interface SavedAccountHint {
  identifier: string;
  displayName?: string;
  savedAt: string;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

async function writeToIdb(record: StoredDeviceRecord): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(record, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB write failed"));
    });
    db.close();
  } catch {
    // ignore private-browsing quota/IDB restrictions
  }
}

async function readFromIdb(): Promise<StoredDeviceRecord | null> {
  try {
    const db = await openVaultDb();
    const record = await new Promise<StoredDeviceRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(RECORD_KEY);
      req.onsuccess = () => resolve(req.result as StoredDeviceRecord | undefined);
      req.onerror = () => reject(req.error || new Error("IndexedDB read failed"));
    });
    db.close();
    return record?.deviceToken ? record : null;
  } catch {
    return null;
  }
}

async function deleteFromIdb(): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.delete(RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB delete failed"));
    });
    db.close();
  } catch {
    // ignore
  }
}

async function writeToCacheStorage(record: StoredDeviceRecord): Promise<void> {
  try {
    if (typeof window === "undefined" || !("caches" in window)) return;
    const cache = await window.caches.open(CACHE_NAME);
    const res = new Response(JSON.stringify(record), {
      headers: { "Content-Type": "application/json" },
    });
    await cache.put(CACHE_URL, res);
  } catch {
    // ignore
  }
}

async function readFromCacheStorage(): Promise<StoredDeviceRecord | null> {
  try {
    if (typeof window === "undefined" || !("caches" in window)) return null;
    const cache = await window.caches.open(CACHE_NAME);
    const match = await cache.match(CACHE_URL);
    if (!match) return null;
    const parsed = (await match.json()) as StoredDeviceRecord;
    return parsed?.deviceToken ? parsed : null;
  } catch {
    return null;
  }
}

async function deleteFromCacheStorage(): Promise<void> {
  try {
    if (typeof window === "undefined" || !("caches" in window)) return;
    const cache = await window.caches.open(CACHE_NAME);
    await cache.delete(CACHE_URL);
  } catch {
    // ignore
  }
}

async function writeToOpfs(record: StoredDeviceRecord): Promise<void> {
  try {
    const storageAny = navigator.storage as unknown as {
      getDirectory?: () => Promise<FileSystemDirectoryHandle>;
    };
    if (!storageAny?.getDirectory) return;
    const root = await storageAny.getDirectory();
    const handle = await root.getFileHandle(OPFS_FILE, { create: true });
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(record));
    await writable.close();
  } catch {
    // ignore
  }
}

async function readFromOpfs(): Promise<StoredDeviceRecord | null> {
  try {
    const storageAny = navigator.storage as unknown as {
      getDirectory?: () => Promise<FileSystemDirectoryHandle>;
    };
    if (!storageAny?.getDirectory) return null;
    const root = await storageAny.getDirectory();
    const handle = await root.getFileHandle(OPFS_FILE, { create: false });
    const file = await handle.getFile();
    const text = await file.text();
    const parsed = JSON.parse(text) as StoredDeviceRecord;
    return parsed?.deviceToken ? parsed : null;
  } catch {
    return null;
  }
}

async function deleteFromOpfs(): Promise<void> {
  try {
    const storageAny = navigator.storage as unknown as {
      getDirectory?: () => Promise<FileSystemDirectoryHandle>;
    };
    if (!storageAny?.getDirectory) return;
    const root = await storageAny.getDirectory();
    await root.removeEntry(OPFS_FILE);
  } catch {
    // ignore
  }
}

export function saveAccountHint(identifier: string, displayName?: string): void {
  const clean = String(identifier || "").trim();
  if (!clean) return;
  try {
    const payload: SavedAccountHint = {
      identifier: clean,
      ...(displayName ? { displayName: displayName.trim() } : {}),
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(SAVED_ACCOUNT_HINT_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function getSavedAccountHint(): SavedAccountHint | null {
  try {
    const raw = window.localStorage.getItem(SAVED_ACCOUNT_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedAccountHint;
    if (parsed && typeof parsed.identifier === "string" && parsed.identifier.trim()) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearSavedAccountHint(): void {
  try {
    window.localStorage.removeItem(SAVED_ACCOUNT_HINT_KEY);
  } catch {
    // ignore
  }
}

const USER_VAULT_KEY = "sm_user_vault_backup_v1";

export interface UserVaultBackup {
  id: string;
  email: string;
  phone?: string;
  username?: string;
  name: string;
  role: "admin" | "member";
  status: "active" | "pending" | "suspended";
  avatarColor?: string;
  about?: string;
  createdAt: string;
  passwordHash?: string;
  salt?: string;
}

export function saveUserVaultBackup(vault: UserVaultBackup | null | undefined): void {
  if (!vault || (!vault.email && !vault.phone)) return;
  try {
    window.localStorage.setItem(USER_VAULT_KEY, JSON.stringify(vault));
  } catch {
    // ignore storage errors
  }
  try {
    if ("caches" in window) {
      void window.caches.open(CACHE_NAME).then((cache) =>
        cache.put(
          "/__sm_user_vault_backup__.json",
          new Response(JSON.stringify(vault), {
            headers: { "Content-Type": "application/json" },
          })
        )
      );
    }
  } catch {
    // ignore
  }
}

export async function getUserVaultBackup(): Promise<UserVaultBackup | null> {
  try {
    const raw = window.localStorage.getItem(USER_VAULT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as UserVaultBackup;
      if (parsed && (parsed.email || parsed.phone)) return parsed;
    }
  } catch {
    // ignore
  }
  try {
    if ("caches" in window) {
      const cache = await window.caches.open(CACHE_NAME);
      const match = await cache.match("/__sm_user_vault_backup__.json");
      if (match) {
        const parsed = (await match.json()) as UserVaultBackup;
        if (parsed && (parsed.email || parsed.phone)) return parsed;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export async function clearUserVaultBackup(): Promise<void> {
  try {
    window.localStorage.removeItem(USER_VAULT_KEY);
  } catch {
    // ignore
  }
  try {
    if ("caches" in window) {
      const cache = await window.caches.open(CACHE_NAME);
      await cache.delete("/__sm_user_vault_backup__.json");
    }
  } catch {
    // ignore
  }
}

export async function saveRememberedDeviceToken(
  deviceToken: string,
  meta?: { identifier?: string; displayName?: string }
): Promise<void> {
  if (!deviceToken) return;
  try {
    await navigator.storage?.persist?.().catch(() => false);
  } catch {
    // ignore
  }
  if (meta?.identifier) {
    saveAccountHint(meta.identifier, meta.displayName);
  }
  const record: StoredDeviceRecord = {
    deviceToken,
    ...(meta?.identifier ? { identifier: meta.identifier.trim() } : {}),
    ...(meta?.displayName ? { displayName: meta.displayName.trim() } : {}),
    savedAt: new Date().toISOString(),
  };
  await Promise.all([
    writeToIdb(record),
    writeToCacheStorage(record),
    writeToOpfs(record),
  ]);
}

export async function getRememberedDeviceToken(): Promise<string | null> {
  const idb = await readFromIdb();
  if (idb?.deviceToken) return idb.deviceToken;

  const cached = await readFromCacheStorage();
  if (cached?.deviceToken) {
    await writeToIdb(cached);
    return cached.deviceToken;
  }

  const opfs = await readFromOpfs();
  if (opfs?.deviceToken) {
    await Promise.all([writeToIdb(opfs), writeToCacheStorage(opfs)]);
    return opfs.deviceToken;
  }

  return null;
}

export async function clearRememberedDeviceToken(): Promise<void> {
  await Promise.all([deleteFromIdb(), deleteFromCacheStorage(), deleteFromOpfs()]);
}
