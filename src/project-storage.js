const databaseName = '123-home-visualizer-projects';
const libraryKey = 'saved';
const workspaceStores = ['library', 'history'];

let connection;

export class ProjectSaveConflict extends Error {
  constructor() {
    super('This project was changed in another window. Reopen the app to load the latest saved version.');
  }
}

function openDatabase() {
  if (!connection) connection = new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      for (const store of workspaceStores) request.result.createObjectStore(store);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => { database.close(); connection = null; };
      database.onclose = () => { connection = null; };
      resolve(database);
    };
  }).catch(error => { connection = null; throw error; });
  return connection;
}

async function transact(stores, mode, use) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
    let result;
    const complete = value => { result = value; };
    const fail = error => { reject(error); transaction.abort(); };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error ?? new Error('The project save was interrupted.'));
    try { use(transaction, complete, fail); }
    catch (error) { fail(error); }
  });
}

export function loadProjectLibrary(getExistingLibrary) {
  return transact(['library'], 'readwrite', (transaction, complete, fail) => {
    const store = transaction.objectStore('library');
    const request = store.get(libraryKey);
    request.onsuccess = () => {
      try {
        const previous = request.result;
        if (previous) {
          complete(previous);
          return;
        }
        const migrated = { ...getExistingLibrary(), historyVersions: new Map() };
        store.put(migrated, libraryKey);
        complete(migrated);
      } catch (error) { fail(error); }
    };
  });
}

export function applyProjectChanges(saved, { changes = [], remove, active }) {
  const projects = new Map(saved.projects.map(project => [project.id, project]));
  const historyVersions = new Map(saved.historyVersions);
  for (const { project, history } of changes) {
    projects.set(project.id, project);
    if (history.version) historyVersions.set(project.id, history.version);
    else historyVersions.delete(project.id);
  }
  if (remove) {
    projects.delete(remove);
    historyVersions.delete(remove);
  }
  const chosen = active === undefined ? saved.active : active;
  return { active: projects.has(chosen) ? chosen : (projects.keys().next().value ?? null),
    projects: [...projects.values()], historyVersions };
}

export function commitProjectChanges(changeSet, expectedProjects) {
  return transact(workspaceStores, 'readwrite', (transaction, complete, fail) => {
    const library = transaction.objectStore('library');
    const historyStore = transaction.objectStore('history');
    const request = library.get(libraryKey);
    request.onsuccess = () => {
      try {
        const previous = request.result;
        const ids = new Set(previous.projects.map(project => project.id));
        for (const { id, exists, version } of expectedProjects) {
          if (ids.has(id) !== exists || previous.historyVersions.get(id) !== version) throw new ProjectSaveConflict();
        }
        const next = applyProjectChanges(previous, changeSet);
        for (const { project, history } of changeSet.changes ?? []) {
          if (history.version) historyStore.put(history, project.id);
          else historyStore.delete(project.id);
        }
        if (changeSet.remove) historyStore.delete(changeSet.remove);
        library.put(next, libraryKey);
        complete();
      } catch (error) { fail(error); }
    };
  });
}

export function readProjectHistory(id, version) {
  return transact(['history'], 'readonly', (transaction, complete, fail) => {
    const request = transaction.objectStore('history').get(id);
    request.onsuccess = () => {
      const history = request.result;
      if (history?.version !== version || !Array.isArray(history?.past) || !Array.isArray(history?.future)) {
        fail(new Error('The saved undo history could not be opened. Reload the app and try again.'));
        return;
      }
      complete(history);
    };
  });
}
