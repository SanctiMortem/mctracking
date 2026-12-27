/**
 * The census's hand-set scenes: cards whose ability needs one exact situation the general scenarios don't make
 * (four creatures of a full party, a spell cast from exile, a creature that arrived this turn dealing damage).
 *
 * This is test script, not rules: nothing here tells the engine what a card does. A scene only sets the made-up board
 * and makes legal moves; what the card then does, and whether anything is left by hand, is the engine's own answer.
 * A scene starts with the card on the battlefield, able to act, in your first main phase (`hand: true`: in your hand).
 */
import type { Lab } from './lab';

export interface Stage {
  lab: Lab;
  /** The card on the battlefield now. */
  at: () => string | undefined;
  /** Activate its ability `key` ("face.index") and let everything resolve. */
  use: (key: string, x?: number) => boolean;
  /** Attack with `who` picks (everything by default), nothing blocking, up to the second main phase. */
  fight: (attackers?: (among: string[]) => string[], blockers?: (among: string[]) => string[]) => void;
  /** Go on to the opponent's (1) or your next (0) first main phase. */
  turn: (seat: 0 | 1) => void;
}
export interface Scene { hand?: true; run: (s: Stage) => void }

const type = (lab: Lab, iid: string) => lab.t.defs[lab.t.cards[iid].defId]?.typeLine ?? '';
const attackAim = (s: Stage, who: string) => { s.lab.aim = who; try { s.fight(); } finally { s.lab.aim = undefined; } };

export const SCENES: Record<string, Scene> = {
  // A creature that arrived this turn, with haste, deals the damage.
  'Goro-Goro and Satoru': { run: (s) => { s.lab.press('token'); s.use('0.1'); s.lab.clear(1, 2); s.fight(); } },
  'Linvala, Shield of Sea Gate': { run: (s) => { s.turn(1); s.lab.press('party'); s.turn(0); s.lab.walk(() => s.lab.t.step === 'main2'); } },
  'Nalfeshnee': { run: (s) => { const l = s.lab; const bear = l.fetch('Lab Bear')!; l.setup({ type: 'move', seat: 0, iids: [bear], to: 'library', where: 'top' }); l.press('impulse'); const x = l.t.players[0].zones.exile.slice(-1)[0]; if (x && l.cast(x)) l.drain(); } },
  "Reidane, God of the Worthy // Valkmira, Protector's Shield": { hand: true, run: (s) => { const l = s.lab; if (!l.cast(l.me('hand')!, 0, { face: 1 })) return; l.drain(); s.turn(1); l.press('damage', 1, [l.find('Lab Kin', 0)]); } },
  'Rivaz of the Claw': { run: (s) => { const l = s.lab; const c = l.find('Lab Cousin', 0, 'graveyard'); if (c && l.cast(c)) l.drain(); } },
  'Valakut Exploration': { run: (s) => { const l = s.lab; const f = l.fetch('Forest'); if (f && l.act({ kind: 'play_land', seat: 0, iid: f })) l.drain(); s.turn(1); } },
  'Venerated Rotpriest': { run: (s) => { const l = s.lab; l.prefer = [l.find('Lab Kin', 0)!]; const g = l.fetch('Lab Growth'); if (g && l.cast(g)) l.drain(); } },
  // It may attack only the players who attacked you in their last turn.
  'Weathered Sentinels': { run: (s) => { const l = s.lab; s.turn(1); attackAim(s, 'You'); l.setup({ type: 'life', seat: 0, delta: 200 } as never); s.turn(0); l.clear(1, 2); l.aim = 'Opp'; s.fight((a) => a.filter((x) => x === s.at())); l.aim = undefined; } },
  'Smaug, Wicked Worm': { run: (s) => { const l = s.lab; l.press('treasure'); const t = l.find('Treasure', 0), c = l.fetch('Lab Bolt'); if (t && c && l.act({ kind: 'cast', seat: 0, iid: c, pay: { sources: [{ iid: t, index: 0, color: 'R' }] } })) l.drain(); } },
  'Deathmist Raptor': { run: (s) => { const l = s.lab; const down = l.mask(); l.setup({ type: 'move', seat: 0, iids: [s.at()!], to: 'graveyard' }); if (down && l.act({ kind: 'turn_face_up', seat: 0, iid: down, pay: { self: true } })) l.drain(); } },
  "Brass's Tunnel-Grinder // Tecutlan, the Searing Rift": { run: (s) => { const l = s.lab; if (l.act({ kind: 'manual', seat: 0, events: [{ type: 'transform', seat: 0, iid: s.at()! }] })) l.drain(); const blade = l.fetch('Lab Blade'); s.use('1.0'); if (blade && l.act({ kind: 'cast', seat: 0, iid: blade, pay: { sources: [] } })) l.drain(); } },
  "Caretaker's Talent": { run: (s) => { s.lab.press('token'); s.use('0.1'); s.use('0.3'); } },
  "Innkeeper's Talent": { run: (s) => { s.use('0.1'); s.use('0.3'); } },
  'Invasion of Gobakhan // Lightshield Array': { run: (s) => { const l = s.lab; l.clear(1, 2); attackAim(s, 'Gobakhan'); } },
  'Havi, the All-Father': { run: (s) => { const l = s.lab; const squire = l.find('Lab Squire', 0, 'graveyard'); l.press('destroy', 0, [l.find('Lab Mythic', 0)]); void squire; } },
  // The end step of a turn with a dilemma in it (700.17).
  'The Caretaker': { run: (s) => { const l = s.lab; const x = l.fetch('Lab Fork'); if (x && l.cast(x)) l.drain(); l.walk(() => l.t.step === 'cleanup'); } },
  // The twelfth counter, not any counter.
  'Midnight Clock': { run: (s) => { const l = s.lab; l.setup({ type: 'counter', seat: 0, iid: s.at()!, kind: 'hour', delta: 11 - (l.t.cards[s.at()!].counters?.hour ?? 0) }); s.use('0.1'); } },
  // An end step with no creature left.
  'Pyrohemia': { run: (s) => { const l = s.lab; for (const seat of [0, 1, 2] as const) { const iids = (l.t.players[seat]?.zones.battlefield ?? []).filter((x) => /Creature/.test(type(l, x))); if (iids.length) l.setup({ type: 'move', seat, iids, to: 'exile' }); } l.walk(() => l.t.step === 'cleanup' || l.t.activeSeat === 1); } },
  // A spell cast in somebody else's turn: with an opponent's turn going on, you cast one.
  'Vision, Synthezoid Avenger': { run: (s) => { const l = s.lab; s.turn(1); l.walk(() => l.t.activeSeat === 1 && l.snap?.stack.priority === 0 && !l.snap.pending); const c = l.fetch('Lab Bolt'); if (c && l.cast(c)) l.drain(); } },
  // The card it exiled is a spell, and is cast.
  'Voltaic Visionary // Volt-Charged Berserker': { run: (s) => { const l = s.lab; const bear = l.fetch('Lab Bear')!; l.setup({ type: 'move', seat: 0, iids: [bear], to: 'library', where: 'top' }); s.use('0.0'); if (l.t.players[0].zones.exile.includes(bear) && l.cast(bear)) l.drain(); } },
  // Harnessed for good, then your next upkeep.
  'The Soul Stone': { run: (s) => { s.use('0.2'); s.turn(1); s.turn(0); } },
  // Every one of these counts something that happened this turn.
  'Ojer Axonil, Deepest Might // Temple of Power': { run: (s) => { const l = s.lab; if (l.act({ kind: 'manual', seat: 0, events: [{ type: 'transform', seat: 0, iid: s.at()! }] })) l.drain(); l.prefer = ['p1']; const b = l.fetch('Lab Blaze'); if (b && l.cast(b)) l.drain(); s.use('1.1'); } },
  'Ojer Taq, Deepest Foundation // Temple of Civilization': { run: (s) => { const l = s.lab; if (l.act({ kind: 'manual', seat: 0, events: [{ type: 'transform', seat: 0, iid: s.at()! }] })) l.drain(); l.clear(1, 2); s.fight(); s.use('1.1'); } },
  'Halo Fountain': { run: (s) => { const l = s.lab; l.press('crowd'); l.setup({ type: 'tap', seat: 0, iids: l.t.players[0].zones.battlefield.filter((x) => /Creature/.test(type(l, x))), tapped: true }); s.use('0.2'); } },
  'Transmutation Font': { run: (s) => { for (const p of ['treasure', 'food', 'clue']) s.lab.press(p); s.use('0.1'); } },
  'Diversion Unit': { run: (s) => { if (s.lab.stackUp('Lab Bolt', 1)) s.use('0.1'); } },
  'Amulet of Vigor': { run: (s) => { s.lab.press('tapped'); s.lab.press('tappedCreature'); } },
  // Ninjutsu from the command zone (702.49d), with an attacker nobody blocked.
  "Yuriko, the Tiger's Shadow": { hand: true, run: (s) => { const l = s.lab; l.clear(1, 2); l.walk(() => l.t.step === 'declare_blockers' && l.snap?.stack.priority === 0 && !l.snap.pending, { attackers: (a) => a }); for (const [zone, index] of [['hand', 2], ['command', 3]] as const) l.branch(`ninjutsu from the ${zone}`, () => { if (zone === 'command') l.setup({ type: 'move', seat: 0, iids: [l.me('hand') ?? ''], to: 'command' }); const iid = l.me(zone); l.focus = `0.${index}`; if (iid && l.act({ kind: 'activate', seat: 0, iid, index, face: 0, pay: { self: true } })) l.drain(); }); } },
  // Paid with real mana: how much was spent limits what it copies.
  'Mockingbird': { hand: true, run: (s) => { const l = s.lab; l.press('hoard'); const coins = l.t.players[0].zones.battlefield.filter((x) => l.name(x) === 'Treasure').slice(0, 4); if (l.act({ kind: 'cast', seat: 0, iid: l.me('hand')!, info: { x: 3 }, pay: { sources: coins.map((iid) => ({ iid, index: 0, color: 'U' as const })) } })) l.drain(); } },
  // Its miracle (702.94a): the first card drawn in your turn, from the top of your library.
  'Redress Fate': { hand: true, run: (s) => { const l = s.lab; const x = l.me('hand')!; s.turn(1); l.setup({ type: 'move', seat: 0, iids: [x], to: 'library', where: 'top' }); s.turn(0); } },
};
