const DB_NAME = 'rr-entry-progress';
const STORE_NAME = 'setup';
const DB_VERSION = 1;

let queue: Promise<void> = Promise.resolve();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open entry progress database'));
    request.onblocked = () =>
      reject(new Error('Entry progress database open is blocked'));
  });
}

export async function readSetup<T>(
  uid: string,
  orgId: string,
): Promise<T | undefined> {
  await queue;
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get([uid, orgId]);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () =>
        reject(request.error ?? new Error('Failed to read setup'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('Setup read transaction aborted'));
    });
  } finally {
    db.close();
  }
}

export async function writeSetup<T>(
  uid: string,
  orgId: string,
  data: T | null,
): Promise<void> {
  const run = async (): Promise<void> => {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        if (data === null) {
          store.delete([uid, orgId]);
        } else {
          store.put(data, [uid, orgId]);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error ?? new Error('Failed to write setup'));
        tx.onabort = () =>
          reject(tx.error ?? new Error('Setup write transaction aborted'));
      });
    } finally {
      db.close();
    }
  };

  const previous = queue;
  const next = previous.then(run, run);
  queue = next.then(
    () => undefined,
    () => undefined,
  );
  await next;
}
