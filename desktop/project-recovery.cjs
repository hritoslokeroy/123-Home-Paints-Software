const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { mkdir, open, readdir, rename, rm } = require('node:fs/promises');

const projectIdPattern = /^[a-zA-Z0-9_-]{1,80}$/;
const recoveryNamePattern = /^(\d{13})-[a-f0-9-]{36}\.123hv$/;
const recoveryLimit = 3;
const maxProjectBytes = 8 * 1024 * 1024;

async function replaceLocalFile(filename, content) {
  const temporary = path.join(path.dirname(filename), '.visualizer-' + randomUUID() + '.tmp');
  const file = await open(temporary, 'wx');
  try {
    try {
      await file.writeFile(content);
      await file.sync();
    } finally { await file.close(); }
    await rename(temporary, filename);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

function projectFolder(root, projectId) {
  if (typeof projectId !== 'string' || !projectIdPattern.test(projectId)) throw new Error('Invalid recovery project.');
  return path.join(root, 'project-' + projectId);
}

function recoveryPath(root, projectId, filename) {
  if (typeof filename !== 'string' || !recoveryNamePattern.test(filename)) throw new Error('Invalid recovery filename.');
  return path.join(projectFolder(root, projectId), filename);
}

async function directoryEntries(folder) {
  try { return await readdir(folder, { withFileTypes: true }); }
  catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function filenames(folder) {
  return (await directoryEntries(folder)).filter(entry => entry.isFile() && recoveryNamePattern.test(entry.name))
    .map(entry => entry.name).sort().reverse();
}

async function readRecoveryFile(root, projectId, filename) {
  const file = await open(recoveryPath(root, projectId, filename), 'r');
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > maxProjectBytes) throw new Error('Invalid recovery file.');
    const content = await file.readFile();
    if (content.length > maxProjectBytes) throw new Error('Invalid recovery file.');
    return content.toString('utf8');
  } finally { await file.close(); }
}

function recoveryTitle(content, projectId) {
  const { format, project } = JSON.parse(content);
  if (format !== '123-home-visualizer' || project?.id !== projectId || typeof project.name !== 'string') {
    throw new Error('Invalid recovery project.');
  }
  return project.name;
}

async function writeRecoveryFile(root, projectId, filename, content) {
  const destination = recoveryPath(root, projectId, filename);
  if (typeof content !== 'string' || Buffer.byteLength(content) > maxProjectBytes) throw new Error('Invalid recovery file.');
  recoveryTitle(content, projectId);
  const folder = path.dirname(destination);
  await mkdir(folder, { recursive: true });
  await replaceLocalFile(destination, content);
  const expired = (await filenames(folder)).slice(recoveryLimit);
  await Promise.all(expired.map(name => rm(path.join(folder, name), { force: true })));
}

async function listRecoveryFiles(root, projectId) {
  const projects = projectId ? [projectId] : (await directoryEntries(root))
    .filter(entry => entry.isDirectory() && entry.name.startsWith('project-') && projectIdPattern.test(entry.name.slice(8)))
    .map(entry => entry.name.slice(8));
  const files = [];
  for (const id of projects) {
    for (const filename of (await filenames(projectFolder(root, id))).slice(0, recoveryLimit)) {
      try {
        const content = await readRecoveryFile(root, id, filename);
        files.push({ projectId: id, filename, name: recoveryTitle(content, id), savedAt: Number(filename.slice(0, 13)) });
      } catch { /* A damaged or rotated file does not prevent opening the other copies. */ }
    }
  }
  return files.sort((a, b) => b.savedAt - a.savedAt);
}

function deleteRecoveryFiles(root, projectId) {
  return rm(projectFolder(root, projectId), { recursive: true, force: true });
}

module.exports = { replaceLocalFile, writeRecoveryFile, listRecoveryFiles, readRecoveryFile, deleteRecoveryFiles };
