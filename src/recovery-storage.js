import { maxProjectFileBytes, parseProjectFile, serializeProject } from './project-file.js';

export const recoveryInterval = 10 * 60 * 1000;
const recoveryLimit = 3;

function withRecoveryStore(mode, operation) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('123-home-visualizer-recovery', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects', { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      try {
        const transaction = database.transaction('projects', mode);
        const result = operation(transaction.objectStore('projects'));
        transaction.oncomplete = () => { database.close(); resolve(result.result); };
        transaction.onabort = () => { database.close(); reject(transaction.error); };
      } catch (error) {
        database.close();
        reject(error);
      }
    };
  });
}

export async function storeRecoveryFile(project) {
  const savedAt = Date.now();
  const filename = `${savedAt}-${crypto.randomUUID()}.123hv`;
  const content = serializeProject(project);
  if (new Blob([content]).size > maxProjectFileBytes) throw new Error('The recovery file exceeds 8 MB.');
  parseProjectFile(content);
  if (window.visualizerDesktop) return window.visualizerDesktop.writeRecoveryFile(project.id, filename, content);
  return withRecoveryStore('readwrite', store => {
    const previous = store.get(project.id);
    previous.onsuccess = () => {
      const snapshot = { projectId: project.id, name: project.name, filename, savedAt, content };
      const files = [snapshot, ...(previous.result?.files ?? [])].sort((a, b) => b.savedAt - a.savedAt).slice(0, recoveryLimit);
      store.put({ id: project.id, files });
    };
    return previous;
  });
}

export async function listRecoveryFiles(projectId) {
  if (window.visualizerDesktop) return window.visualizerDesktop.listRecoveryFiles(projectId);
  const records = projectId ? [await withRecoveryStore('readonly', store => store.get(projectId))]
    : await withRecoveryStore('readonly', store => store.getAll());
  return records.flatMap(record => (record?.files ?? []).map(({ content, ...file }) => file)).sort((a, b) => b.savedAt - a.savedAt);
}

export async function readRecoveryFile(projectId, filename) {
  if (window.visualizerDesktop) return window.visualizerDesktop.readRecoveryFile(projectId, filename);
  const record = await withRecoveryStore('readonly', store => store.get(projectId));
  const file = record?.files.find(entry => entry.filename === filename);
  if (!file) throw new Error('The recovery file was rotated out.');
  return file.content;
}

export function deleteRecoveryFiles(projectId) {
  if (window.visualizerDesktop) return window.visualizerDesktop.deleteRecoveryFiles(projectId);
  return withRecoveryStore('readwrite', store => store.delete(projectId));
}
