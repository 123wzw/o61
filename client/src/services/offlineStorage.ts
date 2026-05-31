import * as Y from 'yjs';
import { applyUpdate, encodeStateAsUpdate } from 'yjs';

const DB_NAME = 'latex-collab-db';
const DB_VERSION = 1;
const STORE_UPDATES = 'updates';
const STORE_DOCS = 'documents';
const STORE_PENDING = 'pending_sync';

export interface PendingUpdate {
  id?: number;
  docId: string;
  userId: string;
  update: Uint8Array;
  timestamp: number;
  synced: boolean;
}

export interface CachedDocument {
  docId: string;
  title: string;
  lastContent: string;
  lastUpdate: Uint8Array;
  updatedAt: number;
  syncedAt?: number;
}

class OfflineStorageService {
  private db: IDBDatabase | null = null;
  private initPromise: Promise<void> | null = null;
  private listeners: Map<string, Set<() => void>> = new Map();

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    if (this.db) return;

    this.initPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;

        if (!db.objectStoreNames.contains(STORE_UPDATES)) {
          const updateStore = db.createObjectStore(STORE_UPDATES, { keyPath: 'id', autoIncrement: true });
          updateStore.createIndex('docId', 'docId', { unique: false });
          updateStore.createIndex('userId', 'userId', { unique: false });
          updateStore.createIndex('timestamp', 'timestamp', { unique: false });
          updateStore.createIndex('synced', 'synced', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORE_DOCS)) {
          const docStore = db.createObjectStore(STORE_DOCS, { keyPath: 'docId' });
          docStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORE_PENDING)) {
          const pendingStore = db.createObjectStore(STORE_PENDING, { keyPath: 'id', autoIncrement: true });
          pendingStore.createIndex('docId', 'docId', { unique: false });
          pendingStore.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };
    });

    return this.initPromise;
  }

  async saveUpdate(docId: string, userId: string, update: Uint8Array): Promise<void> {
    await this.init();
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('Database not initialized'));

      const transaction = this.db.transaction(STORE_UPDATES, 'readwrite');
      const store = transaction.objectStore(STORE_UPDATES);

      const pendingUpdate: PendingUpdate = {
        docId,
        userId,
        update,
        timestamp: Date.now(),
        synced: false,
      };

      const request = store.add(pendingUpdate);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);

      transaction.oncomplete = () => this.notifyListeners(docId);
    });
  }

  async saveDocument(doc: CachedDocument): Promise<void> {
    await this.init();
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('Database not initialized'));

      const transaction = this.db.transaction(STORE_DOCS, 'readwrite');
      const store = transaction.objectStore(STORE_DOCS);

      const request = store.put(doc);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getDocument(docId: string): Promise<CachedDocument | null> {
    await this.init();
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('Database not initialized'));

      const transaction = this.db.transaction(STORE_DOCS, 'readonly');
      const store = transaction.objectStore(STORE_DOCS);
      const request = store.get(docId);

      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllDocuments(): Promise<CachedDocument[]> {
    await this.init();
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('Database not initialized'));

      const transaction = this.db.transaction(STORE_DOCS, 'readonly');
      const store = transaction.objectStore(STORE_DOCS);
      const request = store.getAll();

      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async getPendingUpdates(docId: string): Promise<PendingUpdate[]> {
    await this.init();
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('Database not initialized'));

      const transaction = this.db.transaction(STORE_UPDATES, 'readonly');
      const store = transaction.objectStore(STORE_UPDATES);
      const index = store.index('docId');
      const request = index.getAll(docId);

      request.onsuccess = () => {
        const updates = (request.result || []).filter(u => !u.synced);
        updates.sort((a, b) => a.timestamp - b.timestamp);
        resolve(updates);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async markUpdatesSynced(docId: string): Promise<void> {
    await this.init();
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('Database not initialized'));

      const transaction = this.db.transaction(STORE_UPDATES, 'readwrite');
      const store = transaction.objectStore(STORE_UPDATES);
      const index = store.index('docId');
      const request = index.openCursor(docId);

      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) {
          const value = cursor.value as PendingUpdate;
          if (!value.synced) {
            value.synced = true;
            cursor.update(value);
          }
          cursor.continue();
        } else {
          resolve();
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async clearSyncedUpdates(before?: number): Promise<void> {
    await this.init();
    const cutoff = before || Date.now() - 7 * 24 * 60 * 60 * 1000;

    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('Database not initialized'));

      const transaction = this.db.transaction(STORE_UPDATES, 'readwrite');
      const store = transaction.objectStore(STORE_UPDATES);
      const request = store.openCursor();

      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) {
          const value = cursor.value as PendingUpdate;
          if (value.synced && value.timestamp < cutoff) {
            cursor.delete();
          }
          cursor.continue();
        } else {
          resolve();
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async restoreYDocFromCache(ydoc: Y.Doc, docId: string): Promise<boolean> {
    try {
      const cachedDoc = await this.getDocument(docId);
      const pendingUpdates = await this.getPendingUpdates(docId);

      if (cachedDoc) {
        applyUpdate(ydoc, cachedDoc.lastUpdate);
      }

      for (const update of pendingUpdates) {
        applyUpdate(ydoc, update.update);
      }

      return cachedDoc !== null || pendingUpdates.length > 0;
    } catch (error) {
      console.error('Failed to restore from cache:', error);
      return false;
    }
  }

  async cacheYDocSnapshot(ydoc: Y.Doc, docId: string, title: string): Promise<void> {
    try {
      const update = encodeStateAsUpdate(ydoc);
      const ytext = ydoc.getText('codemirror');
      
      await this.saveDocument({
        docId,
        title,
        lastContent: ytext.toString(),
        lastUpdate: update,
        updatedAt: Date.now(),
      });
    } catch (error) {
      console.error('Failed to cache document:', error);
    }
  }

  async hasPendingUpdates(docId: string): Promise<boolean> {
    const updates = await this.getPendingUpdates(docId);
    return updates.length > 0;
  }

  addListener(docId: string, callback: () => void): void {
    if (!this.listeners.has(docId)) {
      this.listeners.set(docId, new Set());
    }
    this.listeners.get(docId)!.add(callback);
  }

  removeListener(docId: string, callback: () => void): void {
    this.listeners.get(docId)?.delete(callback);
  }

  private notifyListeners(docId: string): void {
    this.listeners.get(docId)?.forEach(cb => cb());
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.initPromise = null;
    }
  }
}

export const offlineStorage = new OfflineStorageService();

export default offlineStorage;
