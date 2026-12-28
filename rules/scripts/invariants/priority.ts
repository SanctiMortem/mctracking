/** Who acts: priority goes to the active player, or to who acted last, and round the table from there. */
import type { SeatId } from '@/game/types';
import { snapshotOf } from '@/rules/engine/live';
import { stateTriggers } from '@/rules/engine/run';
import { atRest, byHand, type Check, type Memory, type Step } from './types';

const ACTS = ['cast', 'activate', 'activate_many', 'play_land', 'turn_face_up', 'unlock', 'put_ability'];
/** The seat whose own action this step is (or goes on with): the answer to a question asked in the middle of it counts. */
function actorOf(s: Step, m: Memory): SeatId | null | undefined {
  const a = s.action!;
  if (ACTS.includes(a.kind) && 'seat' in a) return a.seat;
  if (a.kind !== 'answer') return a.kind === 'hold' || a.kind === 'hold_end' || a.kind === 'ask_setting' || a.kind === 'pass_level' ? undefined : null;
  const p = s.was?.pending;
  // (An answer that led to another question: whoever acted before all of them.)
  if (p?.kind === 'replay' && p.action.kind === 'answer') return undefined;
  if (p?.kind === 'replay') return ACTS.includes(p.action.kind) && 'seat' in p.action ? p.action.seat : null;
  // (A spell cast as something else resolved is nobody's own action: the active player has priority after it, 117.3b.)
  if (p?.kind === 'targets') { const i = s.was!.stack.items.find((x) => x.id === p.itemId); return i && i.kind !== 'triggered' && !(i.kind === 'spell' && m.actor === null) ? i.controller : undefined; }
  return null;
}
/** Something was passed or resolved in this step: whoever acted before has had their priority. */
const wentOn = (s: Step): boolean => !!s.was && !!s.now && (s.now.stack.history.length !== s.was.stack.history.length || s.now.stack.history.at(-1)?.item.id !== s.was.stack.history.at(-1)?.item.id || s.after.step !== s.before.step || s.after.turn !== s.before.turn);

export function rememberActor(s: Step, m: Memory): void {
  if (!s.action || !s.now) return;
  // (Raising a hand stops the table for that player: the shortcut's own rule, not a pass out of turn.)
  if (s.action.kind === 'hold' && s.now.stack.priority === s.action.seat) { m.actor = s.action.seat; return; }
  const a = byHand(s.action) ? undefined : actorOf(s, m);
  if (a === undefined) { if (wentOn(s)) m.actor = null; return; }
  m.actor = a;
  if (a !== null && wentOn(s) && s.now.stack.passed.length === 0 && s.now.stack.priority !== a) m.actor = null;
}

export const priority: Check = {
  name: 'the right player acts',
  asserts: 'after something resolves, or a step begins, the active player has priority; whoever cast or activated something has it afterwards; from there it goes round the table, each player passing once; nothing that triggered still waits then',
  rules: '117.3a-d, 117.5, 603.3b, 603.3d, 603.8, 800.4j',
  run: (s, say, m) => {
    const n = s.now;
    if (!n || n.pending || n.stuck || !s.action || m.byHand || s.after.phase !== 'playing') return;
    // 117.5, 603.3b: what triggered is on the stack by the time anyone has priority, the state triggers (603.8) with it.
    if (n.waiting) say('triggers still waiting', [...n.waiting.triggered.map((t) => t.behaviour.name), ...n.waiting.items.map((i) => i.source.name)].join(', '));
    if (atRest(s)) {
      const on = new Set(n.stack.items.map((i) => `${i.source.iid}|${i.kind === 'triggered' ? i.ability?.index : ''}`));
      // (One that needs a target, or a mode, may have had none.)
      for (const t of stateTriggers({ table: s.after, overlay: n.overlay }, s.behaviourOf)) if (!on.has(`${t.sourceIid}|${t.index}`) && !/target|modes/.test(JSON.stringify(t.behaviour.faces[t.face]?.abilities[t.index]))) say('a state trigger missed', t.behaviour.name);
    }
    const st = n.stack, holder = st.priority;
    if (holder === null || !st.seats.length) return;
    const from = m.actor !== null && st.seats.includes(m.actor) ? m.actor : s.after.activeSeat;
    const at = st.seats.indexOf(from);
    // (800.4j: an active player who left: the next one in turn order still in the game.)
    const round = at >= 0 ? [...st.seats.slice(at), ...st.seats.slice(0, at)] : (() => { const k = st.seats.findIndex((x) => x > from); return k < 0 ? st.seats : [...st.seats.slice(k), ...st.seats.slice(0, k)]; })();
    const next = round.find((x) => !st.passed.includes(x));
    if (!st.passed.length && next !== holder) say('priority to the wrong player', `${s.after.players[holder].name} has priority in ${s.after.players[s.after.activeSeat].name}'s ${s.after.step}; ${m.actor !== null ? `${s.after.players[m.actor].name} acted last` : 'nobody acted since something resolved'}`);
    if (st.passed.includes(holder)) say('priority after passing', `${s.after.players[holder].name} passed and has priority again`);
    if (st.items.some((i) => Object.values(i.targets).some((x) => x === undefined))) say('a target not chosen', 'an item on the stack has a target slot nobody chose');
  },
};

/** 508.8: attackers declared, or put onto the battlefield attacking: the declare blockers and combat damage steps come, whatever became of them. */
export const combatSteps: Check = {
  name: 'the steps of combat follow', asserts: 'a combat in which attackers were declared has its declare blockers and combat damage steps, though none of them is left', rules: '506.1, 508.8',
  run: (s, say, m) => {
    // (An effect that ends the combat phase or the turn, 724, ends it there.)
    if (s.was?.stack.items.some((i) => i.effects.some((e) => e.kind === 'end_combat' || e.kind === 'end_turn'))) return;
    for (let k = 0; k < s.events.length; k++) {
      const a = s.tables[k], b = s.tables[k + 1];
      const fighting = (t: typeof a) => t.step === 'declare_attackers' && !!snapshotOf(t)?.overlay.combat?.attackers.length;
      // (Whoever attacked in an earlier combat of the turn is still noted when another begins: only this combat's count.)
      if ((k === 0 && fighting(a)) || (fighting(b) && b.step === a.step)) m.attacked = true;
      if (a.step === b.step && a.turn === b.turn) continue;
      if (m.attacked && a.step === 'declare_attackers' && b.step !== 'declare_blockers' && b.phase === 'playing' && !b.players[a.activeSeat]?.lost && !m.byHand) say('blocks skipped', `from declare attackers to ${b.step}`);
      if (m.attacked && a.step === 'declare_blockers' && b.step !== 'combat_damage' && b.phase === 'playing' && !b.players[a.activeSeat]?.lost && !m.byHand) say('damage skipped', `from declare blockers to ${b.step}`);
      if (b.step !== 'declare_attackers' && b.step !== 'declare_blockers') m.attacked = false;
    }
  },
};
