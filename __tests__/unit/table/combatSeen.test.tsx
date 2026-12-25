/**
 * From a playtest at a table of four: what combat says before and after the damage (who dies, who attacked whom, poison),
 * whose turn it is beside the stack, and triggers that can't be cancelled.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { fireEvent, render, screen } from '@testing-library/react-native';
import i18n from '@/constants/i18n';
import { notesChanged, notesToDo } from '@/components/table/askWords';
import { attackOnMe } from '@/components/table/attackOnMe';
import { combatMarks } from '@/components/table/combatMarks';
import { CombatPanel } from '@/components/table/CombatPanel';
import { combatDies, combatTable } from '@/components/table/combatTable';
import { EventLine } from '@/components/table/EventLine';
import { QuestionPrompt } from '@/components/table/RulesPanel';
import { TurnLabel } from '@/components/table/TurnLabel';
import type { TableState } from '@/game';
import { swapSeats } from '@/game/view';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { LiveTable, type CardSpec } from '../rules/liveTable';

afterEach(async () => { await i18n.changeLanguage('en'); });
const lineProps = { plays: [], onPlayDone: () => {}, onStack: () => {}, onLog: () => {}, onCard: () => {}, onCombat: () => {} };
const es = () => i18n.changeLanguage('es');

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''], Heal: ['Instant', 'You gain 5 life.'],
  Goreclaw: ['Creature — Bear', '', ['5', '4']], Ogre: ['Creature — Ogre', '', ['4', '4']],
  Viper: ['Creature — Snake', 'Deathtouch', ['1', '1']],
  Rat: ['Creature — Rat', 'Toxic 2', ['3', '3']], Elf: ['Creature — Elf', 'Infect', ['4', '4']],
};
/** The table as `seat`'s phone draws it. */
const phoneOf = (t: TableState, seat: number): TableState => (seat ? { ...swapSeats(t, seat, 0), rules: swapSnapshotSeats(snapshotOf(t)!, seat, 0) as unknown as TableState['rules'] } : t);
const controls = (t: TableState, g: LiveTable, more: object = {}) => ({ snap: snapshotOf(t), act: jest.fn(), catalog: { behaviourOf: g.behaviourOf }, showPeek: jest.fn(), showPrompt: jest.fn(), reopenPrompt: jest.fn(), promptHidden: false, promptNonce: 0, ...more }) as unknown as RulesControls;

/** Goreclaw attacks Ana, the Ogre Cara; Ana's Viper blocks Goreclaw. Stopped before the damage. */
function blocked() {
  const g = new LiveTable(CARDS, [['Goreclaw', 'Ogre'], ['Viper', 'Heal'], []]).put(0, 'Goreclaw', 'Ogre').put(1, 'Viper').act({ kind: 'start' });
  const [bear] = g.field('Goreclaw'), [ogre] = g.field('Ogre'), [viper] = g.field('Viper', 1);
  const at = (iid: string, defender: number, by: string[]) => ({ iid, defender, blockedBy: by, blocked: by.length > 0 });
  const rules = { ...g.snap, overlay: { ...g.snap.overlay, combat: { attackingSeat: 0, attackers: [at(bear, 1, [viper]), at(ogre, 2, [])], blockers: { [viper]: [bear] }, struckFirst: [], damageSteps: 0 } }, pending: undefined };
  g.t = { ...g.t, step: 'declare_blockers', rules: rules as unknown as TableState['rules'] };
  return { g, bear, ogre, viper };
}
/** Pass (and answer plainly) until `done`. */
function until(g: LiveTable, done: () => boolean) {
  for (let i = 0; i < 60 && !done(); i++) {
    const p = g.snap.pending;
    if (p) g.act({ kind: 'answer', seat: p.seat, answer: g.question ? defaultAnswer(g.question) : [] });
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? g.t.activeSeat });
  }
  expect(done()).toBe(true);
  return g;
}

it('before damage: what deathtouch kills is marked, and a blocked attacker keeps whom it attacks', async () => {
  const { g, bear, ogre, viper } = blocked();
  const dying = combatDies(g.t, g.behaviourOf);
  expect([...dying].sort()).toEqual([bear, viper].sort());
  const label = (iid: string) => combatMarks(g.t, 0, dying).get(iid)?.label;
  expect(label(bear)).toBe('→ Ana · dies · Blocked by Viper');
  expect(label(ogre)).toBe('→ Cara');
  expect(label(viper)).toBe('dies · Blocking Goreclaw');
  await es();
  expect(label(bear)).toBe('→ Ana · muere · Bloqueada por Viper');
});

it('after damage: the attacker that died is still listed, with whom it attacked', () => {
  const { g } = blocked();
  until(g, () => !!g.snap.overlay.lastCombat);
  const t = combatTable(g.t, g.behaviourOf)!;
  expect(t.rows.map((r) => [r.name, r.against, r.dealt, r.taken, r.died])).toEqual([['Goreclaw', 'Ana', 5, 1, ['Goreclaw', 'Viper']], ['Ogre', 'Cara', 4, 0, []]]);
  expect(t.totals.map((x) => [x.name, x.took])).toEqual([['Cara', 4]]);
});

it('the attacked player reads it after that turn is over, until their own combat', async () => {
  const { g } = blocked();
  until(g, () => g.t.activeSeat === 1 && g.t.step === 'main1');
  expect(g.snap.overlay.lastCombat ?? null).toBeNull();
  // Cara was hit by the Ogre: on her phone the recap of that turn has it one tap away (and the log, after).
  const cara = phoneOf(g.t, 2);
  const onCombat = jest.fn();
  const line = render(<EventLine {...lineProps} state={cara} rules={controls(cara, g)} onCombat={onCombat} />);
  // (By itself it isn't left standing on the line in the turns after it.)
  expect(screen.queryByTestId('event-combat')).toBeNull();
  line.rerender(<EventLine {...lineProps} state={{ ...cara, activeSeat: 0, step: 'upkeep' }} rules={controls(cara, g)} onCombat={onCombat} recap={{ from: 1, key: '1', title: 'What Gabo did', detail: 'Attacked you', players: 1 }} />);
  fireEvent.press(screen.getByTestId('event-fight'));
  expect(onCombat).toHaveBeenCalledWith(true);
  line.unmount();
  // It never covers the turn being played by itself, not even where the panel starts open.
  const shut = render(<CombatPanel state={cara} behaviourOf={g.behaviourOf} open />);
  expect(screen.queryByTestId('combat-panel')).toBeNull();
  shut.unmount();
  const v = render(<CombatPanel state={cara} behaviourOf={g.behaviourOf} reread />);
  expect(screen.getByText('⚔ Last combat · Gabo attacked you')).toBeTruthy();
  v.unmount();
  await es();
  expect(combatTable(cara, g.behaviourOf)?.title).toBe('Último combate · Gabo te atacó');
  // The attacker's own phone shows nothing of the old combat; Ana's keeps hers only until her combat.
  expect(combatTable(g.t, g.behaviourOf)).toBeNull();
  expect(combatTable(phoneOf(g.t, 1), g.behaviourOf)?.rows[0].died).toEqual(['Goreclaw', 'Viper']);
  expect(combatTable(phoneOf({ ...g.t, step: 'main2' }, 1), g.behaviourOf)).toBeNull();
  until(g, () => g.t.activeSeat === 2);
  expect(Object.keys(g.snap.overlay.attackedIn ?? {})).toEqual(['2']);
});

it('the warning counts poison beside the damage, and an attacker named opens its card', async () => {
  const g = new LiveTable(CARDS, [[], ['Rat', 'Elf']]).put(1, 'Rat', 'Elf').act({ kind: 'start' });
  const [rat] = g.field('Rat', 1), [elf] = g.field('Elf', 1);
  const withAttack = (...ids: string[]) => ({ ...g.t, activeSeat: 1, step: 'declare_attackers', rules: { ...g.snap, stack: { ...g.snap.stack, priority: 0 }, overlay: { ...g.snap.overlay, combat: { attackingSeat: 1, attackers: ids.map((iid) => ({ iid, defender: 0, blockedBy: [], blocked: false })), blockers: {}, struckFirst: [], damageSteps: 0 } } } }) as unknown as TableState;
  expect(attackOnMe(withAttack(rat), g.behaviourOf)?.detail).toBe('Rat · 3 damage, 2 poison');
  expect(attackOnMe(withAttack(elf), g.behaviourOf)?.detail).toBe('Elf · 4 poison');
  const t = withAttack(rat, elf);
  const c = controls(t, g);
  const onCard = jest.fn();
  render(<EventLine {...lineProps} state={t} rules={c} onCard={onCard} />);
  fireEvent.press(screen.getByTestId(`event-attacker-${elf}`));
  expect(onCard).toHaveBeenCalledWith(elf);
  await es();
  expect(attackOnMe(t, g.behaviourOf)?.detail).toBe('3 de daño, 6 de veneno · Rat, Elf');
});

it('beside the stack the turn pill still says whose turn it is', () => {
  const dims = jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 375, height: 812, scale: 2, fontScale: 1 });
  const g = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' }).act({ kind: 'pass', seat: 0 });
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Heal', 1) });
  const v = render(<TurnLabel state={g.t} />);
  expect(screen.getByText('Your turn 1 · Beginning of combat')).toBeTruthy();
  v.unmount();
  render(<TurnLabel state={phoneOf(g.t, 1)} />);
  expect(screen.getByText("Gabo's turn 1 · Beginning of combat")).toBeTruthy();
  dims.mockRestore();
});

it('a trigger with nothing to do is information, not a chore', async () => {
  const notes = ['Questing Beast: no legal target, so the trigger is removed (603.3d)', 'Goro: no mode has a legal target, so the trigger is removed and does nothing (700.2b, 603.3c)'];
  expect(notesToDo(notes)).toEqual([]);
  expect(notesChanged(notes)).toEqual(['Questing Beast: its trigger does nothing (no legal target)', 'Goro: its trigger does nothing (no mode has a legal target)']);
  await es();
  expect(notesChanged(notes)[0]).toBe('Questing Beast: su habilidad disparada no hace nada (no hay ningún objetivo legal)');
});

it('the order of triggers offers no Cancel; another choice made while playing a card does', () => {
  const g = new LiveTable(CARDS, [[], []]).act({ kind: 'start' });
  const sheet = (question: object, action: object = { kind: 'pass', seat: 0 }) => {
    const snap = { ...g.snap, pending: { kind: 'replay', seat: 0, answers: [], action, text: 'x' }, private: { '0': { question } } };
    const t = { ...g.t, rules: snap } as unknown as TableState;
    return render(<QuestionPrompt state={t} rules={controls(t, g)} />);
  };
  const v = sheet({ kind: 'order_items', seat: 0, items: [{ id: 'a', label: 'One' }, { id: 'b', label: 'Two' }], text: 'Gabo: order your triggers — x' });
  expect(screen.getByText('One')).toBeTruthy();
  expect(screen.queryByText('Cancel')).toBeNull();
  v.unmount();
  sheet({ kind: 'may', seat: 0, text: 'Gabo: do it?' }, { kind: 'play_land', seat: 0, iid: 'x' });
  expect(screen.getByText('Cancel')).toBeTruthy();
});
