/**
 * Tiny IndexedDB wrapper. Notes live only in this browser; nothing is uploaded.
 */
const DB_NAME = 'inkverse-local';
const DB_VERSION = 1;
const NOTE_STORE = 'notebooks';
const META_STORE = 'meta';

export class Store {
  constructor() {
    this.db = null;
  }

  open() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('此浏览器不支持 IndexedDB'));
        return;
      }
      let request;
      try {
        request = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(NOTE_STORE)) {
          db.createObjectStore(NOTE_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => {
        this.db = request.result;
        this.db.onversionchange = () => {
          try {
            this.db.close();
          } catch {
            // ignore
          }
          this.db = null;
        };
        resolve(this);
      };
      request.onerror = () => reject(request.error || new Error('无法打开本地数据库'));
      request.onblocked = () => reject(new Error('本地数据库被其他页面占用'));
    });
  }

  _run(mode, storeName, action) {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error('本地数据库尚未打开'));
        return;
      }
      let tx;
      try {
        tx = this.db.transaction(storeName, mode);
      } catch (error) {
        reject(error);
        return;
      }
      let result;
      let request;
      try {
        request = action(tx.objectStore(storeName), (value) => {
          result = value;
        });
      } catch (error) {
        reject(error);
        return;
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || (request && request.error) || new Error('本地存储失败'));
      tx.onabort = () => reject(tx.error || (request && request.error) || new Error('本地存储被中止'));
      if (request) {
        request.onerror = () => {
          // The transaction error handler reports the failure.
        };
      }
    });
  }

  allNotebooks() {
    return this._run('readonly', NOTE_STORE, (store, set) => {
      const request = store.getAll();
      request.onsuccess = () => set(request.result || []);
      return request;
    });
  }

  putNotebook(note) {
    return this._run('readwrite', NOTE_STORE, (store) => store.put(note));
  }

  deleteNotebook(id) {
    return this._run('readwrite', NOTE_STORE, (store) => store.delete(id));
  }

  getMeta(key, fallback = undefined) {
    return this._run('readonly', META_STORE, (store, set) => {
      const request = store.get(key);
      request.onsuccess = () => set(request.result ? request.result.value : fallback);
      return request;
    });
  }

  setMeta(key, value) {
    return this._run('readwrite', META_STORE, (store) => store.put({ key, value }));
  }

  clearAll() {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error('本地数据库尚未打开'));
        return;
      }
      let tx;
      try {
        tx = this.db.transaction([NOTE_STORE, META_STORE], 'readwrite');
      } catch (error) {
        reject(error);
        return;
      }
      tx.objectStore(NOTE_STORE).clear();
      tx.objectStore(META_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('清除数据失败'));
      tx.onabort = () => reject(tx.error || new Error('清除数据被中止'));
    });
  }
}
