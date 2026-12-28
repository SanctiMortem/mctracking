/**
 * "Hold when I could answer" (docs/AUTO_PASS_DESIGN.md §9.2): is there anything this seat could really do with the
 * priority it has now, other than pass? A spell it could cast from any zone it may cast from, an ability it could
 * activate (a mana ability alone doesn't count), a face-down permanent it could turn up.
 *
 * `publicOnly`: only what every player can see (no hand, no library, nothing face down), so a stop decided this way
 * tells nobody what a hand holds; `only`: abilities (a spell's own too) that pass this; `into`: go on past the first and list
 * the cards here. All three are for the stop after combat damage (`stopsAfterDamage` in live.ts).
 *
 * No legality of its own: it asks what greys the phone's buttons, in the same order. `timingProblem` (when, where,
 * "can't" rules), the mana (`spellCost` / `activationTotal` against `coverOf`, what its untapped permanents could make
 * included), then `cantDo` (its other costs, a legal target). Where the engine can't tell, the answer is yes.
 */
import type { SeatId } from '@/game/types';
import { unreadActivated } from './autopass';
import type { Ability, Cost } from '../behaviour/types';
import { recordNow } from './abilitiesNow';
import { altCosts } from './altCosts';
import { charsFor } from './characteristics';
import { applyPayHelp, payHelps, spellCost, type ExtraCost } from './costs';
import { faceUpCost } from './faceDown';
import { bestowedLine, cardFront, castForms, isModalDfc, layoutOf, type SpellPart } from './halves';
import type { RulesSnapshot } from './live';
import { costTotal, parseCost, type CostParts } from './mana';
import type { PayFor } from './manaBoost';
import { coverOf } from './manaSources';
import { isPrepared, prepareSpellOf } from './prepared';
import { cantPayLife, cantTurnFaceUp, exiledWithGrant, mayPlayNow, playFrom } from './restrictions';
import type { BehaviourOf, EngineView } from './run';
import { activationTotal, timingProblem, type TimedAction } from './timing';

/** Special actions a card's record lists beside its abilities (116.2): they put nothing on the stack and answer nothing. */
const NOT_ANSWERS = new Set(['foretell', 'suspend', 'plot']);

/** A cost that looks at the cards in a hand: a discard or a reveal, also inside "one of these". */
const readsHand = (c: Cost): boolean => c.kind === 'one_of' ? JSON.stringify(c).includes('"hand"') || JSON.stringify(c).includes('"discard"') : /discard|reveal/.test(c.kind) || JSON.stringify(c).includes('"hand"');

type Snap = Pick<RulesSnapshot, 'stack' | 'pending' | 'cleanupAgain' | 'pool' | 'tied' | 'adventures'>;

export interface AnswerOptions { publicOnly?: boolean; only?: (a: Ability) => boolean; into?: string[] }

export function couldAnswer(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, snap: Snap, cantDo: (iid: string, what: TimedAction) => string | null, opts: AnswerOptions = {}): boolean {
  const { table } = view;
  const me = table.players[seat];
  if (!me || me.lost || snap.pending || snap.stack.priority !== seat) return false;
  const timing = { stack: snap.stack, pending: snap.pending, cleanupAgain: snap.cleanupAgain };
  const inTime = (iid: string, what: TimedAction) => !timingProblem(view, timing, behaviourOf, seat, iid, what);
  const have = { pool: snap.pool?.[String(seat)], tied: snap.tied?.[String(seat)] };
  const life = cantPayLife(view, behaviourOf, seat, 1) ? 0 : me.life;
  const pays = (parts: CostParts, payFor: PayFor, exclude: string[] = []) => coverOf(view, behaviourOf, seat, parts, have, { payFor, exclude, life }) !== 'no';

  /** The mana of a spell cast this way: with what it has, or with creatures, artifacts or a graveyard helping (convoke, improvise, delve). */
  const paysSpell = (iid: string, alt: Parameters<typeof spellCost>[5], part: SpellPart | undefined, extras: ExtraCost[] = [], anyType = false): boolean => {
    const total = spellCost(view, behaviourOf, seat, iid, 0, alt, extras, part ? { spell: part } : {});
    if (!total) return true;
    const payFor: PayFor = { kind: 'spell', iid, ...(part ? { typeLine: part.typeLine } : {}) };
    let parts = anyType ? parseCost(`{${costTotal(total.parts)}}`) : total.parts;
    if (pays(parts, payFor)) return true;
    const chars = charsFor(view, behaviourOf);
    const used: string[] = [];
    for (const help of payHelps(view, behaviourOf, seat, iid, parts, chars, part)) {
      const r = applyPayHelp(help, help.among.filter((x) => !used.includes(x)), parts, chars);
      parts = r.parts;
      if (help.keyword !== 'delve') used.push(...r.used);
    }
    return !!used.length || parts !== total.parts ? pays(parts, payFor, used) : false;
  };

  /** Any way of casting this card from where it is. */
  const castable = (iid: string, zone: 'hand' | 'command' | 'graveyard' | 'exile' | 'library'): boolean => {
    const card = table.cards[iid];
    const def = card && table.defs[card.defId];
    if (!def) return false;
    const b = recordNow(view, behaviourOf, iid);
    if (opts.only && !b?.faces.some((f) => f.abilities.some((a) => a.kind === 'spell' && opts.only!(a)))) return false;
    const layout = layoutOf(def);
    const aftermath = (k: number) => layout === 'split' && !!b?.faces[k]?.abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'aftermath');
    const forms = castForms(def).map((f) => ({ ...f, what: { kind: 'cast', ...(f.part ? { typeLine: f.part.typeLine, half: f.k } : isModalDfc(def) ? { typeLine: cardFront(def).typeLine } : {}) } as TimedAction }));
    const away = zone === 'exile' && (snap.adventures ?? []).includes(iid);
    const grant = zone === 'hand' || zone === 'command' ? undefined : mayPlayNow(view, behaviourOf).find((m) => m.seat === seat && m.iids.includes(iid) && (!m.warped || zone === 'exile')) ?? exiledWithGrant(view, behaviourOf, seat, iid) ?? undefined;
    // (A plotted card is cast in an empty main phase only, 702.170d, where its player stops anyway.)
    if (grant && 'plotted' in grant && grant.plotted) return false;
    const from = zone === 'hand' || zone === 'command' ? null : playFrom(view, behaviourOf, seat, iid, 'cast');
    if (zone === 'hand' || zone === 'command' || grant || away || (from && !from.used)) {
      const g = grant as { free?: boolean; cost?: string; extra?: string; lifeForCost?: boolean; anyManaType?: boolean | 'color' } | undefined;
      for (const f of forms) {
        if ((away && f.k === 1) || aftermath(f.k) || !inTime(iid, f.what)) continue;
        // 118.6: no mana cost at all: only another way of casting it works.
        if (!g?.free && !g?.cost && !g?.lifeForCost && f.manaCost === '' && !f.manaValue) continue;
        const paid = g?.lifeForCost ? life >= (f.manaValue ?? 0)
          : paysSpell(iid, g?.free ? { mana: '{0}', label: '' } : g?.cost ? { mana: g.cost, label: '' } : null, f.part, g?.extra ? [{ mana: g.extra, label: '' }] : [], !!g?.anyManaType);
        if (paid && !cantDo(iid, f.what)) return true;
      }
    }
    // 118.9: flashback, overload, "without paying its mana cost", …: the ones it could be cast with from here.
    return altCosts(view, behaviourOf, seat, iid).some((alt) => forms.some((f) => {
      if ((alt.alt === 'aftermath') !== aftermath(f.k) || (f.k === 1 && !alt.ofManaCost && alt.alt !== 'aftermath')) return false;
      const what: TimedAction = alt.alt === 'sneak' ? { kind: 'cast', typeLine: 'Instant' }
        : alt.alt === 'bestow' ? { kind: 'cast', typeLine: bestowedLine(cardFront(def).typeLine) } : f.what;
      // (These change what it aims at.)
      const sameTargets = !['overload', 'cleave', 'bestow', 'disturb', 'sneak'].includes(alt.alt);
      return inTime(iid, what) && paysSpell(iid, alt, f.part) && (!sameTargets || !cantDo(iid, what));
    }));
  };

  /** An ability of this card that works where it is. */
  const activatable = (iid: string, zone: 'battlefield' | 'hand' | 'command' | 'graveyard' | 'exile'): boolean => {
    const card = table.cards[iid];
    if (!card || (card.faceDown && zone !== 'exile')) return false;
    const b = recordNow(view, behaviourOf, iid);
    const face = b?.faces[card.faceIndex] ? card.faceIndex : 0;
    return (b?.faces[face]?.abilities ?? []).some((a, index) => {
      if (opts.only && !opts.only(a)) return false;
      // (Nobody read it: its cost, at least, says whether it could be paid.)
      if (opts.only && unreadActivated(a) && a.kind === 'unparsed' && zone === 'battlefield') {
        const cost = a.text.slice(0, a.text.indexOf(':'));
        return !(card.tapped && cost.includes('{T}')) && pays(parseCost((cost.match(/\{[^}TQ]+\}/g) ?? []).join('')), { kind: 'ability', iid }, cost.includes('{T}') ? [iid] : []);
      }
      if (a.kind !== 'activated' || a.isManaAbility || (a.zone ?? 'battlefield') !== zone || (a.keyword && NOT_ANSWERS.has(a.keyword))) return false;
      const what: TimedAction = { kind: 'activate', index, face };
      if (!inTime(iid, what)) return false;
      const mana = activationTotal(view, behaviourOf, seat, iid, a)?.mana ?? a.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('');
      // (What is tapped or sacrificed for it can't also be tapped for its mana.)
      const self = a.costs.some((c) => c.kind === 'tap' || c.kind === 'untap');
      if (mana && !pays(parseCost(mana), { kind: 'ability', iid }, self ? [iid] : [])) return false;
      // (Which cards a hand could pay such a cost with is its player's secret: a hand with a card in it could.)
      if (opts.publicOnly && a.costs.some(readsHand)) return me.zones.hand.length > 0;
      return !cantDo(iid, what);
    });
  };

  const hit = (iid: string) => { opts.into?.push(iid); return !opts.into; };
  for (const zone of opts.publicOnly ? (['command', 'graveyard'] as const) : (['hand', 'command', 'graveyard'] as const)) for (const iid of me.zones[zone]) if ((castable(iid, zone) || activatable(iid, zone)) && hit(iid)) return true;
  for (const p of table.players) for (const iid of p.zones.exile) if (!(opts.publicOnly && table.cards[iid]?.faceDown) && (castable(iid, 'exile') || (p.seat === seat && activatable(iid, 'exile'))) && hit(iid)) return true;
  if (!opts.publicOnly && me.zones.library.length && castable(me.zones.library[0], 'library')) return true;
  for (const p of table.players) for (const iid of p.zones.battlefield) {
    const card = table.cards[iid];
    if (card?.controller !== seat) continue;
    if (card.faceDown) {
      if (opts.publicOnly) continue;
      // 116.2b: turned face up any time its controller has priority.
      const up = faceUpCost(table, behaviourOf, iid, view.overlay.castOf?.[iid]?.faceDown);
      if (up && !cantTurnFaceUp(view, behaviourOf, iid) && (!up.cost || !!up.costs?.length || pays(parseCost(up.cost), { kind: 'face_up', iid }))) return true;
      continue;
    }
    if (activatable(iid, 'battlefield') && hit(iid)) return true;
    if (opts.only) continue;
    const prep = isPrepared(card) ? prepareSpellOf(table.defs[card.copyOf ?? card.defId]) : null;
    if (prep && inTime(iid, { kind: 'cast', typeLine: prep.typeLine, half: 1 }) && paysSpell(iid, { mana: prep.manaCost || '{0}', label: prep.name }, { ...prep, face: 1 })) return true;
  }
  return false;
}
