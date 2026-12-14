import { useEffect, useRef } from 'react';
import { useSettings } from '../../store/settings';
import { useBoard } from '../../store/board';
import { boundsOf, clamp, drawStroke, eraseSweep, intersects, zoomAt } from './geometry';
import type { Camera, Point, Stroke } from './geometry';

interface Location { x: number; y: number }

type Gesture =
  | { kind: 'ink'; id: number; stroke: Stroke }
  | { kind: 'erase'; id: number; point: Point; result: Stroke[]; radius: number }
  | { kind: 'pan'; id: number; position: Location };

function midpoint(a: Location, b: Location) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function interactive(target: EventTarget | null) {
  return target instanceof HTMLElement && !!target.closest('input, textarea, select, button, a, [contenteditable], dialog, summary');
}

export function useCanvas() {
  const area = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = area.current!;
    const ring = cursor.current!;
    const canvases = Array.from(element.querySelectorAll('canvas'));
    const contexts = canvases.map(canvas => canvas.getContext('2d')!);
    const dark = matchMedia('(prefers-color-scheme: dark)');
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    const touches = new Map<number, Location>();
    let touchNavigation = false;
    let gesture: Gesture | null = null;
    let hovering = false;
    let cursorPosition: Location | null = null;
    let space = false;
    let frame = 0;
    let dpr = 1;
    let previousCamera: Camera | undefined;
    let previousStrokes: Stroke[] | undefined;

    function layout() {
      dpr = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(element.clientWidth * dpr));
      const height = Math.max(1, Math.round(element.clientHeight * dpr));
      for (const canvas of canvases) {
        if (canvas.width === width && canvas.height === height) continue;
        canvas.width = width;
        canvas.height = height;
      }
      previousCamera = undefined;
      schedule();
    }

    function clear(layer: number, camera: Camera) {
      const ctx = contexts[layer];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvases[layer].width, canvases[layer].height);
      ctx.setTransform(dpr * camera.zoom, 0, 0, dpr * camera.zoom, dpr * camera.x, dpr * camera.y);
      return ctx;
    }

    function paint() {
      frame = 0;
      if (dpr !== (window.devicePixelRatio || 1)) {
        layout();
        return;
      }
      const { tool, strokes, camera, sizes } = useBoard.getState();
      const displayedStrokes = gesture?.kind === 'erase' ? gesture.result : strokes;
      if (previousCamera !== camera || previousStrokes !== displayedStrokes) {
        clear(0, camera);
        clear(2, camera);
        const view = {
          left: -camera.x / camera.zoom,
          top: -camera.y / camera.zoom,
          right: (element.clientWidth - camera.x) / camera.zoom,
          bottom: (element.clientHeight - camera.y) / camera.zoom,
        };
        for (const stroke of displayedStrokes) {
          if (intersects(boundsOf(stroke), view)) {
            drawStroke(contexts[stroke.tool === 'highlighter' ? 0 : 2], stroke, dark.matches);
          }
        }
        const spacing = 24 * camera.zoom * (camera.zoom < .5 ? 2 : 1);
        element.style.backgroundSize = spacing + 'px ' + spacing + 'px';
        element.style.backgroundPosition = camera.x + 'px ' + camera.y + 'px';
        previousCamera = camera;
        previousStrokes = displayedStrokes;
      }
      const highlight = clear(1, camera);
      const marker = clear(3, camera);
      if (gesture?.kind === 'ink') {
        drawStroke(gesture.stroke.tool === 'highlighter' ? highlight : marker, gesture.stroke, dark.matches);
      }
      const panning = gesture?.kind === 'pan' || touchNavigation;
      const erasing = !space && !panning && (tool === 'eraser' || gesture?.kind === 'erase');
      element.dataset.cursor = panning ? 'grabbing' : space || tool === 'hand' ? 'grab' : erasing ? 'eraser' : 'ink';
      ring.hidden = !erasing || !hovering || !cursorPosition;
      if (cursorPosition && !ring.hidden) {
        ring.style.transform = 'translate3d(' + (cursorPosition.x - sizes.eraser / 2) + 'px,' + (cursorPosition.y - sizes.eraser / 2) + 'px,0)';
        ring.style.width = ring.style.height = sizes.eraser + 'px';
      }
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(paint);
    }

    function position(event: PointerEvent | WheelEvent): Location {
      const bounds = element.getBoundingClientRect();
      return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    }

    function point(local: Location, event: PointerEvent): Point {
      const camera = useBoard.getState().camera;
      return {
        x: (local.x - camera.x) / camera.zoom,
        y: (local.y - camera.y) / camera.zoom,
        pressure: event.pointerType === 'pen' ? clamp(event.pressure, .05, 1) : .5,
      };
    }

    function pan(dx: number, dy: number) {
      const { camera, setCamera } = useBoard.getState();
      if (dx || dy) setCamera({ ...camera, x: camera.x + dx, y: camera.y + dy });
    }

    function down(event: PointerEvent) {
      const penEraser = event.pointerType === 'pen' && (event.button === 5 || !!(event.buttons & 32));
      if (!penEraser && event.button !== 0 && event.button !== 1) return;
      const state = useBoard.getState();
      if (state.clearPrompt) return;
      const local = position(event);
      cursorPosition = local;
      hovering = event.pointerType !== 'touch';
      if (event.pointerType === 'touch') {
        if (gesture && !touches.size) return;
        touches.set(event.pointerId, local);
        element.setPointerCapture(event.pointerId);
        if (touches.size > 1) {
          gesture = null;
          touchNavigation = true;
          schedule();
          return;
        }
      }
      if (event.pointerType === 'pen' && touches.size) {
        gesture = null;
        touches.clear();
        touchNavigation = false;
      }
      if (gesture) return;
      event.preventDefault();
      element.focus({ preventScroll: true });
      element.setPointerCapture(event.pointerId);
      if (space || event.button === 1 || state.tool === 'hand') {
        gesture = { kind: 'pan', id: event.pointerId, position: local };
      } else if (penEraser || state.tool === 'eraser') {
        const p = point(local, event);
        const radius = state.sizes.eraser / 2 / state.camera.zoom;
        gesture = { kind: 'erase', id: event.pointerId, point: p, radius, result: eraseSweep(state.strokes, p, p, radius) };
      } else {
        const tool = state.tool;
        gesture = { kind: 'ink', id: event.pointerId, stroke: {
          id: crypto.randomUUID(), tool, opacity: tool === 'highlighter' ? useSettings.getState().prefs.opacity / 100 : undefined, color: state.colors[tool], width: state.sizes[tool], points: [point(local, event)],
        } };
      }
      schedule();
    }

    function move(event: PointerEvent) {
      const local = position(event);
      if (event.pointerType !== 'touch') {
        const inside = local.x >= 0 && local.y >= 0 && local.x < element.clientWidth && local.y < element.clientHeight;
        hovering = inside;
        cursorPosition = local;
      }
      if (touches.has(event.pointerId)) {
        const before = Array.from(touches.values()).slice(0, 2);
        touches.set(event.pointerId, local);
        if (touchNavigation) {
          const after = Array.from(touches.values()).slice(0, 2);
          if (before.length === 2 && after.length === 2) {
            const oldCenter = midpoint(before[0], before[1]);
            const newCenter = midpoint(after[0], after[1]);
            const beforeDistance = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y);
            const afterDistance = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
            const { camera, setCamera } = useBoard.getState();
            const next = zoomAt(camera, camera.zoom * afterDistance / Math.max(1, beforeDistance), oldCenter.x, oldCenter.y);
            setCamera({ ...next, x: next.x + newCenter.x - oldCenter.x, y: next.y + newCenter.y - oldCenter.y });
          } else if (before.length === 1) {
            pan(local.x - before[0].x, local.y - before[0].y);
          }
          schedule();
          return;
        }
      }
      if (gesture?.id !== event.pointerId) {
        if (useBoard.getState().tool === 'eraser') schedule();
        return;
      }
      if (gesture.kind === 'pan') {
        pan(local.x - gesture.position.x, local.y - gesture.position.y);
        gesture.position = local;
      } else {
        const batch = event.getCoalescedEvents?.();
        const extended = batch?.length ? batch : [event];
        const bounds = element.getBoundingClientRect();
        for (const sample of extended) {
          const next = point({ x: sample.clientX - bounds.left, y: sample.clientY - bounds.top }, sample);
          if (gesture.kind === 'ink') {
            const points = gesture.stroke.points;
            const last = points[points.length - 1];
            if (Math.hypot(last.x - next.x, last.y - next.y) >= .15) points.push(next);
          } else {
            gesture.result = eraseSweep(gesture.result, gesture.point, next, gesture.radius);
            gesture.point = next;
          }
        }
      }
      schedule();
    }

    function end(event: PointerEvent) {
      // A normal release includes its final location. A canceled pointer discards
      // the in-progress edit and restores the last committed board.
      const canceled = event.type !== 'pointerup';
      if (gesture?.id === event.pointerId) {
        if (!canceled && gesture.kind === 'ink') {
          const last = gesture.stroke.points.at(-1)!;
          const next = point(position(event), event);
          if (event.pointerType === 'pen') next.pressure = last.pressure;
          if (Math.hypot(last.x - next.x, last.y - next.y) >= .15) gesture.stroke.points.push(next);
        }
        if (!canceled && gesture.kind === 'erase') move(event);
        const finished = gesture;
        gesture = null;
        if (!canceled) {
          const state = useBoard.getState();
          if (finished.kind === 'ink') state.commit([...state.strokes, finished.stroke]);
          if (finished.kind === 'erase') state.commit(finished.result);
        }
      }
      touches.delete(event.pointerId);
      if (!touches.size) touchNavigation = false;
      schedule();
    }

    function wheel(event: WheelEvent) {
      event.preventDefault();
      const state = useBoard.getState();
      if (state.clearPrompt || gesture || touchNavigation) return;
      const local = position(event);
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
      state.setCamera(zoomAt(state.camera, state.camera.zoom * Math.exp(-event.deltaY * scale * .0025), local.x, local.y));
    }

    function keydown(event: KeyboardEvent) {
      if (event.target instanceof HTMLElement && !!event.target.closest('input, textarea, select, [contenteditable], dialog') || useBoard.getState().clearPrompt || gesture || touchNavigation) return;
      const key = event.key.toLowerCase();
      const state = useBoard.getState();
      if (event.code === 'Space' && (!interactive(event.target) || (event.target instanceof HTMLElement && !!event.target.closest('header button'))) && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        space = true;
        schedule();
      } else if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y')) {
        event.preventDefault();
        if (key === 'y' || event.shiftKey) state.redo();
        else state.undo();
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        if (key === 'm') state.setTool('marker');
        if (key === 'h') state.setTool('highlighter');
        if (key === 'e') state.setTool('eraser');
      }
    }

    function releaseSpace(event?: KeyboardEvent) {
      if (event && event.code !== 'Space') return;
      space = false;
      schedule();
    }

    const observer = new ResizeObserver(layout);
    observer.observe(element);
    layout();
    const unsubscribe = useBoard.subscribe((state, previous) => {
      if (state.strokes !== previous.strokes && gesture) {
        gesture = null;
      }
      schedule();
    });
    dark.addEventListener('change', () => { previousCamera = undefined; schedule(); }, options);
    element.addEventListener('pointerdown', down, options);
    element.addEventListener('pointermove', move, options);
    element.addEventListener('pointerup', end, options);
    element.addEventListener('pointercancel', end, options);
    element.addEventListener('lostpointercapture', end, options);
    element.addEventListener('pointerleave', () => { hovering = false; schedule(); }, options);
    element.addEventListener('wheel', wheel, { ...options, passive: false });
    element.addEventListener('contextmenu', event => event.preventDefault(), options);
    window.addEventListener('resize', layout, options);
    window.addEventListener('keydown', keydown, options);
    window.addEventListener('keyup', releaseSpace, options);
    window.addEventListener('blur', () => releaseSpace(), options);

    return () => {
      listeners.abort();
      unsubscribe();
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return { area, cursor };
}
