import { applyProjectChanges, commitProjectChanges, readProjectHistory } from './project-storage.js';

const pendingPrefix = '123-home-visualizer:pending-project:';

function timeline(record) {
  if (!record) return [];
  return [...record.history.past, record.project, ...record.history.future.toReversed()];
}

export function stageBrowserSave(record, bases, active) {
  // A pending transaction may finish during the reload. Keep a suffix for each possible saved version.
  const snapshots = timeline(record);
  const anchors = bases.map(base => {
    const previous = timeline(base);
    let keep = 0;
    while (keep < snapshots.length && snapshots[keep] === previous[keep]) keep++;
    return { exists: Boolean(base), version: base?.history.version, keep, tail: snapshots.slice(keep) };
  });
  const pending = { version: record.history.version, cursor: record.history.past.length, active, anchors };
  localStorage.setItem(pendingPrefix + record.project.id, JSON.stringify(pending));
}

export async function restoreBrowserSaves(library) {
  const keys = [];
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key?.startsWith(pendingPrefix)) keys.push(key);
    }
  } catch { return library; }

  for (const key of keys) {
    try {
      const id = key.slice(pendingPrefix.length);
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      const pending = JSON.parse(raw);
      const saved = library.projects.find(project => project.id === id);
      const exists = Boolean(saved), version = library.historyVersions.get(id);
      const anchor = pending.anchors.find(entry => entry.exists === exists && entry.version === version);
      if (anchor && (!exists || pending.version !== version)) {
        const history = version ? await readProjectHistory(id, version) : { past: [], future: [] };
        const previous = timeline(saved && { project: saved, history });
        const snapshots = [...previous.slice(0, anchor.keep), ...anchor.tail];
        const { cursor } = pending;
        const project = snapshots[cursor];
        if (Number.isInteger(cursor) && project?.id === id && snapshots.every(entry => entry.id === id)) {
          const changeSet = { active: pending.active ? id : undefined, changes: [{
            project, history: { version: pending.version, past: snapshots.slice(0, cursor), future: snapshots.slice(cursor + 1).reverse() },
          }] };
          await commitProjectChanges(changeSet, [{ id, exists, version }]);
          library = applyProjectChanges(library, changeSet);
        }
      }
      if (localStorage.getItem(key) === raw) localStorage.removeItem(key);
    } catch { /* The last confirmed save stays available if applying a pending save fails. */ }
  }
  return library;
}
