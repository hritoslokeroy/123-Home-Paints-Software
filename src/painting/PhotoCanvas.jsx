import { useEffect, useRef, useState } from 'react';
import { ChevronsLeftRight } from 'lucide-react';
import { brushMask, recolourWalls, showWallMask } from './photo.js';

function drawLasso(canvas, points, hover) {
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (!points.length) return;
  const scale = canvas.width / Math.max(1, canvas.getBoundingClientRect().width);
  const trace = hover ? [...points, hover] : points;
  context.beginPath();
  trace.forEach(({ x, y }, index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
  context.lineJoin = 'round';
  context.lineWidth = 3.5 * scale;
  context.strokeStyle = '#203871';
  context.stroke();
  context.lineWidth = 1.5 * scale;
  context.strokeStyle = '#fff';
  context.setLineDash([5 * scale, 3 * scale]);
  context.stroke();
  context.setLineDash([]);
  points.forEach(({ x, y }, index) => {
    context.beginPath();
    context.arc(x, y, (index === 0 ? 5 : 3) * scale, 0, 2 * Math.PI);
    context.fillStyle = '#fff';
    context.fill();
    context.lineWidth = 1.5 * scale;
    context.strokeStyle = '#3456ab';
    context.stroke();
  });
}

export function PhotoCanvas({ photo, mask, walls, shades, selectedWall, reference, mode, showMask, tool, brushSize,
  points, onPoint, onFinishLasso, onPick, onMask }) {
  const original = useRef(null), painted = useRef(null), cursor = useRef(null), lassoCanvas = useRef(null);
  const stroke = useRef(null), frame = useRef(0);
  const [split, setSplit] = useState(50);
  const [hover, setHover] = useState(null);
  const { previewWidth: width, previewHeight: height, pixels } = photo;
  const comparing = mode === 'compare' && !showMask;
  const lasso = tool === 'lasso';
  const brushing = tool === 'add' || tool === 'erase';
  const interactionClass = lasso ? ' paint-photo-lasso' : brushing ? ' paint-photo-brush' : onPick && !comparing ? ' paint-photo-select' : '';

  function redraw() {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const output = new ImageData(new Uint8ClampedArray(pixels), width, height);
      const activeMask = stroke.current?.mask ?? mask;
      const activeWalls = stroke.current?.walls ?? walls;
      if (showMask) showWallMask(output.data, activeMask, activeWalls, selectedWall);
      else recolourWalls(output.data, width, height, activeMask, width, height, activeWalls, shades, reference);
      painted.current?.getContext('2d').putImageData(output, 0, 0);
    });
  }

  useEffect(() => {
    const source = new ImageData(pixels, width, height);
    original.current.getContext('2d').putImageData(source, 0, 0);
  }, [pixels, width, height]);

  useEffect(() => {
    redraw();
    return () => { cancelAnimationFrame(frame.current); frame.current = 0; };
  }, [pixels, mask, walls, shades, selectedWall, showMask, reference]);

  useEffect(() => {
    if (lassoCanvas.current) drawLasso(lassoCanvas.current, points, hover);
  }, [lasso, points, hover]);

  useEffect(() => {
    if (!stroke.current) return;
    stroke.current = null;
    redraw();
  }, [tool, selectedWall]);

  function pointAt(event) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const coordinate = (offset, displaySize, photoSize) => {
      if (lasso && !event.shiftKey) {
        if (offset <= 5) return 0;
        if (displaySize - offset <= 5) return photoSize;
      }
      return offset * photoSize / displaySize;
    };
    return { x: coordinate(event.clientX - bounds.left, bounds.width, width),
      y: coordinate(event.clientY - bounds.top, bounds.height, height) };
  }

  function closesLasso(point, element) {
    if (points.length < 3) return false;
    const bounds = element.getBoundingClientRect();
    return Math.hypot((point.x - points[0].x) * bounds.width / width,
      (point.y - points[0].y) * bounds.height / height) <= 10;
  }

  function pick(event) {
    if (brushing || comparing || event.button !== 0) return;
    const point = pointAt(event);
    if (lasso) {
      event.currentTarget.focus({ preventScroll: true });
      if (closesLasso(point, event.currentTarget)) onFinishLasso();
      else onPoint(point);
    } else {
      const x = Math.min(width - 1, Math.max(0, Math.floor(point.x)));
      const y = Math.min(height - 1, Math.max(0, Math.floor(point.y)));
      const index = y * width + x;
      if (mask[index] > 0) onPick?.(walls?.[index] ?? 0);
    }
  }

  function start(event) {
    if (!brushing || event.button !== 0 || stroke.current) return;
    const point = pointAt(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    const next = mask.slice();
    const nextWalls = walls?.slice() ?? null;
    const radius = Math.max(2, brushSize / 2 * width / event.currentTarget.getBoundingClientRect().width);
    stroke.current = { id: event.pointerId, mask: next, walls: nextWalls, last: point, radius };
    brushMask(next, width, height, point, point, radius, tool === 'add', nextWalls, selectedWall);
    redraw();
  }

  function move(event) {
    if (!tool) return;
    const point = pointAt(event);
    if (lasso) {
      setHover(closesLasso(point, event.currentTarget) ? points[0] : point);
      return;
    }
    if (cursor.current) {
      cursor.current.hidden = false;
      cursor.current.style.left = `${point.x / width * 100}%`;
      cursor.current.style.top = `${point.y / height * 100}%`;
    }
    const edit = stroke.current;
    if (edit?.id !== event.pointerId) return;
    brushMask(edit.mask, width, height, edit.last, point, edit.radius, tool === 'add', edit.walls, selectedWall);
    edit.last = point;
    redraw();
  }

  function finish(event, commit) {
    if (stroke.current?.id !== event.pointerId) return;
    const edit = stroke.current;
    stroke.current = null;
    if (commit && brushing) onMask(edit.mask, edit.walls);
    redraw();
  }

  return <div className={`paint-photo${interactionClass}`}
    style={{ '--photo-ratio': width / height }} tabIndex={lasso ? 0 : undefined} onClick={pick}
    onPointerDown={start} onPointerMove={move} onPointerUp={event => finish(event, true)} onPointerCancel={event => finish(event, false)}
    onPointerLeave={() => { if (cursor.current) cursor.current.hidden = true; if (lasso) setHover(null); }}>
    <canvas ref={original} width={width} height={height} role="img" aria-label="Original room photo" aria-hidden={mode !== 'original' && !comparing} />
    <canvas ref={painted} width={width} height={height} role="img" aria-label={showMask ? 'Detected wall mask' : 'Painted room photo'}
      hidden={mode === 'original' && !showMask} style={comparing ? { clipPath: `inset(0 0 0 ${split}%)` } : undefined} />
    {comparing && <>
      <span className="paint-compare-label original">Original</span><span className="paint-compare-label edited">Painted</span>
      <div className="paint-compare-divider" style={{ left: `${split}%` }} aria-hidden="true"><span><ChevronsLeftRight size={17} /></span></div>
      <input className="paint-compare-range" type="range" min="0" max="100" value={split} aria-label="Compare original and painted photo"
        onChange={event => setSplit(Number(event.target.value))} />
    </>}
    {lasso && <canvas ref={lassoCanvas} width={width} height={height} className="paint-lasso-canvas" aria-hidden="true" />}
    {brushing && <span ref={cursor} hidden className="paint-brush-cursor" style={{ width: brushSize, height: brushSize }} aria-hidden="true" />}
  </div>;
}
