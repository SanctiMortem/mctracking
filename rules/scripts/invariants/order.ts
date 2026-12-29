/** Orders the engine took by itself: only where it makes no difference (603.3b, 616.1, 613.7). */
import { apply } from '@/game/core';
import type { TableState } from '@/game/types';
import { rngOf } from '@/rules/ai/types';
import { rulesStep, snapshotOf, type RulesAction } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { defaultAnswer } from '@/rules/engine/sandbox';
import type { StackItem } from '@/rules/stack/stack';
import { eagerAnswer } from '../judge-sim/scene';
import { apart, canon, things } from './canon';
import { play } from './twin';
import { byHand, type Check } from './types';

/** Go on (everyone passes, plain or eager answers) until these items have left the stack. */
function settle(t: TableState, ids: string[], behaviourOf: BehaviourOf, eager: boolean): { t: TableState; ok: boolean } {
  for (let i = 0; i < 60; i++) {
    const s = snapshotOf(t);
    if (!s || s.stuck || t.phase !== 'playing') return { t, ok: false };
    if (!s.pending && !s.stack.items.some((x) => ids.includes(x.id))) return { t, ok: true };
    let a: RulesAction;
    if (s.pending) {
      const q = s.private[String(s.pending.seat)]?.question;
      if (!q) return { t, ok: false };
      a = { kind: 'answer', seat: s.pending.seat, answer: eager ? eagerAnswer(q) : defaultAnswer(q, rngOf(5)) };
    } else if (s.stack.priority !== null) a = { kind: 'pass', seat: s.stack.priority };
    else return { t, ok: false };
    const r = rulesStep(t, a, behaviourOf, rngOf(5));
    if (r.error || !r.events.length) return { t, ok: false };
    t = r.events.reduce(apply, t);
  }
  return { t, ok: false };
}

export const triggerOrder: Check = {
  name: 'an order that matters is asked', deep: true, rules: '603.3b, 702.21a, 702.74a',
  asserts: 'two triggers of one player put on the stack together without asking come out the same whichever resolves first',
  run: (s, say) => {
    if (!s.now || !s.was || !s.action || s.now.pending?.kind === 'replay' || s.now.stuck) return;
    const had = new Set(s.was.stack.items.map((i) => i.id)), q = s.was.pending && s.was.private[String(s.was.pending.seat)]?.question;
    if (q?.kind === 'order_items') return;
    const items = s.now.stack.items;
    for (let k = 0; k + 1 < items.length; k++) {
      const a = items[k], b = items[k + 1];
      if (had.has(a.id) || had.has(b.id) || a.kind !== 'triggered' || b.kind !== 'triggered' || a.controller !== b.controller) continue;
      if (heardItGoOn(b, items.slice(0, k + 1).filter((i) => !had.has(i.id)), s.action, s.behaviourOf, s.after)) continue;
      // (With the top ones taken off: what lies above them resolves first either way.)
      const table = (pair: StackItem[]): TableState => ({ ...s.after, rules: { ...s.now!, pending: undefined, private: {}, stack: { ...s.now!.stack, items: [...items.slice(0, k), ...pair], passed: [], pendingTriggers: [], priority: s.after.activeSeat } } as unknown as TableState['rules'] });
      // (Targets not chosen yet: the question comes for each as it is.)
      if (s.now.pending && s.now.pending.kind !== 'targets') return;
      for (const eager of [true, false]) {
        const x = settle(table([a, b]), [a.id, b.id], s.behaviourOf, eager), y = settle(table([b, a]), [a.id, b.id], s.behaviourOf, eager);
        if (!x.ok || !y.ok) continue;
        const d = apart(things(x.t, s.behaviourOf), things(y.t, s.behaviourOf));
        if (d) { say('put on the stack in an order nobody chose', `${a.text} then ${b.text}: ${d}`); return; }
      }
    }
  },
};

/** The modes of a trigger are chosen as it is put on the stack (603.3c), and "whenever you face a dilemma" hears that: it triggers then, and goes above with the next batch (603.3b). Nobody orders those two. */
const heardItGoOn = (b: StackItem, below: StackItem[], action: RulesAction, behaviourOf: BehaviourOf, t: TableState): boolean => {
  const ability = (i: StackItem) => { const c = i.source.iid ? t.cards[i.source.iid] : undefined, x = c && i.ability ? behaviourOf(c.copyOf ?? c.defId)?.faces[i.ability.face]?.abilities[i.ability.index] : undefined; return x?.kind === 'triggered' ? x : undefined; };
  const on = ability(b)?.event;
  // (A modal spell or ability of this very step is a dilemma too, and what hears that one is of the first batch.)
  return on?.on === 'keyword_action' && (on as { name?: string }).name === 'face a dilemma' && action.kind !== 'cast' && action.kind !== 'activate'
    && below.some((i) => i.kind === 'triggered' && !!ability(i)?.effects.some((e) => e.kind === 'choose_modes'));
};

/** The battlefield laid out the other way round: nothing in the rules reads it (what entered first is kept apart, 613.7). */
export const layout: Check = {
  name: 'the layout doesn\'t choose', deep: true, rules: '608.2d, 616.1, 101.4',
  asserts: 'with every battlefield laid out the other way round, each step comes out the same, new objects counted by what they are: a choice made by whoever is found first shows here',
  run: (s, say) => {
    if (!s.was || !s.action || byHand(s.action) || s.action.kind === 'start') return;
    // (An answer names triggers by the number they got: laid out otherwise, that number is another one's.)
    // (And the modes of one trigger after those of another were answered in the same step: the answers are given again in the order asked, so laid out otherwise they'd be the other trigger's.)
    const p = s.action.kind === 'answer' ? s.was.pending : undefined, q = p && s.was.private[String(p.seat)]?.question;
    if (q?.kind === 'order_items' || (p?.kind === 'replay' && p.answers.length && q?.kind === 'choose_modes' && /^modes(Range)?Trigger$/.test(q.ask?.key ?? ''))) return;
    const t = s.before, turned: TableState = { ...t, players: t.players.map((p) => ({ ...p, zones: { ...p.zones, battlefield: [...p.zones.battlefield].reverse() } })) };
    const a = play(t, s, s.behaviourOf), b = play(turned, s, s.behaviourOf);
    if ((a.error ?? null) !== (b.error ?? null)) { say('refused or not by the layout', `${a.error ?? 'accepted'} | against | ${b.error ?? 'accepted'}`); return; }
    const [x, y] = [canon(a.after, s.behaviourOf), canon(b.after, s.behaviourOf)], asked = (l: string[]) => l.find((w) => /^asked: \d/.test(w))?.slice(0, 8);
    // (Several questions to one player, or one that names several cards: which is named first is no choice made for them.)
    const d = asked(x) && asked(x) === asked(y) ? apart(x.filter((w) => !w.startsWith('asked')), y.filter((w) => !w.startsWith('asked'))) : apart(x, y);
    if (d) say('the first one found was taken', d);
  },
};
