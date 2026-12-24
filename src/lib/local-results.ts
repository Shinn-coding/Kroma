import type { FilterId } from "@/lib/filters";

const DB_NAME = "kroma-local";
const DB_VERSION = 1;
const RESULTS_STORE = "results";
const DUO_SHOTS_STORE = "duo-shots";
const MAX_RESULTS = 3;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface LocalShareInfo {
  slug: string;
  url: string;
  deleteToken?: string;
  expiresAt: string;
}

export interface LocalResult {
  id: string;
  kind: "single" | "duo";
  templateSlug: string;
  templateName: string;
  image: Blob;
  width: number;
  height: number;
  filter: FilterId;
  createdAt: number;
  expiresAt: number;
  share?: LocalShareInfo;
}

export interface SaveLocalResultInput {
  id?: string;
  kind: "single" | "duo";
  templateSlug: string;
  templateName: string;
  image: Blob;
  width: number;
  height: number;
  filter: FilterId;
}

interface DuoShotsRecord {
  code: string;
  blobs: Blob[];
  createdAt: number;
  expiresAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("Penyimpanan lokal tidak tersedia."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(RESULTS_STORE)) {
        const store = db.createObjectStore(RESULTS_STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
      }
      if (!db.objectStoreNames.contains(DUO_SHOTS_STORE)) {
        db.createObjectStore(DUO_SHOTS_STORE, { keyPath: "code" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Gagal membuka penyimpanan lokal."));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Operasi penyimpanan lokal gagal."));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Operasi penyimpanan lokal gagal."));
    tx.onabort = () => reject(tx.error ?? new Error("Operasi penyimpanan lokal dibatalkan."));
  });
}

function newId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function pruneResults(db: IDBDatabase) {
  const tx = db.transaction(RESULTS_STORE, "readwrite");
  const store = tx.objectStore(RESULTS_STORE);
  const records = (await requestToPromise(store.getAll())) as LocalResult[];
  const now = Date.now();
  const sorted = records.slice().sort((a, b) => b.createdAt - a.createdAt);
  const expired = new Set(
    sorted.filter((record, index) => record.expiresAt <= now || index >= MAX_RESULTS).map((record) => record.id),
  );
  expired.forEach((id) => store.delete(id));
  await transactionDone(tx);
}

export async function saveLocalResult(input: SaveLocalResultInput): Promise<LocalResult> {
  const db = await openDb();
  try {
    let existing: LocalResult | undefined;
    if (input.id) {
      const read = db.transaction(RESULTS_STORE, "readonly");
      existing = (await requestToPromise(read.objectStore(RESULTS_STORE).get(input.id))) as LocalResult | undefined;
    }
    const now = Date.now();
    const record: LocalResult = {
      id: existing?.id ?? input.id ?? newId(),
      kind: input.kind,
      templateSlug: input.templateSlug,
      templateName: input.templateName,
      image: input.image,
      width: input.width,
      height: input.height,
      filter: input.filter,
      createdAt: existing?.createdAt ?? now,
      expiresAt: now + MAX_AGE_MS,
      ...(existing?.share ? { share: existing.share } : {}),
    };
    const tx = db.transaction(RESULTS_STORE, "readwrite");
    tx.objectStore(RESULTS_STORE).put(record);
    await transactionDone(tx);
    await pruneResults(db);
    return record;
  } finally {
    db.close();
  }
}

export async function listLocalResults(): Promise<LocalResult[]> {
  try {
    const db = await openDb();
    try {
      await pruneResults(db);
      const tx = db.transaction(RESULTS_STORE, "readonly");
      const records = (await requestToPromise(tx.objectStore(RESULTS_STORE).getAll())) as LocalResult[];
      return records.sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_RESULTS);
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

export async function getLocalResult(id: string): Promise<LocalResult | null> {
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(RESULTS_STORE, "readonly");
      return ((await requestToPromise(tx.objectStore(RESULTS_STORE).get(id))) as LocalResult | undefined) ?? null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function updateLocalResultShare(id: string, share: LocalShareInfo): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(RESULTS_STORE, "readwrite");
    const store = tx.objectStore(RESULTS_STORE);
    const existing = (await requestToPromise(store.get(id))) as LocalResult | undefined;
    if (existing) store.put({ ...existing, share });
    await transactionDone(tx);
  } finally {
    db.close();
  }
}

export async function clearLocalResultShare(id: string): Promise<void> {
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(RESULTS_STORE, "readwrite");
      const store = tx.objectStore(RESULTS_STORE);
      const existing = (await requestToPromise(store.get(id))) as LocalResult | undefined;
      if (existing) {
        const updated: LocalResult = { ...existing };
        delete updated.share;
        store.put(updated);
      }
      await transactionDone(tx);
    } finally {
      db.close();
    }
  } catch {
    // Abaikan kegagalan update lokal.
  }
}

export async function deleteLocalResult(id: string): Promise<void> {
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(RESULTS_STORE, "readwrite");
      tx.objectStore(RESULTS_STORE).delete(id);
      await transactionDone(tx);
    } finally {
      db.close();
    }
  } catch {
    // Abaikan kegagalan hapus lokal.
  }
}

async function pruneDuoShots(db: IDBDatabase) {
  const tx = db.transaction(DUO_SHOTS_STORE, "readwrite");
  const store = tx.objectStore(DUO_SHOTS_STORE);
  const records = (await requestToPromise(store.getAll())) as DuoShotsRecord[];
  const now = Date.now();
  records.filter((record) => record.expiresAt <= now).forEach((record) => store.delete(record.code));
  await transactionDone(tx);
}

/** Simpan jepretan A untuk room duo di perangkat A (tidak pernah dikirim ke server). */
export async function saveHostShots(code: string, blobs: Blob[]): Promise<void> {
  const db = await openDb();
  try {
    await pruneDuoShots(db);
    const now = Date.now();
    const record: DuoShotsRecord = {
      code: code.toUpperCase(),
      blobs,
      createdAt: now,
      expiresAt: now + 48 * 60 * 60 * 1000,
    };
    const tx = db.transaction(DUO_SHOTS_STORE, "readwrite");
    tx.objectStore(DUO_SHOTS_STORE).put(record);
    await transactionDone(tx);
  } finally {
    db.close();
  }
}

export async function getHostShots(code: string): Promise<Blob[] | null> {
  try {
    const db = await openDb();
    try {
      await pruneDuoShots(db);
      const tx = db.transaction(DUO_SHOTS_STORE, "readonly");
      const record = (await requestToPromise(
        tx.objectStore(DUO_SHOTS_STORE).get(code.toUpperCase()),
      )) as DuoShotsRecord | undefined;
      if (!record || record.expiresAt <= Date.now()) return null;
      return record.blobs;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function deleteHostShots(code: string): Promise<void> {
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(DUO_SHOTS_STORE, "readwrite");
      tx.objectStore(DUO_SHOTS_STORE).delete(code.toUpperCase());
      await transactionDone(tx);
    } finally {
      db.close();
    }
  } catch {
    // Abaikan.
  }
}
