/**
 * A permanent as it is NOW, against the printed card, with what causes each difference (613: the
 * layers): its name, types and subtypes, colours, "loses all abilities"; goad and "can't attack /
 * block" from another permanent's static ability (701.15, 508.1c); whose it is when someone else
 * controls it for good; and who made a token.
 *
 * Each line names its sources (a tap on one opens it): "Forest in addition · from Yavimaya",
 * "Can't attack · from Pacifism". Pure: reads the engine's layered result (computeChars) and walks the
 * same effects and statics to name the causes. Face-down permanents are 2/2s with no name (708.2):
 * nothing about their printed card is said here.
 */
import type { SeatId, TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import type { StaticEffect } from '@/rules/behaviour/types';
import { computeChars } from '@/rules/engine/characteristics';
import { activeStatics, covers } from '@/rules/engine/statics';
import type { Continuous } from '@/rules/state/overlay';

import { MANA_GLYPHS } from './manaGlyphs';
import type { PtEngine } from './pt';
import { tw } from './words';

export interface LineSource { name: string; iid?: string }
export interface SourcedLine {
  key: string;
  /** The words, glyph first when there is one ("⟐ Colours: blue"). */
  text: string;
  sources: LineSource[];
}

const COLOUR_WORD: Record<string, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
const words = (typeLine: string) => typeLine.replace(/—|-/g, ' ').split(/\s+/).filter(Boolean);
const colourWords = (cs: string[]) => (cs.length ? cs.map((c) => tw(`layeredColour.${COLOUR_WORD[c] ?? 'colourless'}`)).join(', ') : tw('layeredColour.colourless'));
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** "Forest in addition · no longer a Bear": what was added and taken, in a few words. */
function typeChange(now: string, printed: string): string {
  const n = words(now), p = words(printed);
  const added = n.filter((w) => !p.includes(w));
  const gone = p.filter((w) => !n.includes(w));
  return [added.length ? tw('layered.added', { list: added.join(' ') }) : '', gone.length ? tw('layered.gone', { list: gone.join(' ') }) : ''].filter(Boolean).join(' · ');
}

export function layeredLines(state: TableState, iid: string, engine: PtEngine | undefined, viewer: SeatId = 0): SourcedLine[] {
  const card = state.cards[iid];
  if (!card || !state.players.some((p) => p.zones.battlefield.includes(iid))) return [];
  const out: SourcedLine[] = [];
  const nameOf = (x: string | null | undefined) => (x && state.cards[x] ? (state.cards[x].faceDown && state.cards[x].controller !== viewer ? tw('linked.faceDownPermanent') : shownDef(state, state.cards[x])?.name ?? tw('status.aCard')) : undefined);
  const src = (x: string | null | undefined, fallback?: string): LineSource[] => { const n = nameOf(x) ?? fallback; return n ? [{ name: n, ...(x && state.cards[x] ? { iid: x } : {}) }] : []; };
  const uniq = (list: LineSource[]) => list.filter((s, k) => list.findIndex((t) => t.name === s.name && t.iid === s.iid) === k);

  // S-16: someone else's permanent, controlled for good by another player (a temporary control effect has its own chip).
  if (card.owner !== card.controller) out.push({ key: 'owner', text: tw('layered.ownedBy', { name: card.owner === viewer ? tw('status.you') : state.players[card.owner]?.name ?? tw('status.aPlayer') }), sources: [] });
  // H-14: who made a token (a linked token says so already, "Made by").
  const def = state.defs[card.defId];
  if (card.isToken && def?.madeBy && !card.chosen?.createdWith) out.push({ key: 'madeBy', text: tw('status.madeBy', { name: def.madeBy }), sources: [] });

  if (!engine || card.faceDown) return out;
  const view = { table: state, overlay: engine.overlay };
  const now = computeChars(view, engine.behaviourOf).of(iid);
  if (!now) return out;
  const shown = shownDef(state, card);
  const face = shown?.faces?.[card.faceIndex];
  const printedLine = face?.typeLine ?? shown?.typeLine ?? '';
  const printedName = face?.name ?? shown?.name ?? '';
  const printedColours = (shown?.colors ?? []).filter((c) => COLOUR_WORD[c]);

  // What changes it, from one-shot effects (611.2) and from static abilities (611.3) that cover it.
  const effects = ((engine.overlay.effects ?? []) as Continuous[]).filter((e) => e.iid === iid);
  const statics = activeStatics(view, engine.behaviourOf).filter((s) => s.certain && 'what' in s.effect && covers((s.effect as { what?: never }).what, now, s) === true);
  const by = (pick: (e: Continuous) => boolean, pickStatic: (s: StaticEffect) => boolean): LineSource[] => uniq([
    ...effects.filter(pick).flatMap((e) => src(e.source, tw('layered.anEffect'))),
    ...statics.filter((s) => pickStatic(s.effect)).flatMap((s) => (s.fromEffect ? [{ name: s.sourceName ?? tw('layered.anEffect') }] : src(s.sourceIid))),
  ]);

  if (now.name && now.name !== printedName) {
    out.push({ key: 'name', text: tw('layered.named', { name: now.name, printed: printedName }), sources: by((e) => e.kind === 'becomes' && !!e.name, (s) => s.kind === 'animate' && !!s.name) });
  }
  if (printedLine && !sameSet(words(now.typeLine), words(printedLine))) {
    out.push({ key: 'types', text: `${tw('layered.typesNow', { line: now.typeLine })} · ${typeChange(now.typeLine, printedLine)}`, sources: by((e) => e.kind === 'becomes' && !!(e.addTypes || e.setTypes || e.addSubtypes || e.setSubtypes || e.setSupertypes), (s) => s.kind === 'add_types' || (s.kind === 'animate' && !!(s.addTypes || s.addSubtypes || s.setTypes || s.setSubtypes || s.removeTypes))) });
  }
  const nowColours = now.colors.filter((c) => COLOUR_WORD[c]);
  if (!sameSet(nowColours, printedColours)) {
    const glyph = MANA_GLYPHS[(nowColours[0] ?? 'c').toLowerCase()] ?? '';
    out.push({ key: 'colours', text: `${glyph}${tw('layered.colours', { now: colourWords(nowColours), printed: colourWords(printedColours) })}`, sources: by((e) => e.kind === 'becomes' && !!(e.colors || e.addColors), (s) => s.kind === 'animate' && !!s.colors) });
  }
  if (now.noAbilities) {
    out.push({ key: 'noAbilities', text: tw('layered.noAbilities'), sources: by((e) => (e.kind === 'becomes' && !!e.loseAbilities) || (e.kind === 'grant' && !!e.removeAll), (s) => (s.kind === 'grant_all' && !!s.removeAll) || (s.kind === 'animate' && !!(s as { loseAbilities?: boolean }).loseAbilities) || (s.kind === 'animate' && !!s.setSubtypes)) });
  }
  // S-17: goaded by another permanent's static (an Aura: "enchanted creature is goaded"), and "can't attack / block".
  const goads = statics.filter((s) => s.effect.kind === 'goaded');
  if (goads.length && !card.goadedBy?.length) out.push({ key: 'goaded', text: tw('layered.goaded'), sources: uniq(goads.flatMap((s) => src(s.sourceIid))) });
  const CANT = ['attack', 'block', 'untap', 'activate_abilities', 'be_blocked', 'attack_you', 'be_sacrificed', 'be_targeted', 'be_regenerated', 'assign_combat_damage'];
  for (const s of statics) {
    const e = s.effect;
    // "Can't be blocked except by creatures with haste" (an activated Gingerbrute): the exception said with it.
    const except = e.kind === 'cant' && e.action === 'be_blocked' && e.by && !e.whom ? e.by.lacksKeyword : undefined;
    if (e.kind !== 'cant' || !e.what || !CANT.includes(e.action) || (e.by && !except) || e.whom) continue;
    // Its own words about itself ("This creature can't block") are printed on it: only another permanent's rule is news.
    if (!s.fromEffect && s.sourceIid === iid) continue;
    out.push({ key: `cant:${e.action}:${s.sourceIid}`, text: except ? tw('layeredCant.be_blocked_except', { keyword: except }) : tw(`layeredCant.${e.action}`), sources: s.fromEffect ? [{ name: s.sourceName ?? tw('layered.anEffect') }] : src(s.sourceIid) });
  }
  return out;
}

/** One line as text, its sources after "from": for lists that can't be tapped (CardPeek). */
export function sourcedText(l: SourcedLine): string {
  return l.sources.length ? `${l.text} · ${tw('status.from', { name: l.sources.map((s) => s.name).join(', ') })}` : l.text;
}
