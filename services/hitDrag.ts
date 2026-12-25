/** Drag a hit from one player's frame to another's: the pure parts. */
export type Rect = { x: number; y: number; w: number; h: number };

export type HitPlayer = {
  id: string;
  name: string;
  life: number;
  /** Degrees the player reads the screen at; the pad turns to the attacker. */
  rotation: number;
  commanders: { id: string; name: string }[];
  /** Commander damage taken so far, by commander. */
  commanderDamage: Record<string, number>;
};

/** The frame under a point, or null. The attacker's own and dead players' frames are no target. */
export function targetAt(
  rects: ReadonlyMap<string, Rect>,
  point: { x: number; y: number },
  attackerId: string,
  deadIds: ReadonlySet<string>,
): string | null {
  for (const [id, r] of rects) {
    if (point.x < r.x || point.y < r.y || point.x > r.x + r.w || point.y > r.y + r.h) continue;
    return id === attackerId || deadIds.has(id) ? null : id;
  }
  return null;
}

/** Add a typed digit to an amount, up to 999. */
export function typeDigit(amount: number, digit: number): number {
  const next = amount * 10 + digit;
  return next > 999 ? amount : next;
}

/** "Krenko, Mob Boss" → "Krenko". */
export const shortName = (name: string) => name.split(/,| \/\/ /)[0].trim();

/** A curved arrow from `a` to `b`: the line's path and the head's. */
export function arrowPaths(a: { x: number; y: number }, b: { x: number; y: number }, head = 26) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  // Bend to one side, by a sixth of the length.
  const c = { x: (a.x + b.x) / 2 - dy / 6, y: (a.y + b.y) / 2 + dx / 6 };
  const tx = b.x - c.x;
  const ty = b.y - c.y;
  const tl = Math.hypot(tx, ty) || 1;
  const u = { x: tx / tl, y: ty / tl };
  const size = Math.min(head, len / 2);
  const base = { x: b.x - u.x * size, y: b.y - u.y * size };
  const half = size * 0.55;
  return {
    line: `M ${a.x} ${a.y} Q ${c.x} ${c.y} ${base.x} ${base.y}`,
    head: `M ${b.x} ${b.y} L ${base.x - u.y * half} ${base.y + u.x * half} L ${base.x + u.y * half} ${base.y - u.x * half} Z`,
  };
}
