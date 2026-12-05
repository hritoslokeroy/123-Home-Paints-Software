function withRenderStore(mode, operation) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('123-home-visualizer', 2);
    request.onupgradeneeded = () => {
      const database = request.result;
      const store = database.objectStoreNames.contains('renders')
        ? request.transaction.objectStore('renders')
        : database.createObjectStore('renders', { keyPath: 'id' });
      store.createIndex('project', 'project');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      try {
        const transaction = database.transaction('renders', mode);
        const result = operation(transaction.objectStore('renders'));
        transaction.oncomplete = () => { database.close(); resolve(result.result); };
        transaction.onabort = () => { database.close(); reject(transaction.error); };
      } catch (error) {
        database.close();
        reject(error);
      }
    };
  });
}

export async function loadRenders() {
  const images = await withRenderStore('readonly', store => store.getAll());
  return images.sort((first, second) => second.created - first.created);
}

export function storeRender(image) {
  return withRenderStore('readwrite', store => store.put(image));
}

export function deleteRender(id) {
  return withRenderStore('readwrite', store => store.delete(id));
}

export function deleteProjectRenders(projectId) {
  return withRenderStore('readwrite', store => {
    const request = store.index('project').openKeyCursor(projectId);
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    return request;
  });
}
