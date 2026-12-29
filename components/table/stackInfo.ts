/**
 * What every phone needs to know about an item on the stack to decide how to respond (council audit
 * 2026-12-22, A-02 / A-18 / A-10): how a spell was cast (X, kicked, the alternative cost, the zone it came
 * from, for free), the modes chosen (700.2, in the card's own words), the card that gave an ability to
 * its source (613.1f) with that ability's words, and why an item left the stack (who countered it, why
 * it fizzled). Pure: the line above the buttons, the stack list and the card peek all read it.
 *
 * Read defensively: the engine keeps `cast` and `modes` on the item; any of `x`, `kicked`, `alt`, `from`
 * found on the item itself is read too, so a later engine change that keeps them there shows up here.
 */
import type { SeatId, TableState } from '@/game';
import { viewerName } from '@/game/faceDown';
import type { Effect } from '@/rules/behaviour/types';
import type { BehaviourOf } from '@/rules/engine/run';
import { modeWords, type RulesSnapshot } from '@/rules/engine/live';
import { charsFor } from '@/rules/engine/characteristics';
import { liveStatics, covers } from '@/rules/engine/statics';
import { effectWords } from '@/rules/stack/words';
import type { StackItem } from '@/rules/stack/stack';
import { MANA_GLYPHS } from './manaGlyphs';
import { spanish, tw } from './words';

/** One fact about the item, as a small chip: a Mana-font glyph where the font has one, and its words. */
export interface StackChip { key: string; glyph?: string; text: string }

export interface StackInfo {
  chips: StackChip[];
  /** The chosen modes, each in the card's words (its bullet line) or in a few words. */
  modes: string[];
  /** The card that gave the source this ability, by name, when it was given. */
  grantedBy: string | null;
  /** The ability's words when the source's own text doesn't have them (a given ability). */
  words: string | null;
}

type Loose = StackItem & { x?: number; kicked?: number | boolean; alt?: string; from?: string };

const ZONE: Record<string, string> = { graveyard: 'graveyard', exile: 'exile', command: 'command', library: 'library', battlefield: 'battlefield' };

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The chips for how it was cast. */
export function castChips(item: StackItem): StackChip[] {
  const it = item as Loose;
  const c = item.cast ?? {};
  const out: StackChip[] = [];
  const x = c.x ?? it.x;
  if (x !== undefined && x !== null) out.push({ key: 'x', glyph: MANA_GLYPHS.x, text: tw('stackInfo.x', { n: x }) });
  const kickedRaw = c.kicked ?? it.kicked;
  const kicked = typeof kickedRaw === 'boolean' ? (kickedRaw ? 1 : 0) : kickedRaw ?? 0;
  if (kicked > 0) out.push({ key: 'kicked', glyph: MANA_GLYPHS['ability-kicker'], text: kicked > 1 ? tw('stackInfo.kickedN', { n: kicked }) : tw('stackInfo.kicked') });
  const alt = c.alt ?? it.alt;
  if (alt) {
    const key = `stackInfo.alt.${alt}`;
    const words = tw(key);
    out.push({ key: 'alt', glyph: MANA_GLYPHS[`ability-${alt}`], text: words === key ? titleCase(alt) : words });
  }
  if (c.half === 'fuse') out.push({ key: 'fuse', glyph: MANA_GLYPHS['ability-fuse'], text: tw('stackInfo.fused') });
  if (c.faceDown) out.push({ key: 'faceDown', text: tw('stackInfo.faceDown') });
  if (c.free) out.push({ key: 'free', text: tw('stackInfo.free') });
  if (c.bargained) out.push({ key: 'bargained', glyph: MANA_GLYPHS['ability-bargain'], text: tw('stackInfo.bargained') });
  const from = c.from ?? it.from;
  if (from && from !== 'hand' && ZONE[from]) out.push({ key: 'from', text: tw(`stackInfo.from.${ZONE[from]}`) });
  if (item.copy) out.push({ key: 'copy', text: tw('stackInfo.copy') });
  return out;
}

/**
 * The def whose ability this item is: what its source is now, unless the source became (or stopped being) a copy
 * since the item went on the stack. Scion of the Ur-Dragon activated twice: once the first made it a copy of a
 * Dragon, the second is still Scion's ability (113.7a), not the Dragon's ability with the same number.
 */
export function itemDefId(state: TableState, behaviourOf: BehaviourOf, item: StackItem): string | null {
  const card = item.source.iid ? state.cards[item.source.iid] : undefined;
  if (!card) return null;
  const now = card.copyOf ?? card.defId;
  const fits = (id: string) => {
    const b = behaviourOf(id);
    if (item.source.oracleId && b?.oracleId) return b.oracleId === item.source.oracleId;
    return state.defs[id]?.name === item.source.name || (b?.faces ?? []).some((f) => f.name === item.source.name);
  };
  if (fits(now)) return now;
  for (const id of [card.defId, card.copyOf]) if (id && id !== now && fits(id)) return id;
  return now;
}

/** The ability of the record this item came from, and the face's own text. */
function recordAbility(state: TableState, behaviourOf: BehaviourOf, item: StackItem) {
  if (!item.ability || !item.source.iid) return null;
  const card = state.cards[item.source.iid];
  const id = card ? itemDefId(state, behaviourOf, item) : null;
  const b = id ? behaviourOf(id) : null;
  const face = b?.faces[item.ability.face] ?? b?.faces[0];
  if (!b || !face || !card || !id) return null;
  const def = state.defs[id];
  const text = def?.faces?.[item.ability.face]?.oracleText ?? def?.oracleText ?? null;
  return { ability: face.abilities[item.ability.index], own: face.abilities.length, text };
}

/** The chosen modes in words: the card's bullet lines when they line up, else a few words each. */
export function modeLines(state: TableState, behaviourOf: BehaviourOf, item: StackItem): string[] {
  const chosen = item.modes;
  if (!chosen?.length) return [];
  const rec = recordAbility(state, behaviourOf, item);
  const a = rec?.ability as { effects?: Effect[] } | undefined;
  const modal = a?.effects?.find((e): e is Extract<Effect, { kind: 'choose_modes' }> => e.kind === 'choose_modes');
  if (!modal) return chosen.map((m) => tw('stackInfo.mode', { n: m + 1 }));
  let words: string[];
  try { words = modeWords(rec?.text, modal.modes); } catch { words = []; }
  return chosen.map((m) => words[m] ?? tw('stackInfo.mode', { n: m + 1 }));
}

/**
 * The card that gave the item's source this ability (613.1f): the newest effect that gave it abilities, else a
 * static of another permanent that gives abilities to it ("creatures you control have '…'"). Null when it is its own.
 */
export function grantedBy(state: TableState, snap: RulesSnapshot, behaviourOf: BehaviourOf, item: StackItem): string | null {
  if (item.kind === 'spell' || !item.source.iid) return null;
  const iid = item.source.iid;
  const nameOf = (x: string) => (state.cards[x] ? viewerName(state, x) : null);
  const effects = (snap.overlay.effects ?? []).filter((e) => (e.kind === 'grant' || e.kind === 'becomes') && e.iid === iid && !!(e as { abilities?: unknown[] }).abilities?.length && e.source && e.source !== iid);
  const last = [...effects].sort((p, q) => q.seq - p.seq)[0];
  if (last?.source) return nameOf(last.source);
  try {
    const view = { table: state, overlay: snap.overlay };
    const obj = charsFor(view, behaviourOf)(iid);
    if (!obj) return null;
    const s = liveStatics(view, behaviourOf).find((st) => st.sourceIid !== iid && (st.effect.kind === 'grant_all' || st.effect.kind === 'animate') && !!(st.effect as { abilities?: unknown[] }).abilities?.length && covers((st.effect as { what?: Parameters<typeof covers>[0] }).what, obj, st) === true);
    return s ? nameOf(s.sourceIid) : null;
  } catch {
    return null;
  }
}

/** Everything above for one item. */
export function stackInfo(state: TableState, snap: RulesSnapshot, behaviourOf: BehaviourOf, item: StackItem): StackInfo {
  const rec = item.kind === 'spell' ? null : recordAbility(state, behaviourOf, item);
  // A given ability sits after the card's own in the engine's numbering: the card's text doesn't say it.
  const given = !!rec && !!item.ability && item.ability.index >= rec.own;
  const by = item.kind === 'spell' ? null : grantedBy(state, snap, behaviourOf, item);
  let words: string | null = null;
  if (given || (item.kind !== 'spell' && !rec)) {
    try { words = item.effects.map(effectWords).filter(Boolean).join(', then ') || null; } catch { words = null; }
  }
  return { chips: castChips(item), modes: modeLines(state, behaviourOf, item), grantedBy: given || by ? by : null, words };
}

/** One line for a caption ("X=7 · Kicked · from graveyard · • Draw a card"). */
export function stackInfoLine(info: StackInfo): string {
  return [...info.chips.map((c) => c.text), ...info.modes.map((m) => `• ${m}`), ...(info.grantedBy ? [tw('stackInfo.givenBy', { name: info.grantedBy })] : [])].join(' · ');
}


/** The engine's own reasons, by how they start (a rule number may follow); in English they are said as the engine wrote them. */
const REASONS: [string, string][] = [
  ['removed by hand', 'byHand'], ['no legal targets', 'noTargets'], ['no legal target', 'noTarget'], ["the engine can't resolve it", 'cantResolve'],
  ['its controller left the game', 'controllerLeft'], ['its owner left the game', 'ownerLeft'],
];
function reasonWords(reason: string): string {
  const known = spanish() ? REASONS.find(([start]) => reason.startsWith(start)) : undefined;
  return known ? tw(`stackSheet.why.${known[1]}`) : reason;
}

/** Why an item left the stack, for the history and the toast: "countered by Ana's Counterspell", "fizzled: no legal targets". */
export function leftWords(state: TableState, h: RulesSnapshot['stack']['history'][number], viewer: SeatId = 0): string {
  const who = h.by === 'engine' ? null : h.by === viewer ? tw('combat.you') : state.players[h.by]?.name ?? null;
  const w = (h as { with?: string }).with;
  switch (h.outcome) {
    case 'countered':
      return w && who ? tw('stackInfo.counteredWith', { who, name: w }) : who ? tw('stackInfo.counteredBy', { who }) : tw('stackInfo.countered');
    case 'fizzled':
      return h.reason ? tw('stackInfo.fizzledWhy', { why: reasonWords(h.reason) }) : tw('stackInfo.fizzled');
    case 'removed':
      if (h.reason === 'exiled') return w && who ? tw('stackInfo.exiledWith', { who, name: w }) : tw('stackInfo.exiled');
      return who ? tw('stackInfo.removedBy', { who, why: reasonWords(h.reason ?? '') }) : h.reason ? tw('stackInfo.removedWhy', { why: reasonWords(h.reason) }) : tw('stackInfo.removed');
    default:
      return tw('stackInfo.resolved');
  }
}

/** "→ Ana's Counterspell": a target on the stack, by its name and controller. */
export function stackTargetName(state: TableState, snap: RulesSnapshot | undefined, stackId: string, viewer: SeatId = 0): string {
  const it = snap?.stack.items.find((x) => x.id === stackId) ?? snap?.stack.history.map((h) => h.item).find((x) => x.id === stackId);
  if (!it) return tw('stackInfo.aSpell');
  const whose = it.controller === viewer ? tw('stackInfo.yourItem', { name: it.source.name }) : tw('stackInfo.theirItem', { who: state.players[it.controller]?.name ?? '', name: it.source.name });
  return it.kind === 'spell' ? whose : `${whose} (${tw('stackInfo.ability')})`;
}

/** Something on the stack as a choice: "Counterspell (spell on the stack)", and whose it is when another there has the same name. Null: not on the stack. */
export function stackChoiceName(state: TableState, snap: RulesSnapshot | undefined, id: string, viewer: SeatId = 0): string | null {
  const items = snap?.stack.items ?? [], it = items.find((x) => x.id === id);
  if (!it) return null;
  const twin = items.some((x) => x.id !== id && x.source.name === it.source.name);
  const name = !twin ? it.source.name : it.controller === viewer ? tw('stackInfo.yourItem', { name: it.source.name }) : tw('stackInfo.theirItem', { who: state.players[it.controller]?.name ?? '', name: it.source.name });
  return tw(it.kind === 'spell' ? 'choice.spellOnStack' : 'choice.abilityOnStack', { name });
}
