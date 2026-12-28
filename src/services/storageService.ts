import {
  ExtractionResult,
  ExtractionReportStats,
  QuizSettings,
  GoogleFormExportResult,
} from '../shared/schema';

export interface SessionDocumentAsset {
  fileName: string;
  mimeType: string;
  fileSize: number;
  format: 'pdf' | 'docx' | 'image';
  totalPages: number;
  dataUrl?: string;
  docxPreviewHtml?: string | null;
}

export interface SavedProject {
  id: string;
  createdAt: string;
  updatedAt: string;
  fileName: string;
  fileFormat: 'pdf' | 'docx' | 'image';
  fileSize: number;
  extraction: ExtractionResult;
  report: ExtractionReportStats;
  quizSettings: QuizSettings;
  documentAsset?: SessionDocumentAsset;
  lastExportResult?: GoogleFormExportResult;
}

const DB_NAME = 'namoothaj_projects_db';
const DB_VERSION = 2;
const STORE_NAME = 'projects';
const PENDING_UPLOAD_STORE = 'pending_upload';

export interface PendingUploadRecord {
  id: 'current';
  fileName: string;
  mimeType: string;
  lastModified: number;
  buffer: ArrayBuffer;
  savedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(PENDING_UPLOAD_STORE)) {
        db.createObjectStore(PENDING_UPLOAD_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function savePendingUploadToIndexedDB(file: File): Promise<void> {
  try {
    const buffer = await file.arrayBuffer();
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PENDING_UPLOAD_STORE, 'readwrite');
      const store = tx.objectStore(PENDING_UPLOAD_STORE);
      const record: PendingUploadRecord = {
        id: 'current',
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        lastModified: file.lastModified || Date.now(),
        buffer,
        savedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Non-fatal if IndexedDB fails
  }
}

export async function getPendingUploadFromIndexedDB(): Promise<File | null> {
  try {
    const db = await openDatabase();
    return await new Promise<File | null>((resolve) => {
      const tx = db.transaction(PENDING_UPLOAD_STORE, 'readonly');
      const store = tx.objectStore(PENDING_UPLOAD_STORE);
      const req = store.get('current');
      req.onsuccess = () => {
        db.close();
        const rec = req.result as PendingUploadRecord | undefined;
        // Keep pending uploads valid for 30 minutes
        if (!rec || Date.now() - rec.savedAt > 30 * 60 * 1000) {
          resolve(null);
          return;
        }
        const restored = new File([rec.buffer], rec.fileName, {
          type: rec.mimeType,
          lastModified: rec.lastModified,
        });
        resolve(restored);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function clearPendingUploadFromIndexedDB(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PENDING_UPLOAD_STORE, 'readwrite');
      const store = tx.objectStore(PENDING_UPLOAD_STORE);
      store.delete('current');
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}

export async function saveProjectToIndexedDB(project: SavedProject): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put({
      ...project,
      updatedAt: new Date().toISOString(),
    });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function listProjectsFromIndexedDB(): Promise<SavedProject[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = (req.result as SavedProject[]) || [];
      list.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      db.close();
      resolve(list);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

export async function deleteProjectFromIndexedDB(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
