export type StoredDesign = {
  id: string;
  title: string;
  roomType: string;
  photo: string;
  thumb: string;
  state: unknown;
  updatedAt: string;
  savedBy: string;
  editedBy: string;
};

export type StoredApartment = {
  id: string;
  title: string;
  thumb: string;
  state: unknown;
  updatedAt: string;
  savedBy: string;
  editedBy: string;
};

const DB_NAME = "room-planner";
const KEY_NAME = "room-planner-xai-key";
const DEVICE_NAME = "Энэ төхөөрөмж";

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("designs")) db.createObjectStore("designs", { keyPath: "id" });
      if (!db.objectStoreNames.contains("apartments")) db.createObjectStore("apartments", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestOf<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function all<T>(store: "designs" | "apartments") {
  const db = await openDb();
  const rows = await requestOf(db.transaction(store).objectStore(store).getAll() as IDBRequest<T[]>);
  db.close();
  return rows.sort((a, b) => String((b as { updatedAt: string }).updatedAt).localeCompare(String((a as { updatedAt: string }).updatedAt)));
}

async function put(store: "designs" | "apartments", value: StoredDesign | StoredApartment) {
  const db = await openDb();
  await requestOf(db.transaction(store, "readwrite").objectStore(store).put(value));
  db.close();
}

async function remove(store: "designs" | "apartments", id: string) {
  const db = await openDb();
  const existing = await requestOf(db.transaction(store).objectStore(store).get(id));
  if (!existing) {
    db.close();
    return false;
  }
  await requestOf(db.transaction(store, "readwrite").objectStore(store).delete(id));
  db.close();
  return true;
}

export function readBrowserKey() {
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem(KEY_NAME)?.trim() ?? "";
}

export function writeBrowserKey(value: string) {
  const key = value.trim();
  if (!key) localStorage.removeItem(KEY_NAME);
  else localStorage.setItem(KEY_NAME, key);
}

export async function listDesigns() {
  return all<StoredDesign>("designs");
}

export async function getDesign(id: string) {
  const db = await openDb();
  const row = await requestOf(db.transaction("designs").objectStore("designs").get(id) as IDBRequest<StoredDesign | undefined>);
  db.close();
  return row ?? null;
}

export async function saveDesign(input: { id?: string; title: string; photo: string; thumb: string; state: { roomType?: string } }) {
  const rows = await listDesigns();
  const existing = input.id ? rows.find((row) => row.id === input.id) : undefined;
  if (!existing && rows.length >= 40) throw new Error("Хадгалсан өрөөний тоо дээд хэмжээнд хүрсэн байна.");
  const now = new Date().toISOString();
  const row: StoredDesign = {
    id: existing?.id ?? crypto.randomUUID(),
    title: input.title,
    roomType: input.state.roomType ?? "living",
    photo: input.photo,
    thumb: input.thumb,
    state: input.state,
    updatedAt: now,
    savedBy: existing?.savedBy || DEVICE_NAME,
    editedBy: DEVICE_NAME,
  };
  await put("designs", row);
  return row.id;
}

export async function deleteDesign(id: string) {
  return remove("designs", id);
}

export async function listApartments() {
  return all<StoredApartment>("apartments");
}

export async function getApartment(id: string) {
  const db = await openDb();
  const row = await requestOf(db.transaction("apartments").objectStore("apartments").get(id) as IDBRequest<StoredApartment | undefined>);
  db.close();
  return row ?? null;
}

export async function saveApartment(input: { id?: string; title: string; thumb: string; state: unknown }) {
  const rows = await listApartments();
  const existing = input.id ? rows.find((row) => row.id === input.id) : undefined;
  if (!existing && rows.length >= 30) throw new Error("Хадгалсан байрны тоо дээд хэмжээнд хүрсэн байна.");
  const now = new Date().toISOString();
  const row: StoredApartment = {
    id: existing?.id ?? crypto.randomUUID(),
    title: input.title,
    thumb: input.thumb,
    state: input.state,
    updatedAt: now,
    savedBy: existing?.savedBy || DEVICE_NAME,
    editedBy: DEVICE_NAME,
  };
  await put("apartments", row);
  return row.id;
}

export async function deleteApartment(id: string) {
  return remove("apartments", id);
}

export async function exportPlans() {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    designs: await listDesigns(),
    apartments: await listApartments(),
  };
}

export async function importPlans(payload: unknown) {
  if (!payload || typeof payload !== "object") throw new Error("Файлын бүтэц буруу байна.");
  const data = payload as { designs?: StoredDesign[]; apartments?: StoredApartment[] };
  if (!Array.isArray(data.designs) || !Array.isArray(data.apartments)) throw new Error("Файлын бүтэц буруу байна.");
  for (const row of data.designs) {
    if (!row?.id || !row.title || !row.photo || !row.thumb || !row.state) throw new Error("Өрөөний хадгалалт дутуу байна.");
    await put("designs", row);
  }
  for (const row of data.apartments) {
    if (!row?.id || !row.title || !row.thumb || !row.state) throw new Error("Байрны хадгалалт дутуу байна.");
    await put("apartments", row);
  }
}
