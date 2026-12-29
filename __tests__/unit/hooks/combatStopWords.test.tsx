/**
 * The stops inside a combat, said plainly (the owner, 2026-12-28: he tried for minutes to block while the game was
 * still waiting for his pass in the attackers step; the lane showed the attackers and nothing said "pass first").
 * Real engine, three players each holding a card they could cast (so the engine stops for each): what the line above
 * the buttons says, and what the Pass button says under it, for the player attacked, the attacker and a third player,
 * at the stop after attackers and at the stop after blocks. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { render, screen } from '@testing-library/react-native';

import { tableEvent } from '@/components/table/eventWords';
import { combatStopWords } from '@/components/table/passingOn';
import { TurnButtons } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import i18n from '@/services/i18n';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''],
  Heal: ['Instant', 'You gain 5 life.', undefined, 0, '{0}'],
  Bear: ['Creature — Bear', '', ['2', '2']],
};
const controls = (g: LiveTable) => ({ snap: g.snap, act: jest.fn(), showPeek: jest.fn(), showPrompt: jest.fn(), abilitiesOf: () => [], catalog: { behaviourOf: g.behaviourOf } } as unknown as RulesControls);
const said = (g: LiveTable) => tableEvent(g.t, controls(g));
/** The engine's own combat: `from` attacks `at` with a Bear; played on until this phone (seat 0) is stopped in `step`. */
function fight(from: number, at: number) {
  const g = new LiveTable(CARDS, [['Heal', 'Bear'], ['Heal', 'Bear'], ['Heal', 'Bear']]);
  for (const s of [0, 1, 2]) g.put(s, 'Bear');
  g.t = { ...g.t, activeSeat: from };
  g.act({ kind: 'start', flow: 'auto' });
  for (const s of [0, 1, 2]) g.act({ kind: 'hold', seat: s, mode: 'all' });
  const trace: string[] = [];
  const until = (step: string) => {
    for (let i = 0; i < 60; i++) {
      const snap = g.snap; trace.push(`${g.t.step}/p${snap.stack.priority}/${snap.pending ? 'q' + snap.pending.seat + snap.pending.kind : ''}/${snap.overlay.combat?.attackers.length ?? '-'}`);
      if (g.t.step === step && !snap.pending && snap.stack.priority === 0 && (step !== 'declare_attackers' || snap.overlay.combat?.attackers.length)) return;
      const q = snap.pending ? (snap.private[String(snap.pending.seat)]?.question as { kind: string; options?: unknown[] } | undefined) : undefined;
      // The attack is the engine's own question, as beginning of combat ends: the Bear, then (asked next) whom it attacks.
      if (snap.pending?.kind === 'combat' && snap.pending.seat === from && g.t.step === 'beginning_of_combat' && q?.kind === 'choose_objects') g.act({ kind: 'answer', seat: from, answer: [g.field('Bear', from)[0]] });
      else if (snap.pending?.kind === 'combat' && snap.pending.seat === from && q?.kind === 'choose_option') { const k = (q.options ?? []).findIndex((o) => JSON.stringify(o).includes(g.t.players[at].name)); if (k < 0) throw new Error(`whom? ${JSON.stringify(q.options)}`); g.act({ kind: 'answer', seat: from, answer: k }); }
      else if (snap.pending) g.act({ kind: 'answer', seat: snap.pending.seat, answer: [] });
      else g.act({ kind: 'pass', seat: snap.stack.priority! });
    }
    throw new Error(`never stopped in ${step}: ${trace.slice(0, 14).join(' ')}`);
  };
  return { g, until };
}
afterEach(async () => { await i18n.changeLanguage('en'); });

it('you are attacked: after attackers it is the last moment before blocks, and the Pass button says "to your blocks"; after blocks, "to combat damage"', () => {
  const { g, until } = fight(1, 0);
  until('declare_attackers');
  expect(g.snap.overlay.combat!.attackers[0].defender).toBe(0);
  expect(combatStopWords(g.t)).toBe('Last moment to act before blocks. Pass to choose them.');
  // First in the line, before who and how much: it is never the part cut off.
  expect(said(g)).toMatchObject({ kind: 'attack', tone: 'attack' });
  // (Under the title "Ana attacks you" it is the short sentence, so the attackers' names still fit after it on a phone.)
  expect(said(g)!.title).toBe('Ana attacks you');
  expect(said(g)!.detail).toMatch(/^Last moment to act before blocks, or pass\. · .*Bear/);
  const v = render(<TurnButtons state={g.t} rules={controls(g)} />);
  expect(screen.getByText('Pass')).toBeTruthy();
  expect(screen.getByText('to your blocks')).toBeTruthy();
  until('declare_blockers');
  expect(combatStopWords(g.t)).toBe('No blocks. Respond, or pass to deal combat damage.');
  v.rerender(<TurnButtons state={g.t} rules={controls(g)} />);
  expect(screen.getByText('to combat damage')).toBeTruthy();
});

it('you attack: after your attackers "pass and the others choose blocks"; after blocks, "pass to deal combat damage"', () => {
  const { g, until } = fight(0, 1);
  until('declare_attackers');
  expect(combatStopWords(g.t)).toBe('Attackers declared. Respond, or pass and the others choose blocks.');
  expect(said(g)!.detail.startsWith('Attackers declared. Respond, or pass and the others choose blocks.')).toBe(true);
  render(<TurnButtons state={g.t} rules={controls(g)} />);
  expect(screen.getByText('Next step')).toBeTruthy();
  expect(screen.getByText('to blockers')).toBeTruthy();
  until('declare_blockers');
  expect(said(g)!.detail.startsWith('No blocks. Respond, or pass to deal combat damage.')).toBe(true);
  // One was blocked (and still was, its blocker gone since: 509.1h): then blocks were made.
  const r = g.t.rules as unknown as { overlay: { combat: { attackers: object[] } } };
  const blocked = { ...g.t, rules: { ...r, overlay: { ...r.overlay, combat: { ...r.overlay.combat, attackers: r.overlay.combat.attackers.map((x) => ({ ...x, blocked: true, blockedBy: [] })) } } } } as unknown as typeof g.t;
  expect(combatStopWords(blocked)).toBe('Blocks declared. Respond, or pass to deal combat damage.');
});

it('a third player: "pass to go to blockers", and the same button words', () => {
  const { g, until } = fight(1, 2);
  until('declare_attackers');
  expect(combatStopWords(g.t)).toBe('Attackers declared. Respond, or pass to go to blockers.');
  expect(said(g)!.detail.startsWith('Attackers declared. Respond, or pass to go to blockers.')).toBe(true);
  render(<TurnButtons state={g.t} rules={controls(g)} />);
  expect(screen.getByText('to blockers')).toBeTruthy();
});

it('outside a combat stop nothing changes: no words, and another player\'s Pass has no second line', () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start', flow: 'auto' }).act({ kind: 'hold', seat: 0, mode: 'all' });
  for (let i = 0; i < 20 && g.snap.stack.priority !== 0; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect(g.snap.stack.priority).toBe(0);
  expect(combatStopWords(g.t)).toBeNull();
  render(<TurnButtons state={g.t} rules={controls(g)} />);
  expect(screen.getByText('Pass')).toBeTruthy();
  for (const w of Object.values(en.table.nextSub)) expect(screen.queryByText(w)).toBeNull();
});

it('the words exist in English and Spanish', async () => {
  const keys = ['attackersAtYou', 'attackersYours', 'attackers', 'blocks'] as const;
  for (const k of keys) { expect(en.table.passingOn.stop[k]).toBeTruthy(); expect(es.table.passingOn.stop[k]).toBeTruthy(); expect(es.table.passingOn.stop[k]).not.toBe(en.table.passingOn.stop[k]); }
  const { g, until } = fight(1, 0);
  until('declare_attackers');
  await i18n.changeLanguage('es');
  expect(combatStopWords(g.t)).toBe('Último momento antes de bloquear: actúa, o pasa y elige.');
});
