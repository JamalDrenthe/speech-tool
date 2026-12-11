import type { DialogueTurn } from '../types';

export type ProjectMode = 'single' | 'dialogue' | 'transcribe' | 'batch';
export type ProjectDraft =
  | { mode: 'single'; text: string; voiceId: string; emotion: string; tempo: string }
  | { mode: 'dialogue'; turns: DialogueTurn[]; firstVoiceId: string; secondVoiceId: string };
export type Project = {
  id: string;
  uid: string;
  at: number;
  mode: ProjectMode;
  title: string;
  status: 'draft' | 'done' | 'failed';
  draft?: ProjectDraft;
  sound?: Blob;
  seconds?: number;
  text?: string;
};
type ProjectMeta = Omit<Project, 'sound' | 'text'>;
const dbName = 'speechos-projects';
const storeName = 'projects';
export const boundedArtifactBytes = 20 * 1024 * 1024;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(storeName, { keyPath: ['uid','id'] });
      store.createIndex('byAccountTime', ['uid','at']);
    };
    request.onsuccess = () => resolve(request.result);
  });
}
async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, set: (result: T) => void) => void): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      let value: T;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(value);
      run(tx.objectStore(storeName), result => { value = result; });
    });
  } finally { db.close(); }
}

export function recentProjects(uid: string): Promise<ProjectMeta[]> {
  return withStore('readonly', (store, set) => {
    const oldest = [uid, 0];
    const newest = [uid, Number.MAX_SAFE_INTEGER];
    const cursor = store.index('byAccountTime').openCursor(IDBKeyRange.bound(oldest, newest), 'prev');
    const rows: ProjectMeta[] = [];
    cursor.onsuccess = () => {
      const result = cursor.result;
      if (!result || rows.length >= 50) { set(rows); return; }
      const { sound, text, ...meta } = result.value as Project;
      rows.push(meta); result.continue();
    };
  });
}
export function readProject(uid: string, id: string): Promise<Project | undefined> {
  return withStore('readonly', (store, set) => {
    const request = store.get([uid,id]);
    request.onsuccess = () => set(request.result as Project | undefined);
  });
}
export function writeProject(project: Project): Promise<void> {
  return withStore('readwrite', (store, set) => {
    const request = store.put(project);
    request.onsuccess = () => set(undefined);
  });
}
export function deleteProject(uid: string, id: string): Promise<void> {
  return withStore('readwrite', (store, set) => {
    const request = store.delete([uid,id]);
    request.onsuccess = () => set(undefined);
  });
}
