/**
 * By hand: the escape hatch for what the rules engine missed (the table's "By hand" sheets, the owner's rule:
 * "when the engine is wrong there must be a by-hand tool").
 *
 * One rules action, `by_hand`, carries
 *  - table events on anyone's public things: another player's permanent (move, tap, counters, marks), a card in
 *    exile (time counters for suspend), another player's life, poison and counters, the monarch, the initiative
 *    (checked on the table server by `validateByHand`, game/validate.ts: never anything hidden), and
 *  - changes beside the table (`HandEdit`): gain control, end a wrong effect, extra turns, extra combats,
 *    skips, the city's blessing, a remembered replacement order, a delayed trigger.
 * The engine settles what follows as for any move made by hand (triggers, state-based actions). Whatever touches
 * another player's things or the turn is said in the game log with who did it (`hand_note`), never silently;
 * it is one step, so the one who did it can undo it.
 */
import { publicName } from '@/game/faceDown';
import type { SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import { withoutTurns, type Continuous, type OverlayEvent, type RulesOverlay } from '../state/overlay';

export type SkipWhat = 'untap' | 'upkeep' | 'draw' | 'combat' | 'main' | 'turn';
export const SKIP_KINDS: readonly SkipWhat[] = ['untap', 'upkeep', 'draw', 'combat', 'main', 'turn'];

/** A change beside the table, by hand. */
export type HandEdit =
  /** `to` gains control of a permanent (layer 2), until end of turn or for good (an effect that can be ended). */
  | { what: 'control'; iid: string; to: SeatId; until: 'end_of_turn' | 'permanent' }
  /** End a one-shot effect on a permanent that the engine applied wrongly (a granted keyword, a "can't", a shield, control…), by its `seq`. */
  | { what: 'end_effect'; seq: number }
  /** End an effect on a player ("can't gain life", extra land plays, damage doubled…), by its `seq`. */
  | { what: 'end_player_effect'; seq: number }
  /** An extra turn for `who` after this one (500.7); `remove`: drop the `index`th queued one. */
  | { what: 'extra_turn'; who: SeatId; remove?: boolean; index?: number }
  /** An additional combat phase this turn (500.8); `remove`: one fewer. */
  | { what: 'extra_combat'; remove?: boolean }
  /** `who` skips their next step / phase / turn (614.10); `remove`: they don't. */
  | { what: 'skip'; who: SeatId; step: SkipWhat; remove?: boolean }
  /** The city's blessing (702.131c) on or off. */
  | { what: 'city_blessing'; who: SeatId; on: boolean }
  /** How many times the Ring has tempted `who` (701.54c), one more or one fewer. */
  | { what: 'ring_tempted'; who: SeatId; delta: 1 | -1 }
  /** Forget a remembered order of replacement effects (616.1): the player is asked again next time. */
  | { what: 'forget_order'; key: string }
  /** Drop a delayed trigger that waits (603.7) and shouldn't. */
  | { what: 'delayed_remove'; id: string };

/** What `byHand` needs of the live engine. */
export interface HandLive {
  table: TableState;
  snap: { overlay: RulesOverlay };
  settleByHand(tableEvents: TableEvent[], overlayEvents: OverlayEvent[]): void;
}

const ZONE_WORDS: Record<ZoneId, string> = { library: 'library', hand: 'hand', battlefield: 'battlefield', graveyard: 'graveyard', exile: 'exile', command: 'command zone' };
const SKIP_WORDS: Record<SkipWhat, string> = { untap: 'untap step', upkeep: 'upkeep', draw: 'draw step', combat: 'combat phase', main: 'main phase', turn: 'turn' };

const whose = (t: TableState, seat: SeatId) => `${t.players[seat]?.name ?? 'A player'}'s`;
const nameOf = (t: TableState, seat: SeatId) => t.players[seat]?.name ?? 'A player';
const zoneOf = (t: TableState, iid: string): string | null => {
  for (const p of t.players) for (const [z, ids] of Object.entries(p.zones)) if (ids?.includes(iid)) return z;
  return null;
};

/** What an effect on a permanent is, in a few words, for the log and the sheet ("flying", "a regeneration shield"). */
export function effectKindWords(e: Continuous): string {
  switch (e.kind) {
    case 'grant': return e.keywords.length ? e.keywords.join(', ') : e.removeAll ? 'loses all abilities' : (e.remove ?? []).length ? `loses ${(e.remove ?? []).join(', ')}` : 'a granted ability';
    case 'regen': return 'a regeneration shield';
    case 'prevent': return 'a prevention shield';
    case 'control': return 'a change of control';
    case 'rule': return 'a "can\'t" or "must" rule';
    case 'becomes': return 'a "becomes" effect';
    case 'copy': return 'a copy effect';
    case 'exile_instead':
    case 'exile_if_dies':
    case 'exile_if_leaves': return '"exile it instead"';
  }
}

/** The log words for events that touch another player's things ("Ana's Grizzly Bears", "Ana's life"); empty when all are the actor's own. */
function eventWords(t: TableState, seat: SeatId, e: TableEvent): string[] {
  const card = (iid: string) => { const c = t.cards[iid]; return c && c.owner !== seat && c.controller !== seat ? `${whose(t, c.controller)} ${publicName(t, iid)}` : null; };
  switch (e.type) {
    case 'move': {
      const list = e.iids.map(card).filter(Boolean) as string[];
      return list.length ? [`${list.join(', ')} → ${e.to === 'battlefield' ? `the battlefield, under ${nameOf(t, seat)}'s control` : e.to === 'hand' || e.to === 'library' ? `its owner's ${ZONE_WORDS[e.to]}` : ZONE_WORDS[e.to]}`] : [];
    }
    case 'tap': { const list = e.iids.map(card).filter(Boolean); return list.length ? [`${e.tapped ? 'tapped' : 'untapped'} ${list.join(', ')}`] : []; }
    case 'counter': { const c = card(e.iid); return c ? [`${e.delta > 0 ? '+' : '−'}${Math.abs(e.delta)} ${e.kind} on ${c}`] : []; }
    case 'goad': { const list = e.iids.map(card).filter(Boolean); return list.length ? [`${e.end ? 'no longer goaded' : 'goaded'}: ${list.join(', ')}`] : []; }
    case 'phase': { const list = e.iids.map(card).filter(Boolean); return list.length ? [`${list.join(', ')} phased ${e.out ? 'out' : 'in'}`] : []; }
    case 'choose': { const c = card(e.iid); return c ? [e.value === null ? `cleared "${e.key.replace(/_/g, ' ')}" on ${c}` : `${e.key.replace(/_/g, ' ')} "${e.value}" on ${c}`] : []; }
    case 'monstrous': { const c = card(e.iid); return c ? [e.off ? `${c} is no longer monstrous` : `${c} became monstrous`] : []; }
    case 'become_copy': { const c = card(e.iid); return c ? [e.of === null ? `${c} is no longer a copy` : `${c} became a copy of ${t.defs[e.of]?.name ?? 'a card'}`] : []; }
    case 'transform': { const c = card(e.iid); return c ? [`transformed ${c}`] : []; }
    case 'attach': { const c = card(e.iid) ?? (e.to ? card(e.to) : null); return c ? [`attached ${publicName(t, e.iid)}${e.to ? ` to ${publicName(t, e.to)}` : ''}`] : []; }
    case 'life': return e.seat === seat ? [] : [`${whose(t, e.seat)} life ${e.delta > 0 ? '+' : '−'}${Math.abs(e.delta)}`];
    case 'poison': return e.seat === seat ? [] : [`${whose(t, e.seat)} poison ${e.delta > 0 ? '+' : '−'}${Math.abs(e.delta)}`];
    case 'player_counter': return e.seat === seat ? [] : [`${whose(t, e.seat)} ${e.kind} counters ${e.delta > 0 ? '+' : '−'}${Math.abs(e.delta)}`];
    case 'designation': return [`${nameOf(t, e.seat)} ${e.which === 'monarch' ? 'becomes the monarch' : 'takes the initiative'}`];
    case 'venture': return e.seat === seat ? [] : [`${nameOf(t, e.seat)} ventures into ${e.dungeon}: ${e.room}`];
    case 'dungeon_completed': return e.seat === seat ? [] : [`${nameOf(t, e.seat)} completed a dungeon`];
    case 'commander_casts': return e.seat === seat ? [] : [`${whose(t, e.seat)} commander tax corrected`];
    default: return [];
  }
}

/**
 * Do it by hand: the events as they are, and the edit beside the table, settled by the engine. Throws (the
 * action is refused) when an edit names something that isn't there.
 */
export function byHand(live: HandLive, seat: SeatId, events: TableEvent[] = [], edit?: HandEdit) {
  const t = live.table;
  const o = live.snap.overlay;
  const words: string[] = events.flatMap((e) => eventWords(t, seat, e));
  const ov: OverlayEvent[] = [];
  const set = (overlay: RulesOverlay) => { live.snap = { ...live.snap, overlay }; };
  if (edit) {
    switch (edit.what) {
      case 'control': {
        const c = t.cards[edit.iid];
        if (!c || zoneOf(t, edit.iid) !== 'battlefield') throw new Error('Choose a permanent on the battlefield');
        if (!t.players[edit.to] || t.players[edit.to].lost) throw new Error('No such player');
        if (c.controller === edit.to) throw new Error(`${nameOf(t, edit.to)} already controls it`);
        // Its controller may look at a face-down permanent (708.5): taking another player's by hand would show it.
        if (c.faceDown && c.controller !== seat) throw new Error("A face-down permanent changes control only through the rules engine: by hand, turn it face up first");
        ov.push({ type: 'effect', effect: { kind: 'control', iid: edit.iid, controller: edit.to, until: edit.until, by: seat, turn: t.turn } });
        words.push(`${nameOf(t, edit.to)} gains control of ${whose(t, c.controller)} ${publicName(t, edit.iid)}${edit.until === 'end_of_turn' ? ' until end of turn' : ''}`);
        break;
      }
      case 'end_effect': {
        const e = (o.effects ?? []).find((x) => x.seq === edit.seq);
        if (!e) throw new Error('That effect is already over');
        ov.push({ type: 'effect_remove', seq: edit.seq });
        const c = t.cards[e.iid];
        words.push(`ended ${effectKindWords(e)}${c ? ` on ${c.controller === seat ? '' : `${whose(t, c.controller)} `}${publicName(t, e.iid)}` : ''}`);
        break;
      }
      case 'end_player_effect': {
        const e = (o.playerEffects ?? []).find((x) => x.seq === edit.seq);
        if (!e) throw new Error('That effect is already over');
        ov.push({ type: 'player_effect_remove', seq: edit.seq });
        words.push(`ended an effect on ${nameOf(t, e.seat)}${e.source ? ` (from ${e.source})` : ''}`);
        break;
      }
      case 'extra_turn': {
        if (!t.players[edit.who]) throw new Error('No such player');
        if (edit.remove) {
          const list = [...(o.extraTurns ?? [])];
          const k = edit.index ?? list.indexOf(edit.who);
          if (k < 0 || k >= list.length) throw new Error('No extra turn to remove');
          const gone = list.splice(k, 1)[0];
          const flags = o.extraTurnNoPowerUp ? o.extraTurnNoPowerUp.filter((_, i) => i !== k) : undefined;
          set({ ...o, extraTurns: list, ...(flags ? { extraTurnNoPowerUp: flags } : {}), ...(o.extraTurnFrom ? { extraTurnFrom: o.extraTurnFrom.filter((_, i) => i !== k) } : {}), ...(o.extraTurnIds ? { extraTurnIds: o.extraTurnIds.filter((_, i) => i !== k), ...withoutTurns(o, (id) => id === o.extraTurnIds![k]) } : {}) });
          words.push(`removed ${whose(t, gone)} extra turn`);
        } else {
          ov.push({ type: 'extra_turn', seat: edit.who });
          words.push(`${nameOf(t, edit.who)} takes an extra turn after this one`);
        }
        break;
      }
      case 'extra_combat':
        if (edit.remove && !(o.extraCombats ?? 0)) throw new Error('No extra combat to remove');
        ov.push({ type: 'extra_combat', ...(edit.remove ? { removed: true } : {}) });
        words.push(edit.remove ? 'removed an extra combat phase' : 'an additional combat phase this turn');
        break;
      case 'skip':
        if (!t.players[edit.who]) throw new Error('No such player');
        if (!SKIP_KINDS.includes(edit.step)) throw new Error('Skip what?');
        if (edit.remove && !(o.skips ?? []).some((s) => s.seat === edit.who && s.what === edit.step)) throw new Error('Nothing to remove');
        ov.push({ type: 'skip', seat: edit.who, what: edit.step, ...(edit.remove ? { used: true } : {}) });
        words.push(edit.remove ? `${nameOf(t, edit.who)} no longer skips their next ${SKIP_WORDS[edit.step]}` : `${nameOf(t, edit.who)} skips their next ${SKIP_WORDS[edit.step]}`);
        break;
      case 'city_blessing': {
        if (!t.players[edit.who]) throw new Error('No such player');
        if (edit.on) ov.push({ type: 'city_blessing', seat: edit.who });
        else { const { [String(edit.who)]: _x, ...rest } = o.cityBlessing ?? {}; void _x; set({ ...o, cityBlessing: rest }); }
        words.push(`${nameOf(t, edit.who)} ${edit.on ? 'has' : 'no longer has'} the city's blessing`);
        break;
      }
      case 'ring_tempted': {
        if (!t.players[edit.who]) throw new Error('No such player');
        const by = edit.delta === 1 ? 1 : -1, n = Math.max(0, (o.ringTempted?.[String(edit.who)] ?? 0) + by);
        ov.push({ type: 'ring_tempted', seat: edit.who, delta: by });
        words.push(`the Ring has tempted ${nameOf(t, edit.who)} ${n} ${n === 1 ? 'time' : 'times'}`);
        break;
      }
      case 'forget_order': {
        if (!o.orderChoice?.[edit.key]) throw new Error('Nothing remembered');
        const { [edit.key]: _y, ...rest } = o.orderChoice;
        void _y;
        set({ ...o, orderChoice: rest });
        const who = Number(edit.key.split('|')[1]);
        words.push(`${Number.isFinite(who) && t.players[who] ? `${nameOf(t, who)} will` : 'The player will'} be asked again which replacement effect applies first (616.1)`);
        break;
      }
      case 'delayed_remove': {
        const d = (o.delayed ?? []).find((x) => x.id === edit.id);
        if (!d) throw new Error('That delayed trigger is gone');
        ov.push({ type: 'delayed_remove', id: edit.id });
        words.push(`removed a delayed trigger${d.sourceName ? ` of ${d.sourceName}` : ''}`);
        break;
      }
    }
  }
  if (!events.length && !ov.length && !edit) throw new Error('Nothing to do');
  const note: TableEvent[] = words.length ? [{ type: 'hand_note', seat, text: `By hand: ${words.join('; ')}` }] : [];
  live.settleByHand([...note, ...events], ov);
}
