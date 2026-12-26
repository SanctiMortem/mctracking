/**
 * Effect rows of the matrix: one instruction, on one object ("it") or on players, and what the rules say it does to the table,
 * written against the small model of board.ts. `what` names the object each time: the target of a spell, or the source of an ability.
 */
import type { Model, Obj } from './board';
import { card, type Made } from './board';

type M = Model;
export interface EffectRow {
  kind: string;
  /** Which form of it, when a kind has several rows. */
  as?: string;
  effects: (what: object) => object[];
  /** The rules, on the model. `me` controls the spell or ability. */
  does: (m: M, id: string, me: number, before: Obj) => void;
  /** What it still does when the ability's own source is gone or another object by then (113.7a, 608.2h). Default: nothing. */
  gone?: (m: M, me: number, before: Obj) => void;
  /** Whether the object can be the source of the ability doing it to itself ("this creature …"). Default yes. */
  self?: false;
  /** Before the play. */
  first?: (b: { counters: (kind: string, n: number) => void; tap: () => void; damage?: number }) => void;
  /** Answers: what the player would choose, when asked. */
  hands?: Partial<Record<number, string[]>>;
  /** Other cards needed on the battlefield of You. */
  mine?: string[];
  /** States in which something else must come out, or nothing at all can be tested (with why). */
  skip?: Record<string, string>;
}
const T = { quantifier: 'target', types: ['Creature'] };
void T;
export const CUB: Made = card('Cub', 'Creature — Cub', { power: '4', toughness: '4', manaCost: '{3}{G}', manaValue: 4, colors: ['G'] });
export const GEAR: Made = card('Gear', 'Artifact — Equipment', { manaCost: '{1}', manaValue: 1 }, []);

export const OBJECT_ROWS: EffectRow[] = [
  { kind: 'damage', as: '1', effects: (w) => [{ kind: 'damage', to: w, amount: 1 }], does: (m, id) => m.hurt(id, 1) },
  { kind: 'damage', as: 'its power', effects: (w) => [{ kind: 'damage', to: w, amount: { stat: 'power', of: w } }], does: (m, id) => m.hurt(id, m.size(id)[0]) },
  { kind: 'destroy', effects: (w) => [{ kind: 'destroy', what: w }], does: (m, id) => m.leave(id, 'graveyard') },
  { kind: 'exile', effects: (w) => [{ kind: 'exile', what: w }], does: (m, id) => m.leave(id, 'exile') },
  { kind: 'sacrifice', effects: (w) => [{ kind: 'sacrifice', who: 'its_controller', what: { ...w, quantifier: 'that' } }], does: (m, id) => m.leave(id, 'graveyard'), self: false, skip: { '*target': 'the target is named by the row below' } },
  { kind: 'bounce', as: 'hand', effects: (w) => [{ kind: 'bounce', what: w, to: 'hand' }], does: (m, id) => m.leave(id, 'hand') },
  { kind: 'bounce', as: 'top', effects: (w) => [{ kind: 'bounce', what: w, to: 'library_top' }], does: (m, id) => m.leave(id, 'top') },
  { kind: 'bounce', as: 'bottom', effects: (w) => [{ kind: 'bounce', what: w, to: 'library_bottom' }], does: (m, id) => m.leave(id, 'bottom') },
  { kind: 'tap', effects: (w) => [{ kind: 'tap', what: w }], does: (m, id) => { m.t.field[id].tapped = true; } },
  { kind: 'untap', first: (b) => b.tap(), effects: (w) => [{ kind: 'untap', what: w }], does: (m, id) => { m.t.field[id].tapped = false; } },
  { kind: 'pump', effects: (w) => [{ kind: 'pump', what: w, power: 2, toughness: 1, duration: 'end_of_turn' }], does: (m, id) => m.pump(id, 2, 1) },
  { kind: 'pump', as: '-X/-X, X its mana value', effects: (w) => [{ kind: 'pump', what: w, power: { multiply: { stat: 'mana_value', of: w }, by: -1 }, toughness: { multiply: { stat: 'mana_value', of: w }, by: -1 }, duration: 'end_of_turn' }], does: (m, id, _me, x) => m.pump(id, -MV(x)) },
  { kind: 'grant', effects: (w) => [{ kind: 'grant', what: w, keywords: ['flying'], duration: 'end_of_turn' }], does: (m, id) => m.keyword(id, 'flying') },
  { kind: 'grant', as: 'loses all', effects: (w) => [{ kind: 'grant', what: w, keywords: [], removeAll: true, duration: 'end_of_turn' }], does: (m, id) => { m.t.field[id].keywords = []; } },
  { kind: 'add_counters', effects: (w) => [{ kind: 'add_counters', what: w, counter: '+1/+1', amount: 2 }], does: (m, id) => m.count(id, '+1/+1', 2) },
  { kind: 'add_counters', as: 'then per counter', effects: (w) => [{ kind: 'add_counters', what: w, counter: '+1/+1', amount: 1 }, { kind: 'gain_life', who: 'you', amount: { counters: '+1/+1', on: { ...w, quantifier: 'that' } } }], does: (m, id, me) => { m.count(id, '+1/+1', 1); m.gain(me, 1); }, self: false },
  { kind: 'remove_counters', first: (b) => b.counters('+1/+1', 2), effects: (w) => [{ kind: 'remove_counters', what: w, counter: '+1/+1', amount: 1 }], does: (m, id) => m.count(id, '+1/+1', -1) },
  { kind: 'double', as: 'counters', first: (b) => b.counters('+1/+1', 2), effects: (w) => [{ kind: 'double', what: 'counters', of: w, counter: '+1/+1' }], does: (m, id) => m.count(id, '+1/+1', 2) },
  { kind: 'double', as: 'power', effects: (w) => [{ kind: 'double', what: 'power', of: w, duration: 'end_of_turn' }], does: (m, id) => m.pump(id, m.size(id)[0], 0) },
  { kind: 'move_counters', first: (b) => b.counters('+1/+1', 2), mine: ['Cub'], effects: (w) => [{ kind: 'move_counters', from: w, to: { quantifier: 'a', subtypes: ['Cub'], controller: 'you' }, counter: '+1/+1', amount: 'all' }], does: (m, id) => { m.count(id, '+1/+1', -2); m.count(cub(m), '+1/+1', 2); } },
  { kind: 'becomes', effects: (w) => [{ kind: 'becomes', what: w, power: 1, toughness: 5, addTypes: ['Artifact'], duration: 'end_of_turn' }], does: (m, id) => { const o = m.t.field[id], c = o.counters['+1/+1'] ?? 0; o.pt = `${1 + c}/${5 + c}`; o.types = `Artifact ${o.types.replace(/^Artifact /, '')}`; } },
  { kind: 'gain_control', effects: (w) => [{ kind: 'gain_control', what: w, duration: 'permanent' }], does: (m, id, me) => { m.t.field[id].seat = me; }, self: false },
  { kind: 'exchange_control', mine: ['Cub'], effects: (w) => [{ kind: 'exchange_control', a: { quantifier: 'a', subtypes: ['Cub'], controller: 'you' }, b: w }], does: (m, id, me, x) => { const c = m.t.field[cub(m)]; c.seat = x.seat; m.t.field[id].seat = me; }, self: false, skip: { 'its player left': 'nothing to exchange with' } },
  { kind: 'fight', mine: ['Cub'], effects: (w) => [{ kind: 'fight', a: { quantifier: 'a', subtypes: ['Cub'], controller: 'you' }, b: w }], does: (m, id) => { const c = cub(m), [p] = m.size(id); m.hurt(c, p); m.hurt(id, 4); }, self: false },
  { kind: 'phase_out', effects: (w) => [{ kind: 'phase_out', what: w }], does: (m, id) => { const o = m.t.field[id]; delete m.t.field[id]; m.t.phased.push(o.card); m.t.phased.sort(); } },
  { kind: 'attach', mine: ['Gear'], effects: (w) => [{ kind: 'attach', what: { quantifier: 'a', subtypes: ['Equipment'], controller: 'you' }, to: w }], does: (m, id) => { Object.values(m.t.field).find((o) => o.card === 'Gear')!.on = id; }, self: false },
  { kind: 'create_token', as: 'a copy of it', effects: (w) => [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Copy', types: ['Creature'], copyOf: w } }], does: (m, id, me, x) => m.fresh(x.name, x.faceDown ? '2/2' : '3/3', me as never), gone: (m, me) => m.fresh('Subject', '3/3', me as never) },
  { kind: 'regenerate', as: 'then destroy', effects: (w) => [{ kind: 'regenerate', what: w }, { kind: 'destroy', what: { ...w, quantifier: 'that' } }], does: (m, id) => { m.t.field[id].tapped = true; m.t.field[id].damage = 0; }, self: false },
  { kind: 'exile_if_dies', as: 'then destroy', effects: (w) => [{ kind: 'exile_if_dies', what: w, duration: 'end_of_turn' }, { kind: 'destroy', what: { ...w, quantifier: 'that' } }], does: (m, id) => m.leave(id, 'exile'), self: false },
  { kind: 'turn_face_down', effects: (w) => [{ kind: 'turn_face_down', what: w }], does: (m, id) => { const o = m.t.field[id], c = o.counters['+1/+1'] ?? 0; o.pt = `${2 + c}/${2 + c}`; o.name = '(none)'; o.types = 'Creature'; o.colors = ''; o.keywords = []; o.faceDown = true; }, self: false, skip: { 'other face': '712.16: a double-faced permanent can\'t be turned face down', token: 'allowed (a token can be turned face down); its name is then hidden like any other' } },
  { kind: 'transform', effects: (w) => [{ kind: 'transform', what: w }], does: (m, id, _me, x) => { if (x.card.includes(' // ') && !x.faceDown) { const o = m.t.field[id]; o.pt = '1/1'; o.name = `Front of ${x.name}`; o.types = 'Creature — Moth'; o.colors = 'W'; o.keywords = []; } } },
  { kind: 'keyword_action', as: 'goad', effects: (w) => [{ kind: 'keyword_action', name: 'goad', what: w }], does: (m, id, me) => { m.t.field[id].goaded = [me]; }, self: false },
  { kind: 'if', as: 'if it is green, tap it', effects: (w) => [{ kind: 'target', who: 'you', what: w }, { kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'a', colors: ['green'] } }, then: [{ kind: 'tap', what: { ...w, quantifier: 'that' } }] }], does: (m, id, _me, x) => { if (x.colors.includes('G')) m.t.field[id].tapped = true; }, self: false, skip: { '*': 'needs an instruction that targets first' } },
  { kind: 'delayed', as: 'exile, back at the next end step', effects: (w) => [{ kind: 'exile', what: w, until: 'next_end_step' }], does: (m, id) => m.leave(id, 'exile') },
  { kind: 'lose_life', as: 'its power, then exile it', effects: (w) => [{ kind: 'exile', what: w }, { kind: 'gain_life', who: 'its_controller', amount: { stat: 'power', of: { ...w, quantifier: 'that' } } }], does: (m, id, _me, x) => { const [p] = m.size(id); m.leave(id, 'exile'); m.gain(x.seat, p); }, self: false },
  { kind: 'exile', as: 'its owner draws', effects: (w) => [{ kind: 'destroy', what: w }, { kind: 'draw', who: 'its_controller', amount: 1 }], does: (m, id, _me, x) => { m.leave(id, 'graveyard'); m.draw(x.seat, 1); }, self: false },
  { kind: 'exile', as: 'then back under your control', effects: (w) => [{ kind: 'exile', what: w }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'you' }], does: (m, id, me, x) => { delete m.t.field[id]; for (const o of Object.values(m.t.field)) if (o.on === id) o.on = null; if (!x.token) back(m, x, me); }, self: false },
];
/** Its own card, new on the battlefield (712.14a: a double-faced card with its front up). */
function back(m: M, x: Obj, seat: number) {
  const [n, pt] = x.card === 'Shell' ? ['Shell', '0/7'] : x.card.includes(' // ') ? [x.card.split(' // ')[0], '1/1'] : [x.card, '3/3'];
  m.t.field[x.iid] = { ...x, name: n, pt, seat: seat as never, tapped: false, damage: 0, counters: {}, goaded: [], faceDown: false, on: null, types: n === 'Shell' ? 'Artifact Creature — Shapeshifter' : x.card.includes(' // ') ? 'Creature — Moth' : 'Creature — Subject', colors: n === 'Shell' ? '' : x.card.includes(' // ') ? 'W' : 'G', keywords: n === 'Shell' || x.card.includes(' // ') || hushed(m) ? [] : ['trample'] };
}
const hushed = (m: M) => Object.values(m.t.field).some((o) => o.card === 'Hush');
const cub = (m: M) => Object.values(m.t.field).find((o) => o.card === 'Cub')!.iid;
/** Mana value as an object now (202.3): a face-down one 0, the back of a double-faced card its front's (here 1). */
const MV = (x: Obj) => (x.faceDown ? 0 : x.card.includes(' // ') ? 1 : 3);

/** Rows about players: `who` is put in. `n`: seats it reaches. */
export interface PlayerRow { kind: string; as?: string; effects: (who: string) => object[]; does: (m: M, seat: number, me: number) => void; asks?: boolean; hand?: string[] }
export const PLAYER_ROWS: PlayerRow[] = [
  { kind: 'draw', effects: (who) => [{ kind: 'draw', who, amount: 2 }], does: (m, s) => m.draw(s as never, 2) },
  { kind: 'discard', as: 'a card of their choice', hand: ['Lab Rite', 'Lab Bolt'], effects: (who) => [{ kind: 'discard', who, amount: 1 }], does: (m, s) => { const l = m.t.hand[s], n = ['Lab Bolt', 'Lab Rite'].find((x) => l.includes(x)); if (n) m.discard(s as never, n); }, asks: true },
  { kind: 'discard', as: 'their hand', hand: ['Lab Rite', 'Lab Bolt'], effects: (who) => [{ kind: 'discard', who, amount: 'hand' }], does: (m, s) => { for (const n of [...m.t.hand[s]]) m.discard(s as never, n); } },
  { kind: 'mill', effects: (who) => [{ kind: 'mill', who, amount: 2 }], does: (m, s) => m.mill(s as never, 2) },
  { kind: 'gain_life', effects: (who) => [{ kind: 'gain_life', who, amount: 3 }], does: (m, s) => m.gain(s as never, 3) },
  { kind: 'lose_life', effects: (who) => [{ kind: 'lose_life', who, amount: 3 }], does: (m, s) => m.gain(s as never, -3) },
  { kind: 'damage', effects: (who) => [{ kind: 'damage', to: who, amount: 3 }], does: (m, s) => m.gain(s as never, -3) },
  { kind: 'set_life', effects: (who) => [{ kind: 'set_life', who, amount: 10 }], does: (m, s) => { m.t.life[s] = 10; } },
  { kind: 'create_token', effects: (who) => [{ kind: 'create_token', who, amount: 2, token: { name: 'Imp', types: ['Creature'], subtypes: ['Imp'], power: '1', toughness: '1', colors: ['red'] } }], does: (m, s) => { m.fresh('Imp', '1/1', s as never); m.fresh('Imp', '1/1', s as never); } },
  { kind: 'add_counters', as: 'poison on players', effects: (who) => [{ kind: 'add_counters', what: who, counter: 'poison', amount: 1 }], does: (m, s) => { m.t.poison[s] += 1; } },
  { kind: 'lose_game', effects: (who) => [{ kind: 'lose_game', who }], does: (m, s) => { m.t.lost[s] = true; } },
  { kind: 'may', as: 'draw a card', effects: (who) => (who.startsWith('each') ? [{ kind: 'for_each', of: who, effects: [{ kind: 'may', who: 'that_player', effects: [{ kind: 'draw', who: 'that_player', amount: 1 }] }] }] : [{ kind: 'may', who, effects: [{ kind: 'draw', who: 'that_player', amount: 1 }] }]), does: (m, s) => m.draw(s as never, 1), asks: true },
  { kind: 'unless_pays', as: '2 life', effects: (who) => [{ kind: 'unless_pays', who, costs: [{ kind: 'pay_life', amount: 2 }], effects: [{ kind: 'mill', who, amount: 1 }] }], does: (m, s) => m.gain(s as never, -2), asks: true },
];
