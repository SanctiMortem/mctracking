/**
 * Printed values a saved table may lack (games saved before the card data carried them): power,
 * toughness, loyalty, mana cost and each face's own. Filled from the same cards as the deck loads
 * them now; nothing a card already has is changed, and cards not in `fresh` are left alone.
 */
import type { CardDef, TableState } from './types';

const KEYS = ['power', 'toughness', 'loyalty', 'manaCost'] as const;

export function withPrintedValues(state: TableState, fresh: CardDef[]): TableState {
  const by = new Map(fresh.map((d) => [d.id, d]));
  let changed = false;
  const defs: Record<string, CardDef> = {};
  for (const [id, d] of Object.entries(state.defs)) {
    const f = by.get(id);
    if (!f) { defs[id] = d; continue; }
    const next: CardDef = { ...d };
    for (const k of KEYS) if ((next[k] === undefined || next[k] === null) && f[k] !== undefined && f[k] !== null) { (next as unknown as Record<string, unknown>)[k] = f[k]; changed = true; }
    if (d.faces && f.faces && d.faces.length === f.faces.length) {
      next.faces = d.faces.map((face, i) => {
        const ff = f.faces![i] as unknown as Record<string, unknown>;
        const out = { ...face } as unknown as Record<string, unknown>;
        for (const k of KEYS) if ((out[k] === undefined || out[k] === null) && ff[k] !== undefined && ff[k] !== null) { out[k] = ff[k]; changed = true; }
        return out as unknown as typeof face;
      });
    }
    defs[id] = next;
  }
  return changed ? { ...state, defs } : state;
}
