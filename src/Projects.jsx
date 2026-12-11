import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, Copy, FolderOpen, Plus, Search, Trash2 } from 'lucide-react';
import { finishById } from './design.js';
import { beamFootprint, fittedWindow, perimeterWalls, roomStructure, roomWindows } from './room-structure.js';
import { floorMaterials } from './surface-options.js';

function ProjectPlan({ project }) {
  const canvas = useRef(null);
  useEffect(() => {
    const { room, items } = project;
    const { floor, ceiling, beams, partitions, pillars = [], perimeter, wallThickness } = roomStructure(room);
    const windows = roomWindows(room, project.staged);
    const { width, depth } = room;
    const ctx = canvas.current.getContext('2d');
    if (!ctx) return;
    const { width: pixels, height } = canvas.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#f4f1e8';
    ctx.fillRect(0, 0, pixels, height);
    ctx.strokeStyle = '#e8e3d7';
    ctx.beginPath();
    for (let x = 14; x < pixels; x += 16) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = 14; y < height; y += 16) {
      ctx.moveTo(0, y);
      ctx.lineTo(pixels, y);
    }
    ctx.stroke();
    const scale = Math.min((pixels - 68) / width, (height - 45) / depth);
    ctx.translate(pixels / 2, height / 2);
    ctx.scale(scale, scale);

    if (floor) {
      ctx.fillStyle = room.floorColor ?? floorMaterials[room.flooring]?.color ?? '#c9ab83';
      ctx.globalAlpha = 0.46;
      ctx.fillRect(-width / 2, -depth / 2, width, depth);
      ctx.globalAlpha = 1;
    }
    const edges = {
      back: [-width / 2, -depth / 2, width / 2, -depth / 2],
      right: [width / 2, -depth / 2, width / 2, depth / 2],
      front: [-width / 2, depth / 2, width / 2, depth / 2],
      left: [-width / 2, -depth / 2, -width / 2, depth / 2],
    };
    ctx.strokeStyle = '#797469';
    ctx.lineWidth = Math.max(wallThickness, 2 / scale);
    for (const [id, [x1, y1, x2, y2]] of Object.entries(edges)) {
      if (!perimeter[id]) continue;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (windows[id]) {
        const { offset, width } = fittedWindow(room, id, windows[id]);
        const start = offset - width / 2, end = offset + width / 2;
        const sideWall = perimeterWalls[id].axis === 'x';
        ctx.strokeStyle = '#7aa7b7';
        ctx.beginPath();
        ctx.moveTo(sideWall ? x1 : start, sideWall ? start : y1);
        ctx.lineTo(sideWall ? x1 : end, sideWall ? end : y1);
        ctx.stroke();
        ctx.strokeStyle = '#797469';
      }
    }
    ctx.fillStyle = '#797469';
    for (const pillar of pillars) ctx.fillRect(pillar.x - pillar.width / 2, pillar.z - pillar.depth / 2, pillar.width, pillar.depth);
    for (const wall of partitions) {
      ctx.save();
      ctx.translate(wall.x, wall.z);
      ctx.rotate(-wall.angle * Math.PI / 180);
      ctx.fillStyle = '#797469';
      ctx.fillRect(-wall.length / 2, -wall.thickness / 2, wall.length, wall.thickness);
      ctx.restore();
    }
    for (const item of items) {
      ctx.save();
      ctx.translate(item.x, item.z);
      ctx.rotate(-item.rotation * Math.PI / 180);
      ctx.fillStyle = finishById[item.cabinetOptions?.externalFinish ?? item.finish]?.color ?? '#817864';
      ctx.fillRect(-item.width / 2, -item.depth / 2, item.width, item.depth);
      ctx.restore();
    }
    if (ceiling && beams.length) {
      ctx.strokeStyle = '#9a6449';
      ctx.lineWidth = 0.9 / scale;
      ctx.setLineDash([4 / scale, 3 / scale]);
      for (const beam of beams) {
        const span = beamFootprint(room, beam);
        ctx.strokeRect(span.x - span.width / 2, span.z - span.depth / 2, span.width, span.depth);
      }
      ctx.setLineDash([]);
    }
  }, [project]);
  return <canvas ref={canvas} width={322} height={178} className="project-plan" aria-hidden="true" />;
}

export function Projects({ projects, savedProjects, open, create, duplicate, confirmDelete, importFile, exportFile }) {
  const [query, setQuery] = useState('');
  const filter = query.trim().toLocaleLowerCase();
  const matches = project => [project.name, project.clientName].some(value => value?.toLocaleLowerCase().includes(filter));
  const visible = projects.filter(matches).reverse();
  return <main className="projects-screen">
    <div className="projects-content">
      <div className="projects-heading">
        <h1>My projects</h1>
        <div className="projects-actions">
          <button className="button secondary" type="button" onClick={importFile}><FolderOpen size={17} /> Open project file</button>
          <button className="button primary" type="button" onClick={create}><Plus size={19} /> New project</button>
        </div>
      </div>
      <div className="projects-toolbar">
        <label className="project-search"><Search size={17} /><input type="search" aria-label="Search projects" value={query}
          onChange={event => setQuery(event.target.value)} placeholder="Search by project or client" /></label>
        <span aria-live="polite">{visible.length} {visible.length === 1 ? 'project' : 'projects'}</span>
      </div>
      {visible.length ? <section className="projects-grid" aria-label="Projects">
        {visible.map(project => <article className="project-card" key={project.id}>
          <button className="project-card-open" type="button" aria-label={`Open ${project.name}`} onClick={() => open(project)}>
            <ProjectPlan project={project} />
            <span className="project-card-text">
              <strong title={project.name}>{project.name}</strong>
              {project.clientName && <span title={project.clientName}>{project.clientName}</span>}
            </span>
            <ArrowUpRight size={17} className="project-card-arrow" />
          </button>
          <div className="project-card-footer">
            <span>{savedProjects.get(project.id) !== project ? 'Unsaved' : `${(project.room.width * project.room.depth / 1e6).toFixed(1)} m²`}</span>
            <div className="project-card-actions">
              <button type="button" className="button secondary project-duplicate" title="Duplicate project" aria-label={`Duplicate ${project.name}`} onClick={async () => {
                const copy = await duplicate(project);
                if (copy && !matches(copy)) setQuery('');
              }}><Copy size={14} /> Duplicate</button>
              <button type="button" className="icon-button" title="Export project" aria-label={`Export ${project.name}`} onClick={() => exportFile(project)}>
                <ArrowDownToLine size={16} />
              </button>
              <button type="button" className="icon-button" title="Delete project" aria-label={`Delete ${project.name}`} aria-haspopup="dialog" onClick={() => confirmDelete(project)}>
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        </article>)}
      </section> : <div className="output-empty">
        <FolderOpen size={31} />
        <h2>{filter ? 'No matching projects' : 'No saved projects'}</h2>
        {filter && <button className="button secondary" type="button" onClick={() => setQuery('')}>Clear search</button>}
      </div>}
    </div>
  </main>;
}
