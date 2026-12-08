import { ArrowLeft } from 'lucide-react';

export function DrawingWorkspace({ title, subtitle, project, backLabel, onBack, drawing, drawingFooter, action, saveControls, children }) {
  return <div className="drawing-app">
    <header className="topbar drawing-header">
      <button type="button" className="button secondary" onClick={onBack}><ArrowLeft size={16} /> {backLabel}</button>
      <div className="drawing-heading"><h1>{title}</h1><p>{project} <span aria-hidden="true">/</span> {subtitle}</p></div>
      <div className="header-actions">{action}</div>
      {saveControls}
    </header>
    <main className="drawing-layout">
      <section className="drawing-sheet" aria-label={subtitle}>
        <div className="drawing-canvas">{drawing}</div>
        <footer className="drawing-caption">{drawingFooter}</footer>
      </section>
      <aside className="panel drawing-inspector" aria-label={`${title} settings`}>{children}</aside>
    </main>
  </div>;
}

export const measured = value => Math.round(value * 10) / 10;
