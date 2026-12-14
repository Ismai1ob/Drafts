export interface Point { x: number; y: number; pressure: number }
export interface Stroke { id: string; tool: 'marker' | 'highlighter'; color: string; width: number; opacity?: number; points: Point[] }
export interface Camera { x: number; y: number; zoom: number }

export const origin: Camera = { x: 0, y: 0, zoom: 1 };
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function zoomAt(camera: Camera, target: number, x: number, y: number): Camera {
  const zoom = clamp(target, .25, 4);
  const ratio = zoom / camera.zoom;
  return { x: x - (x - camera.x) * ratio, y: y - (y - camera.y) * ratio, zoom };
}

function mix(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, pressure: a.pressure + (b.pressure - a.pressure) * t };
}

function radius(stroke: Stroke, p: Point) {
  return stroke.width / 2 * (stroke.tool === 'marker' ? .4 + 1.2 * p.pressure : 1);
}

// The disks and their connecting strips have the same winding. Filling once
// keeps a translucent stroke a single painted region, even at self-crossings.
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, dark: boolean) {
  const points = stroke.points;
  if (!points.length) return;
  ctx.beginPath();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const r = radius(stroke, p);
    ctx.moveTo(p.x + r, p.y);
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.closePath();
    if (!i) continue;
    const a = points[i - 1];
    const dx = p.x - a.x, dy = p.y - a.y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    const nx = -dy / length, ny = dx / length;
    const previousRadius = radius(stroke, a);
    ctx.moveTo(a.x + nx * previousRadius, a.y + ny * previousRadius);
    ctx.lineTo(a.x - nx * previousRadius, a.y - ny * previousRadius);
    ctx.lineTo(p.x - nx * r, p.y - ny * r);
    ctx.lineTo(p.x + nx * r, p.y + ny * r);
    ctx.closePath();
  }
  ctx.fillStyle = dark && stroke.color === '#17181c' ? '#f3f5ff' : stroke.color;
  ctx.globalAlpha = stroke.tool === 'highlighter' ? (stroke.opacity ?? .35) : 1;
  ctx.fill();
  ctx.globalAlpha = 1;
}

export interface Bounds { left: number; top: number; right: number; bottom: number }

const strokeBounds = new WeakMap<Stroke, Bounds>();

export function boundsOf(stroke: Stroke): Bounds {
  const cached = strokeBounds.get(stroke);
  if (cached) return cached;
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const point of stroke.points) {
    const r = radius(stroke, point);
    bounds.left = Math.min(bounds.left, point.x - r);
    bounds.top = Math.min(bounds.top, point.y - r);
    bounds.right = Math.max(bounds.right, point.x + r);
    bounds.bottom = Math.max(bounds.bottom, point.y + r);
  }
  strokeBounds.set(stroke, bounds);
  return bounds;
}

export function intersects(a: Bounds, b: Bounds) {
  return a.right >= b.left && a.left <= b.right && a.bottom >= b.top && a.top <= b.bottom;
}


type Interval = [number, number];
const epsilon = 1e-7;

function disk(a: Point, b: Point, center: Point, r: number): Interval[] {
  const dx = b.x - a.x, dy = b.y - a.y;
  const vx = a.x - center.x, vy = a.y - center.y;
  const d = dx * dx + dy * dy;
  const c = vx * vx + vy * vy - r * r;
  if (d < epsilon) return c <= 0 ? [[0, 1]] : [];
  const p = vx * dx + vy * dy;
  const discriminant = p * p - d * c;
  if (discriminant <= 0) return [];
  const root = Math.sqrt(discriminant);
  const low = Math.max(0, (-p - root) / d);
  const high = Math.min(1, (-p + root) / d);
  return high > low ? [[low, high]] : [];
}

function band(value: number, delta: number, min: number, max: number): Interval {
  if (Math.abs(delta) < epsilon) return value >= min && value <= max ? [0, 1] : [1, 0];
  const t0 = (min - value) / delta, t1 = (max - value) / delta;
  return [Math.max(0, Math.min(t0, t1)), Math.min(1, Math.max(t0, t1))];
}

function cut(a: Point, b: Point, from: Point, to: Point, r: number): Interval[] {
  if (Math.max(a.x, b.x) < Math.min(from.x, to.x) - r ||
      Math.min(a.x, b.x) > Math.max(from.x, to.x) + r ||
      Math.max(a.y, b.y) < Math.min(from.y, to.y) - r ||
      Math.min(a.y, b.y) > Math.max(from.y, to.y) + r) return [];
  const ex = to.x - from.x, ey = to.y - from.y;
  const length = Math.hypot(ex, ey);
  if (length < epsilon) return disk(a, b, from, r);
  const ux = ex / length, uy = ey / length;
  const ax = a.x - from.x, ay = a.y - from.y;
  const dx = b.x - a.x, dy = b.y - a.y;
  const along = band(ax * ux + ay * uy, dx * ux + dy * uy, 0, length);
  const across = band(-ax * uy + ay * ux, -dx * uy + dy * ux, -r, r);
  const middle: Interval = [Math.max(along[0], across[0]), Math.min(along[1], across[1])];
  const parts = [...disk(a, b, from, r), ...disk(a, b, to, r)];
  if (middle[1] > middle[0]) parts.push(middle);
  if (!parts.length) return [];
  // The swept circle is convex, so these intervals form one contiguous cut.
  return [[Math.min(...parts.map(p => p[0])), Math.max(...parts.map(p => p[1]))]];
}

function eraseStroke(stroke: Stroke, from: Point, to: Point, eraserRadius: number): Stroke[] | null {
  const points = stroke.points;
  if (points.length === 1) {
    return cut(points[0], points[0], from, to, eraserRadius + radius(stroke, points[0])).length ? [] : null;
  }
  let changed = false;
  const fragments: Point[][] = [];
  let fragment = points.length ? [points[0]] : [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const result = cut(a, b, from, to, eraserRadius + Math.max(radius(stroke, a), radius(stroke, b)));
    if (!result.length) {
      if (!fragment.length) fragment.push(a);
      fragment.push(b);
      continue;
    }
    changed = true;
    const [low, high] = result[0];
    if (low > epsilon) {
      if (!fragment.length) fragment.push(a);
      fragment.push(mix(a, b, low));
      fragments.push(fragment);
    } else if (fragment.length > 1) {
      fragments.push(fragment);
    }
    fragment = high < 1 - epsilon ? [mix(a, b, high), b] : [];
  }
  if (fragment.length > 1) fragments.push(fragment);
  return changed ? fragments.map((points, index) => ({ ...stroke, points, id: index === 0 ? stroke.id : crypto.randomUUID() })) : null;
}

export function eraseSweep(strokes: Stroke[], from: Point, to: Point, sweepRadius: number): Stroke[] {
  let changed = false;
  const area = {
    left: Math.min(from.x, to.x) - sweepRadius,
    top: Math.min(from.y, to.y) - sweepRadius,
    right: Math.max(from.x, to.x) + sweepRadius,
    bottom: Math.max(from.y, to.y) + sweepRadius,
  };
  const result = strokes.flatMap(stroke => {
    if (!intersects(boundsOf(stroke), area)) return [stroke];
    const fragments = eraseStroke(stroke, from, to, sweepRadius);
    if (fragments === null) return [stroke];
    changed = true;
    return fragments;
  });
  return changed ? result : strokes;
}
