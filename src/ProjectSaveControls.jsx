import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Check, FolderClock, Save } from 'lucide-react';
import { IconButton, Modal } from './EditorFields.jsx';
import { listRecoveryFiles, readRecoveryFile } from './recovery-storage.js';

const recoveryDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function ProjectSaveControls({ dirty, autoSave, onSave, onToggle, onRecover }) {
  const SaveIcon = dirty ? Save : Check;
  return <div className="project-save-controls">
    <button type="button" className="button save-button" title="Save project (Ctrl+S)" aria-keyshortcuts="Control+S Meta+S" onClick={onSave}>
      <SaveIcon size={16} /> {dirty ? 'Save project' : 'Saved'}
    </button>
    <button type="button" role="switch" aria-label="AutoSave" aria-checked={autoSave} className="button secondary autosave-control"
      title={autoSave ? 'AutoSave on' : 'AutoSave off · Press Ctrl+S to save'} onClick={onToggle}>
      <span>AutoSave</span><span className="autosave-indicator" aria-hidden="true">{autoSave ? 'On' : 'Off'}</span>
    </button>
    <RecoverFilesButton onClick={onRecover} />
  </div>;
}

export function RecoverFilesButton({ onClick }) {
  return <button type="button" className="button secondary recover-files-button" aria-haspopup="dialog" aria-label="Recover files"
    title="Recover files" onClick={onClick}><FolderClock size={16} /><span>Recover files</span></button>;
}

export function RecoverFiles({ projectId, revision, onClose, onOpen, onExport }) {
  const [files, setFiles] = useState(null);
  const [busy, setBusy] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let active = true;
    listRecoveryFiles(projectId).then(files => {
      if (!active) return;
      setFiles(files);
      setLoadError(false);
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [projectId, revision]);

  async function useFile(file, exportFile) {
    setBusy(file.filename);
    setError('');
    try {
      const content = await readRecoveryFile(file.projectId, file.filename);
      if (!mounted.current) return;
      if (exportFile) await onExport(file, content);
      else onOpen(content);
    } catch {
      if (mounted.current) setError('This recovery file could not be opened. Try another copy.');
    } finally {
      if (mounted.current) setBusy(null);
    }
  }

  return <Modal title="Recover files" wide onClose={onClose}>
    <p className="recovery-description">The app keeps the latest three recovery files per project and updates them every 10 minutes.</p>
    {loadError && <p className="render-error" role="alert">Recovery files could not be listed.</p>}
    {error && <p className="render-error" role="alert">{error}</p>}
    {files === null && !loadError && <p className="recovery-empty" role="status">Loading recovery files…</p>}
    {files?.length === 0 && <p className="recovery-empty">No recovery files yet.</p>}
    {files?.length > 0 && <ul className="recovery-list">
      {files.map(file => <li key={file.filename}>
        <div><strong>{file.name}</strong><time dateTime={new Date(file.savedAt).toISOString()}>{recoveryDate.format(file.savedAt)}</time></div>
        <button type="button" className="button secondary" disabled={busy !== null} onClick={() => useFile(file, false)}>Open copy</button>
        <IconButton icon={ArrowDownToLine} label={`Save recovery file from ${recoveryDate.format(file.savedAt)}`}
          disabled={busy !== null} onClick={() => useFile(file, true)} />
      </li>)}
    </ul>}
  </Modal>;
}
