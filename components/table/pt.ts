/**
 * A permanent's power/toughness as the board shows it: one total, and on request the steps that
 * made it ("printed 1/1", "+2/+2 from 2 +1/+1 counters", "+1/+1 from Glorious Anthem", "= 4/4").
 * With the rules engine on it's the layer-7 result (rules/engine/characteristics.ts); off, it's
 * the printed P/T plus +1/+1 and -1/-1 counters.
 */
import { shownDef } from '@/game/faceDown';
import type { CardDef, CardInstance, TableState } from '@/game';
import { computeChars, type PtStep } from '@/rules/engine/characteristics';
import type { BehaviourOf } from '@/rules/engine/run';
import type { RulesOverlay } from '@/rules/state/overlay';

import type { TableColors } from './Sheet';
import { counterWords, sourceWords, untilWords } from './stateWords';
import { tw } from './words';

export interface PtView {
  power: number;
  toughness: number;
  /** Compared with the printed values: 'up' / 'down' / 'mixed' / 'same'. */
  tone: 'up' | 'down' | 'mixed' | 'same';
  /** Damage marked this turn (engine on). */
  damage: number;
  lines: string[];
}

/**
 * The numbers as they are drawn, wherever a creature's numbers are (the owner, 2026-12-29: "a 3/3 that takes 2 is 3/1, on
 * red"): what is left of its toughness, the very sum lethal damage is judged by (704.5g: damage marked this turn against
 * its toughness now). Never below 0 for damage. The marked damage is the engine's own, and goes when the engine takes it away.
 */
type Drawn = Pick<PtView, 'power' | 'toughness' | 'damage'>;
export const ptText = (p: Drawn): string => `${p.power}/${p.damage > 0 ? Math.max(0, p.toughness - p.damage) : p.toughness}`;
/** Damage wins the colour: a pumped creature that was hurt is on red too. */
export const ptTone = (p: Pick<PtView, 'tone' | 'damage'>): PtView['tone'] => (p.damage > 0 ? 'down' : p.tone);
/** The box they stand on, the same wherever they are drawn: red for lower than printed or hurt, green for higher, gold for one of each; null, the place's own. */
export const ptBox = (T: Pick<TableColors, 'online' | 'danger' | 'accent'>, p: Pick<PtView, 'tone' | 'damage'>): { backgroundColor: string } | null => {
  const tone = ptTone(p);
  return tone === 'same' ? null : { backgroundColor: tone === 'up' ? T.online : tone === 'down' ? T.danger : T.accent };
};
/** Read aloud: "3/1, 2 damage marked this turn". */
export const ptSaid = (p: Drawn): string => (p.damage > 0 ? `${ptText(p)}, ${tw('st.damageMarked', { n: p.damage })}` : ptText(p));

export interface PtEngine {
  overlay: RulesOverlay;
  behaviourOf: BehaviourOf;
}

const num = (v: string | null | undefined) => (v != null && /^-?\d+$/.test(v) ? Number(v) : undefined);
const signed = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);

function lineOf(s: PtStep): string {
  switch (s.kind) {
    case 'printed': return `${tw('st.printedPt', { pt: `${s.power}/${s.toughness}` })}${s.source ? ` (${s.source === 'face down' ? tw('card.isFaceDown') : s.source})` : ''}`;
    case 'set': return `${tw('st.becomesPt', { pt: `${s.power}/${s.toughness}` })}${s.source ? ` (${sourceWords(s.source)})` : ''}`;
    case 'counters': return tw('st.ptFrom', { pt: `${signed(s.power)}/${signed(s.toughness)}`, what: counterWords(s.counters!.n, s.counters!.kind) });
    case 'modify': return `${tw('st.ptFrom', { pt: `${signed(s.power)}/${signed(s.toughness)}`, what: sourceWords(s.source ?? 'an effect') })}${s.until ? ` · ${untilWords(s.until)}` : ''}`;
  }
}

/**
 * Off the battlefield (hand, command zone, the play feed), a card's P/T is printed + its +1/+1 and
 * -1/-1 counters (Skullbriar keeps them): shown only when the counters change it.
 */
export function cardPt(def: CardDef | undefined, card: Pick<CardInstance, 'counters' | 'faceDown' | 'faceIndex'>): PtView | null {
  if (!def || card.faceDown || card.faceIndex !== 0) return null;
  const p = num(def.power), t = num(def.toughness);
  const plus = card.counters['+1/+1'] ?? 0, minus = card.counters['-1/-1'] ?? 0;
  if (p === undefined || t === undefined || plus === minus) return null;
  const d = plus - minus;
  return { power: p + d, toughness: t + d, tone: d > 0 ? 'up' : 'down', damage: 0, lines: [tw('st.printedPt', { pt: `${p}/${t}` }), tw('st.ptFrom', { pt: `${signed(d)}/${signed(d)}`, what: tw('st.countersPlain') }), `= ${p + d}/${t + d}`] };
}

export function ptOf(state: TableState, iid: string, engine?: PtEngine): PtView | null {
  const card = state.cards[iid];
  const def = card ? shownDef(state, card) : undefined;
  if (!card || !def) return null;
  let steps: PtStep[];
  let power: number | undefined, toughness: number | undefined, damage = 0;
  if (engine) {
    const c = computeChars({ table: state, overlay: engine.overlay }, engine.behaviourOf);
    const ch = c.of(iid);
    // (A Vehicle nobody crewed has none for the rules, 208.3; the board still shows the numbers in its box.)
    power = ch?.power ?? ch?.box?.power;
    toughness = ch?.toughness ?? ch?.box?.toughness;
    steps = c.ptSteps(iid);
    damage = engine.overlay.damage[iid] ?? 0;
  } else {
    const p = card.faceDown ? 2 : card.faceIndex === 0 ? num(def.power) : undefined;
    const t = card.faceDown ? 2 : card.faceIndex === 0 ? num(def.toughness) : undefined;
    if (p === undefined || t === undefined) return null;
    const plus = card.counters['+1/+1'] ?? 0, minus = card.counters['-1/-1'] ?? 0;
    power = p + plus - minus;
    toughness = t + plus - minus;
    steps = [{ kind: 'printed', power: p, toughness: t }];
    if (plus) steps.push({ kind: 'counters', power: plus, toughness: plus, counters: { kind: '+1/+1', n: plus } });
    if (minus) steps.push({ kind: 'counters', power: -minus, toughness: -minus, counters: { kind: '-1/-1', n: minus } });
  }
  if (power === undefined || toughness === undefined) return null;
  const printed = steps.find((s) => s.kind === 'printed');
  const dp = power - (printed?.power ?? power), dt = toughness - (printed?.toughness ?? toughness);
  const tone = dp > 0 || dt > 0 ? (dp < 0 || dt < 0 ? 'mixed' : 'up') : dp < 0 || dt < 0 ? 'down' : 'same';
  // (A size set twice alike, a station card's box: said once.)
  const said = steps.filter((s, k) => !(s.kind === 'set' && k > 0 && steps[k - 1].kind === 'set' && lineOf(s) === lineOf(steps[k - 1])));
  const lines = [...said.map(lineOf), `= ${power}/${toughness}`, ...(damage ? [tw('st.damageMarked', { n: damage })] : [])];
  return { power, toughness, tone, damage, lines };
}
