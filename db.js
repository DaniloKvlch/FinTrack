/* FinTrack local database: IndexedDB with a localStorage compatibility cache. */
(() => {
  const DB_NAME = "FinTrackDB";
  const DB_VERSION = 1;
  const STORE = "appData";

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("Цей браузер не підтримує IndexedDB"));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Не вдалося відкрити IndexedDB"));
      request.onblocked = () => reject(new Error("База даних заблокована іншою вкладкою"));
    });
  }

  const ready = openDatabase().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const getAll = store.getAll();
    const getKeys = store.getAllKeys();
    let values, keys;
    getAll.onsuccess = () => { values = getAll.result; finish(); };
    getKeys.onsuccess = () => { keys = getKeys.result; finish(); };
    function finish() {
      if (!values || !keys) return;
      // First launch: migrate existing prototype data from localStorage.
      if (keys.length === 0) {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key) store.put(localStorage.getItem(key), key);
        }
      } else {
        // IndexedDB is the persistent source of truth on later launches.
        keys.forEach((key, i) => localStorage.setItem(key, values[i]));
      }
    }
    tx.oncomplete = () => {
      window.finTrackDB = {
        put(key, value) {
          return new Promise((res, rej) => {
            const writeTx = db.transaction(STORE, "readwrite");
            writeTx.objectStore(STORE).put(value, key);
            writeTx.oncomplete = () => res();
            writeTx.onerror = () => rej(writeTx.error);
            writeTx.onabort = () => rej(writeTx.error || new Error("Транзакцію перервано"));
          });
        },
        get(key) {
          return new Promise((res, rej) => {
            const readTx = db.transaction(STORE, "readonly");
            const req = readTx.objectStore(STORE).get(key);
            req.onsuccess = () => res(req.result ?? null);
            req.onerror = () => rej(req.error);
          });
        },
        databaseName: DB_NAME
      };
      resolve();
    };
    tx.onerror = () => reject(tx.error || new Error("Помилка ініціалізації бази даних"));
    tx.onabort = () => reject(tx.error || new Error("Ініціалізацію бази даних перервано"));
    getAll.onerror = () => reject(getAll.error);
    getKeys.onerror = () => reject(getKeys.error);
  }));

  window.finTrackDBReady = ready;
})();
