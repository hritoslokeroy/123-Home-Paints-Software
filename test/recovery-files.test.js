import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import recovery from '../desktop/project-recovery.cjs';
import { emptyProject } from '../src/design.js';
import { parseProjectFile, serializeProject } from '../src/project-file.js';

test('recovery keeps the three newest clean files for each project', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'visualizer-recovery-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const kitchen = emptyProject('Kitchen');
  const pantry = emptyProject('Pantry');
  const now = 1796700000000;
  const interval = 600000;
  const filename = step => `${now + step * interval}-12345678-1234-4321-1234-123456789abc.123hv`;
  for (let step = 0; step < 4; step++) {
    const copy = { ...kitchen, room: { ...kitchen.room, width: 5200 + step * 100 } };
    await recovery.writeRecoveryFile(directory, kitchen.id, filename(step), serializeProject(copy));
  }
  await recovery.writeRecoveryFile(directory, pantry.id, filename(0), serializeProject(pantry));
  await assert.rejects(recovery.writeRecoveryFile(directory, kitchen.id, filename(4), serializeProject(pantry)));
  assert.deepEqual((await readdir(path.join(directory, 'project-' + kitchen.id))).sort(), [1, 2, 3].map(filename));
  const files = await recovery.listRecoveryFiles(directory, kitchen.id);
  assert.deepEqual(files.map(file => file.savedAt), [3, 2, 1].map(step => now + step * interval));
  assert.equal(files[0].name, 'Kitchen');
  const content = await recovery.readRecoveryFile(directory, kitchen.id, files[0].filename);
  assert.equal(parseProjectFile(content).room.width, 5500);
  assert.equal((await recovery.listRecoveryFiles(directory)).length, 4);
  await recovery.deleteRecoveryFiles(directory, kitchen.id);
  assert.deepEqual((await recovery.listRecoveryFiles(directory)).map(file => file.projectId), [pantry.id]);
});
