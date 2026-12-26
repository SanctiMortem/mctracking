/**
 * Virtual table — mana kept apart from the floating pool (106.6, `RulesSnapshot.tied`): mana that
 * may be spent only on certain things, that gives the spell it pays for something, or that stays
 * as steps end. A short plain label for each, for the pips beside the pool and the pay sheet.
 */
import type { TableState } from '@/game';
import { viewerName } from '@/game/faceDown';
import type { ObjectSpec } from '@/rules/behaviour/types';
import { MANA_KEYS, poolOf, type ManaKey, type ManaPool, type TiedMana } from '@/rules/engine/mana';
import type { BehaviourOf } from '@/rules/engine/run';
import { liveStatics } from '@/rules/engine/statics';
import type { RulesOverlay } from '@/rules/state/overlay';

import { specEs } from './askSpanish';
import { untilWords } from './stateWords';
import { spanish, tw } from './words';

/** What it is only for, in Spanish, from its data; the engine's English words when some of it has none. */
function onlyWords(t: Pick<TiedMana, 'only' | 'spendOn' | 'spendOnly' | 'faceUp'>): string {
  if (!spanish() || t.spendOnly || !t.spendOn?.length) return t.only ?? '';
  const each = (t.spendOn as ObjectSpec[]).map((s) => {
    const what = specEs({ ...s, ...(s.noun === 'ability' ? { noun: undefined } : {}), quantifier: 'any_number', zone: undefined }, true, true);
    return what && s.noun === 'ability' ? tw('st2.abilitiesOf', { what }) : what;
  });
  return each.every(Boolean) ? [...new Set([...each, ...(t.faceUp ? [tw('st2.faceUp')] : [])])].join(` ${tw('st2.or')} `) : t.only ?? '';
}

/** "only for Dragon spells · stays until end of turn": what is special about this mana, in a few words. */
export function tiedLabel(t: Pick<TiedMana, 'only' | 'spendOnly' | 'spendOn' | 'grantsSpell' | 'persists' | 'onSpent' | 'faceUp'>): string {
  const parts = [
    t.spendOnly ? tw('mana.onlyTo', { what: t.spendOnly }) : t.only ? tw('mana.onlyFor', { what: onlyWords(t) }) : t.spendOn ? tw('mana.onlySome') : '',
    t.grantsSpell?.cantBeCountered ? tw('mana.cantBeCountered') : '',
    t.grantsSpell?.keywords?.length ? tw('mana.gives', { what: t.grantsSpell.keywords.join(', ') }) : '',
    t.onSpent ? tw('mana.onSpent') : '',
    t.persists ? (t.persists === 'end_of_turn' ? tw('mana.staysTurn') : tw('mana.stays', { what: untilWords(t.persists) })) : '',
  ].filter(Boolean);
  return parts.join(' · ') || tw('mana.keptApart');
}

/**
 * What happens to a seat's floating mana as this step ends (106.4): lost, unless a card on the table keeps it ("you don't
 * lose unspent green mana …"). `kept`: the part that stays; `text`: the same in words, with the card that says so.
 */
export function poolStays(state: TableState, snap: { pool?: Record<string, ManaPool>; overlay: RulesOverlay } | null | undefined, behaviourOf: BehaviourOf | undefined, seat: number): { kept: 'all' | 'some' | 'none'; text: string } | null {
  const pool = poolOf(snap, seat);
  const has = MANA_KEYS.filter((k) => (pool?.[k] ?? 0) > 0);
  if (!snap || !has.length) return null;
  const rules = behaviourOf ? liveStatics({ table: state, overlay: snap.overlay }, behaviourOf).flatMap((s) => (s.effect.kind === 'keep_mana' && (s.effect.who === 'you' ? s.controller === seat : s.effect.who === 'each_player' || (s.effect.who === 'each_opponent' && s.controller !== seat)) ? [{ e: s.effect, name: state.cards[s.sourceIid] ? viewerName(state, s.sourceIid) : s.sourceName ?? '' }] : [])) : [];
  const ruleOf = (k: ManaKey) => rules.find((r) => !r.e.only || r.e.only.includes(`{${k}}`));
  const stays = has.filter((k) => !!ruleOf(k));
  if (!stays.length) return { kept: 'none', text: tw('st2.empties') };
  const r = ruleOf(stays[0])!;
  const all = stays.length === has.length;
  const text = [all ? tw('st2.kept') : tw('st2.keptSome', { what: stays.map((k) => `{${k}}`).join('') }), r.e.becomes ? tw('st2.becomes', { what: r.e.becomes }) : ''].filter(Boolean).join(', ');
  return { kept: all ? 'all' : 'some', text: r.name ? `${text} (${r.name})` : text };
}

/** The tied mana of a seat (none on an old saved game). */
export function tiedOf(snap: { tied?: Record<string, TiedMana[]> } | null | undefined, seat: number): TiedMana[] {
  const list = snap?.tied?.[String(seat)];
  return Array.isArray(list) ? list.filter((t) => t && t.mana) : [];
}
