import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyProject } from '../src/design.js';
import { applyProjectChanges } from '../src/project-storage.js';

test('a saved project moves with its undo version and leaves other saved projects alone', () => {
  const kitchen = emptyProject('Kitchen');
  const dresser = emptyProject('Dresser');
  const changed = { ...kitchen, room: { ...kitchen.room, width: 6000 } };
  const saved = { active: dresser.id, projects: [kitchen, dresser], historyVersions: new Map([[dresser.id, 'older-version']]) };
  const after = applyProjectChanges(saved, { active: kitchen.id, changes: [{
    project: changed, history: { version: 'new-version', past: [kitchen], future: [] },
  }] });
  assert.deepEqual(after.projects, [changed, dresser]);
  assert.equal(after.historyVersions.get(kitchen.id), 'new-version');
  assert.equal(after.historyVersions.get(dresser.id), 'older-version');
  assert.equal(after.active, kitchen.id);
  assert.deepEqual(saved.projects, [kitchen, dresser]);

  const remaining = applyProjectChanges(after, { remove: kitchen.id });
  assert.deepEqual(remaining.projects, [dresser]);
  assert.deepEqual([...remaining.historyVersions], [[dresser.id, 'older-version']]);
  assert.equal(remaining.active, dresser.id);
});
