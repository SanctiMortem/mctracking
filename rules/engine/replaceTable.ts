/**
 * Which replacement effects (614, 615) the engine carries out: every kind of event against every form a record can
 * give a replacement, in one table. What isn't in it is left to the players, and said: `leftToPlayers` is what
 * rules/engine/unknown.ts calls the unread part of the card, and `wouldReplace` says so again when it happens.
 *
 * The tables are typed over the whole vocabulary (rules/behaviour/types.ts): a new kind of event or replacement
 * doesn't compile without a line here, and a field no line names counts as not carried out.
 */
import type { Cost, Effect, ObjectSpec, ReplacementEffect, TokenSpec, TriggerEvent } from '../behaviour/types';
import { matches, type GameEvent } from '../stack/triggers';
import { publicName } from '@/game/faceDown';
import type { BehaviourOf, EngineView } from './run';
import { standingReplacements } from './statics';

type Of<K extends ReplacementEffect['kind']> = Extract<ReplacementEffect, { kind: K }>;
type Instead = Of<'instead'>;
type On = TriggerEvent['on'];

/** What the engine reads of an event an "instead" replaces, and what else must hold; null: that event is never replaced by the engine. */
interface Read { fields: readonly string[]; optional?: true; only?: (e: Instead) => boolean }
const thisOne = (e: Instead) => 'what' in e.event && (e.event.what as { quantifier?: string } | undefined)?.quantifier === 'this';
/** A token a replacement can make by its description alone: no copy, no number worked out later, none with counters or attacking. */
export const plainToken = (t: TokenSpec): boolean => !(t.copyOf || t.sizeAmount !== undefined || t.counters?.length || t.attacking || t.power === 'X' || t.toughness === 'X');
/** "You may discard a [land card] instead. If you do, put it onto the battlefield. If you don't, put it into its owner's graveyard": what is discarded; null: another shape. */
export function discardToEnter(e: Instead): Extract<Cost, { kind: 'discard' }> | null {
  const may = e.effects.length === 1 && e.effects[0].kind === 'may' ? e.effects[0] : null;
  const pay = may?.effects.length === 1 && may.effects[0].kind === 'pay' && may.effects[0].costs.length === 1 ? may.effects[0].costs[0] : null;
  const goes = (xs: Effect[] | undefined) => (xs?.length === 1 && xs[0].kind === 'move' && (xs[0].what as ObjectSpec).quantifier === 'this' ? xs[0].to : null);
  return may && pay && pay.kind === 'discard' && pay.amount === 1 && goes(may.ifDo) === 'battlefield' && goes(may.ifNot) === 'graveyard' ? pay : null;
}
export const INSTEAD: Record<On, Read | null> = {
  // rules/engine/replace.ts
  token_created: { fields: ['who', 'what'], only: (e) => e.effects.every((y) => y.kind === 'create_token' && plainToken(y.token) && (typeof y.amount === 'number' || (typeof y.amount === 'object' && 'ref' in y.amount && y.amount.ref === 'that_much'))) },
  draws: { fields: ['who', 'exceptFirstInDrawStep'], optional: true },
  mills: { fields: ['who'], optional: true },
  gains_life: { fields: ['who'], optional: true },
  loses_life: { fields: ['who'], optional: true },
  dies: { fields: ['what'], optional: true },
  put_into_graveyard: { fields: ['what', 'from'], optional: true },
  // (A card's own "if this would enter": the general one, about other permanents, isn't done.)
  enters: { fields: ['what'], only: (e) => thisOne(e) && !!discardToEnter(e) },
  // rules/engine/restrictions.ts `actionInstead`: the same action, done some other number of times.
  keyword_action: { fields: ['name', 'who'], only: (e) => e.effects.every((y) => y.kind === 'keyword_action' && 'name' in e.event && y.name.toLowerCase() === e.event.name.toLowerCase()) },
  leaves: null, attacks: null, becomes_unblocked: null, put_into_command_zone: null, searches_library: null, mana_ability_resolves: null,
  blocks: null, becomes_blocked: null, attack_declared: null, level_reached: null, state: null, cycles: null, land_played: null,
  deals_combat_damage_to_player: null, deals_damage: null, dealt_damage: null, cast: null, step: null, landfall: null, becomes_target: null,
  becomes_tapped: null, untaps: null, tapped_for_mana: null, discards: null, destroyed: null, sacrifices: null, counter_placed: null,
  last_counter_removed: null, player_attacked: null, leaves_graveyard: null, ability_triggers: null, activates: null, chapter: null,
  turned_face_up: null, unlocked: null, mana_spent: null, any_of: null, unparsed: null,
};

/** What the engine reads of a "multiply", by what is multiplied. */
const NUMBER = ['factor', 'plus', 'round', 'who'] as const;
export const MULTIPLY: Record<Of<'multiply'>['what'], readonly string[] | null> = {
  tokens: [...NUMBER, 'filter', 'also'],
  counters: [...NUMBER, 'filter', 'counter', 'effectOnly', 'to'],
  damage: [...NUMBER, 'filter', 'source', 'to', 'noncombatOnly', 'during', 'atLeast', 'plusAmount'],
  life_gain: [...NUMBER, 'during'],
  life_loss: [...NUMBER, 'during'],
  triggers: ['factor', 'plus', 'who', 'filter', 'source', 'cause'],
  mana: ['factor', 'who', 'filter', 'source'],
  draws: null,
};

/** What happens when one of these would have changed it. */
const TOLD_BY: Partial<Record<Of<'multiply'>['what'], GameEvent['kind']>> = { tokens: 'token_created', counters: 'counter_placed', damage: 'damage', life_gain: 'life', life_loss: 'life', mana: 'mana_ability', draws: 'draws' };

const said = (o: object, skip: string[]) => Object.entries(o).flatMap(([k, v]) => (v === undefined || v === false || skip.includes(k) ? [] : [k]));

/** Does the engine ask this effect's "as long as …" (`condition` of the ability)? Not of a card's own as it enters, nor of "triggers an additional time". */
const asksCondition = (e: ReplacementEffect) => (e.kind === 'instead' ? !('on' in e.event && e.event.on === 'enters') : e.kind === 'multiply' ? e.what !== 'triggers' : e.kind === 'prevent');

/** What of this replacement effect the engine doesn't carry out, in a few words for the players; null when it does it all. `conditional`: its ability has a `condition`. */
export function leftToPlayers(e: ReplacementEffect, conditional = false): string | null {
  if (conditional && !asksCondition(e)) return `a replacement effect that applies only sometimes (${e.kind.replace(/_/g, ' ')})`;
  switch (e.kind) {
    case 'unparsed': return e.text;
    case 'instead': {
      if (!('on' in e.event)) return `what happens instead, if ${e.event.would.replace(/_/g, ' ')}`;
      const what = `what happens instead of "${e.event.on.replace(/_/g, ' ')}"`;
      const read = INSTEAD[e.event.on];
      return !read || (read.only && !read.only(e)) || (e.optional && !read.optional) || said(e.event, ['on', ...read.fields]).length ? what : null;
    }
    case 'multiply': {
      const what = `it changes ${e.what.replace(/_/g, ' ')}`, read = MULTIPLY[e.what];
      if (!read || said(e, ['kind', 'what', ...read]).length || typeof e.filter === 'string') return what;
      // (Counters "on you": a player, never a description of permanents without a filter.)
      return e.what === 'counters' && e.to !== undefined && typeof e.to !== 'string' && !e.filter ? what : null;
    }
    case 'prevent': return e.half && e.then?.length ? 'what it does with the damage it prevents' : null;
    // "… unless you [pay some other cost]": only revealing a card and paying life are done as it enters.
    case 'enters_tapped': return e.unlessPays?.some((c) => c.kind !== 'reveal' && !(c.kind === 'pay_life' && typeof c.amount === 'number')) ? 'the cost to have it enter untapped' : null;
    case 'enters_with_counters': case 'enters_untapped': case 'opening_hand': case 'search_limit': case 'turned_face_up_with_counters':
    case 'as_enters_choose': case 'enters_as_copy': case 'enters_prepared': case 'as_enters_emblem': case 'as_transforms': return null;
    default: return unlisted(e);
  }
}
const unlisted = (e: never): string => `a replacement effect (${(e as { kind: string }).kind.replace(/_/g, ' ')})`;

/**
 * What just happened that a replacement effect the engine doesn't carry out, or whose condition it can't judge, would
 * have changed: one line each, for the players to put right. `view`: the table just before.
 */
export function wouldReplace(happened: GameEvent[], view: EngineView, behaviourOf: BehaviourOf): string[] {
  const out = new Set<string>();
  for (const r of standingReplacements(view, behaviourOf)) {
    const e = r.effect;
    if (r.holds === null && (e.kind === 'multiply' || e.kind === 'prevent')) {
      const about = e.kind === 'prevent' ? 'damage' : TOLD_BY[e.what];
      if (about && happened.some((x) => x.kind === about)) out.add(`${publicName(view.table, r.sourceIid)}: it may change what just happened (${about.replace(/_/g, ' ')}); the engine can't tell whether its condition holds — do it by hand (614.1a)`);
    }
    if (e.kind !== 'instead' || !('on' in e.event) || r.holds === false) continue;
    const event = e.event;
    if (r.holds !== null && !leftToPlayers(e)) continue;
    // (A creation of tokens says it for itself, in the order it applies: rules/engine/replace.ts.)
    if (event.on === 'token_created' && r.holds !== null) continue;
    if (happened.some((x) => matches(event, x, { iid: r.sourceIid, controller: r.controller }) !== false)) {
      out.add(`${publicName(view.table, r.sourceIid)}: it may replace what just happened (${event.on.replace(/_/g, ' ')})${r.holds === null ? '; the engine can\'t tell whether its condition holds' : ''} — do it by hand (614.1a)`);
    }
  }
  return [...out];
}
