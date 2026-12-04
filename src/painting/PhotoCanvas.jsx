import { useEffect, useRef, useState } from 'react';
import { ChevronsLeftRight } from 'lucide-react';
import { brushMask, recolourPhoto, showWallMask } from './photo.js';

export function PhotoCanvas({ photo, mask, colour, reference, mode, showMask, tool, brushSize, onMask }) {
  const original = useRef(null), painted = useRef(null), cursor = useRef(null);
  const stroke = useRef(null), frame = useRef(0);
  const [split, setSplit] = useState(50);
  const { previewWidth: width, previewHeight: height, pixels } = photo;
  const comparing = mode === 'compare' && !showMask;

  function redraw() {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const output = new ImageData(new Uint8ClampedArray(pixels), width, height);
      const activeMask = stroke.current?.mask ?? mask;
      if (showMask) showWallMask(output.data, activeMask);
      else if (colour) recolourPhoto(output.data, width, height, activeMask, width, height, colour.hex, reference);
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
  }, [pixels, mask, colour, showMask, reference]);

  function pointAt(event) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * width / bounds.width,
      y: (event.clientY - bounds.top) * height / bounds.height };
  }

  function start(event) {
    if (!tool || event.button !== 0 || stroke.current) return;
    const point = pointAt(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    const next = mask.slice();
    const radius = Math.max(2, brushSize / 2 * width / event.currentTarget.getBoundingClientRect().width);
    stroke.current = { id: event.pointerId, mask: next, last: point, radius };
    brushMask(next, width, height, point, point, radius, tool === 'add');
    redraw();
  }

  function move(event) {
    if (!tool) return;
    const point = pointAt(event);
    if (cursor.current) {
      cursor.current.hidden = false;
      cursor.current.style.left = `${point.x / width * 100}%`;
      cursor.current.style.top = `${point.y / height * 100}%`;
    }
    const edit = stroke.current;
    if (edit?.id !== event.pointerId) return;
    brushMask(edit.mask, width, height, edit.last, point, edit.radius, tool === 'add');
    edit.last = point;
    redraw();
  }

  function finish(event, commit) {
    if (stroke.current?.id !== event.pointerId) return;
    const { mask: next } = stroke.current;
    stroke.current = null;
    if (commit) onMask(next, mask);
    redraw();
  }

  return <div className={`paint-photo${tool ? ' paint-photo-brush' : ''}`} style={{ '--photo-ratio': width / height }}
    onPointerDown={start} onPointerMove={move} onPointerUp={event => finish(event, true)} onPointerCancel={event => finish(event, false)}
    onPointerLeave={() => { if (cursor.current) cursor.current.hidden = true; }}>
    <canvas ref={original} width={width} height={height} role="img" aria-label="Original room photo" aria-hidden={mode !== 'original' && !comparing} />
    <canvas ref={painted} width={width} height={height} role="img" aria-label={showMask ? 'Detected wall mask' : 'Painted room photo'}
      hidden={mode === 'original' && !showMask} style={comparing ? { clipPath: `inset(0 0 0 ${split}%)` } : undefined} />
    {comparing && <>
      <span className="paint-compare-label original">Original</span><span className="paint-compare-label edited">Painted</span>
      <div className="paint-compare-divider" style={{ left: `${split}%` }} aria-hidden="true"><span><ChevronsLeftRight size={17} /></span></div>
      <input className="paint-compare-range" type="range" min="0" max="100" value={split} aria-label="Compare original and painted photo"
        onChange={event => setSplit(Number(event.target.value))} />
    </>}
    {tool && <span ref={cursor} hidden className="paint-brush-cursor" style={{ width: brushSize, height: brushSize }} aria-hidden="true" />}
  </div>;
}
