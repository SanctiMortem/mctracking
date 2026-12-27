/**
 * See-and-use, the players (audit/players.md): what the phone says about combat, turns, taxes, rules on a player and the
 * end of the game, with why, in English and Spanish.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import i18n from '@/constants/i18n';
import { notesChanged, notesToDo } from '@/components/table/askWords';
import { attackOnMe } from '@/components/table/attackOnMe';
import { CombatPickBar } from '@/components/table/CombatPickBar';
import { combatLines, combatMarks } from '@/components/table/combatMarks';
import { readCombat } from '@/components/table/combatPick';
import { forecast } from '@/components/table/combatTable';
import { OpponentStrip } from '@/components/table/OpponentStrip';
import { PlayerBadges } from '@/components/table/PlayerBadges';
import { shortChip } from '@/components/table/playerInfo';
import { PlayerTurnRow } from '@/components/table/PlayerTurnRow';
import { playerBadges } from '@/components/table/playerStatus';
import { whyWords } from '@/components/table/refusalWords';
import { choosingWords, TurnLabel } from '@/components/table/TurnLabel';
import { useCombatPick } from '@/components/table/useCombatPick';
import type { TableState } from '@/game';
import { describe as line, withActor } from '@/game/describe';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { attackersLeftOut } from '@/rules/engine/combat';
import { applyOverlay, type RulesOverlay } from '@/rules/state/overlay';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';
import { LiveTable, type CardSpec } from '../rules/liveTable';

afterEach(async () => { await i18n.changeLanguage('en'); });
const es = () => i18n.changeLanguage('es');

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''], Bear: ['Creature — Bear', '', ['2', '2']], Wall: ['Creature — Wall', 'Defender', ['0', '4']], Twin: ['Creature — Cat', 'Double strike', ['3', '3']],
};
const withOverlay = (t: TableState, o: Partial<RulesOverlay>, extra: object = {}) => ({ ...t, rules: { ...(t.rules as object), ...extra, overlay: { ...(t.rules as unknown as { overlay: object }).overlay, ...o } } }) as unknown as TableState;
function started(mine: string[], ...others: string[][]) {
  const g = new LiveTable(CARDS, [mine, ...others]).put(0, ...mine);
  others.forEach((o, i) => g.put(i + 1, ...o));
  return g.act({ kind: 'start' });
}
const toAttack = (g: LiveTable) => { for (let i = 0; i < 30 && !(g.snap.pending?.kind === 'combat' && /attack/.test(g.snap.pending.text)); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); return g; };

it('P2, P14: who is choosing what, and that this is an extra turn', async () => {
  const g = started(['Bear'], []);
  const t = withOverlay(g.t, { orderFrom: 0 }, { pending: { kind: 'step', seat: 1, answers: [], text: 'Scry 2' } });
  expect(choosingWords(t)).toMatch(/^Ana is choosing: “/);
  render(<TurnLabel state={t} />);
  expect(screen.getByText(/ · extra turn/)).toBeTruthy();
  expect(screen.getByText(/^Ana is choosing: “/)).toBeTruthy();
  await es();
  expect(choosingWords(t)).toMatch(/^Ana está eligiendo: «/);
  expect(choosingWords(withOverlay(g.t, {}, { pending: { kind: 'step', seat: 0, answers: [], text: 'Scry 2' } }))).toBeNull();
});

it('P14: extra turns, combats and skipped steps say which card gave them', async () => {
  const g = started([], []);
  let o = g.snap.overlay as RulesOverlay;
  o = applyOverlay(o, { type: 'extra_turn', seat: 0, source: 'Time Warp' });
  o = applyOverlay(o, { type: 'extra_combat', source: 'Relentless Assault' });
  o = applyOverlay(o, { type: 'skip', seat: 0, what: 'draw', source: 'Yawgmoth' });
  const said = () => playerBadges(withOverlay(g.t, o), 0).map((b) => b.line).join('\n');
  expect(said()).toMatch(/from Time Warp[\s\S]*from Relentless Assault|from Relentless Assault[\s\S]*from Time Warp/);
  expect(said()).toContain('from Yawgmoth');
  await es();
  expect(said()).toContain('de Time Warp');
  // Used up, the sources go with them; without a source nothing is added to the state.
  const used = applyOverlay(applyOverlay(o, { type: 'extra_turn', seat: 0, used: true }), { type: 'extra_combat', used: true });
  expect(used.extraTurnFrom).toEqual([]);
  expect(used.extraCombatFrom).toEqual([]);
  expect('extraTurnFrom' in applyOverlay(g.snap.overlay as RulesOverlay, { type: 'extra_turn', seat: 0 })).toBe(false);
});

it('P3: the marks of a fight, in Spanish', async () => {
  const g = started(['Bear'], ['Twin']);
  const [a] = g.field('Bear'); const [b] = g.field('Twin', 1);
  const t = withOverlay(g.t, { combat: { attackingSeat: 1, attackers: [{ iid: b, defender: 0, blockedBy: [a], blocked: true }], blockers: { [a]: [b] } } as never });
  await es();
  expect(combatMarks(t, 0).get(b)?.label).toBe('Bloqueada por Bear');
  expect(combatMarks(t, 0).get(a)?.label).toBe('Bloquea a Twin');
  expect(combatLines(t, 1).attacking).toBe('Atacan: Twin → ti');
  expect(combatLines(t, 0).blocking).toBe('Bloquean: Bear → Twin');
});

it('P9: a creature that can’t attack says why when tapped; a second tap goes on to the card', async () => {
  const g = toAttack(started(['Bear', 'Wall'], []));
  const [wall] = g.field('Wall');
  expect(attackersLeftOut({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf).get(wall)).toMatch(/^Wall has defender/);
  const rules = { snap: g.snap, catalog: { behaviourOf: g.behaviourOf }, promptHidden: false, showPrompt: () => {}, act: () => true } as unknown as RulesControls;
  const h = renderHook(() => useCombatPick(g.t, rules));
  let used = false;
  act(() => { used = h.result.current.tap(wall); });
  expect(used).toBe(true);
  render(<CombatPickBar pick={h.result.current} state={g.t} />);
  expect(screen.getByTestId('pick-why')).toHaveTextContent('Wall has defender');
  act(() => { used = h.result.current.tap(wall); });
  expect(used).toBe(false);
  await es();
  expect(whyWords('Wall has defender')).toBe('Wall tiene defender');
});

it('P8: combat reasons keep the engine’s English and read in Spanish; one it doesn’t know stays as it was', async () => {
  const all: [string, string][] = [
    ["Elf has summoning sickness: it hasn't been yours since your turn began", 'Elf tiene mareo de invocación: no la controlas desde que empezó tu turno'],
    ['Elf is goaded: it must attack a player other than Ana if able', 'Elf está provocada: debe atacar a un jugador que no sea Ana, si puede'],
    ["Elf can't attack Ana (Peacekeeper)", 'Elf no puede atacar a Ana (Peacekeeper)'],
    ["Elf can't block (Bedlam)", 'Elf no puede bloquear (Bedlam)'],
    ["Elf can't block Bird: it has flying", 'Elf no puede bloquear a Bird: tiene flying'],
    ['Bird has menace: it needs two or more blockers', 'Bird tiene menace: hacen falta dos o más bloqueadoras'],
    ['No more than 1 creature can attack Ana this combat (Mirri)', 'No puede atacar a Ana más de 1 criatura en este combate (Mirri)'],
  ];
  for (const [en] of all) expect(whyWords(en)).toBe(en);
  await es();
  for (const [en, said] of all) expect(whyWords(en)).toBe(said);
  expect(whyWords(`${all[0][0]}; ${all[3][0]}`)).toBe(`${all[0][1]}; ${all[3][1]}`);
  expect(whyWords('Something new happened')).toBe('Something new happened');
});

const JUDGE: Record<string, Spec> = {
  Propaganda: ['Enchantment', '{2}{U}'], Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  'Grand Abolisher': ['Creature — Human Cleric', '{W}{W}', ['2', '2']], Necropotence: ['Enchantment', '{B}{B}{B}'],
};
it('P7: what attacking a player costs is on their chip before you attack', async () => {
  const g = new JudgeTable(JUDGE, [{ battlefield: ['Bear'] }, { battlefield: ['Propaganda'] }, {}]);
  for (let i = 0; i < 20 && g.snap.pending?.kind !== 'combat'; i++) g.act(g.snap.stack.priority ?? 0, { kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  const ask = () => readCombat(g.view(0), snapshotOfView(g.view(0)), g.catalog.behaviourOf);
  expect(ask()?.targets.map((t) => t.tax)).toEqual(['{2} per creature · Propaganda', undefined]);
  await es();
  expect(ask()?.targets[0].tax).toBe('{2} por criatura · Propaganda');
});
const snapshotOfView = (t: TableState) => t.rules as never;

it('P5: the rules permanents put on a player, with the card and when', async () => {
  const g = new JudgeTable(JUDGE, [{ battlefield: ['Necropotence'] }, { battlefield: ['Propaganda', 'Grand Abolisher'] }]);
  const said = (seat: number) => playerBadges(g.view(0), seat, g.catalog.behaviourOf).map((b) => b.line).join('\n');
  expect(said(0)).toMatch(/Can't cast spells.*from Grand Abolisher.*during Ana's turns/);
  expect(said(0)).toContain('Always skips the draw step · from Necropotence');
  expect(said(1)).toContain('Attacking them costs {2} per creature · from Propaganda');
  expect(playerBadges(g.view(0), 1)).toEqual([]);
  await es();
  expect(said(0)).toMatch(/de Grand Abolisher.*en los turnos de Ana/);
  expect(said(1)).toContain('Atacarle cuesta {2} por criatura · de Propaganda');
  // On the board: the chip opens the whole sentence; on the player's chip the cost is never cut ("⚔ 2").
  render(<PlayerBadges state={g.view(0)} seat={1} behaviourOf={g.catalog.behaviourOf} />);
  fireEvent.press(screen.getAllByRole('button')[0]);
  expect(screen.getAllByLabelText(/Atacarle cuesta \{2\} por criatura · de Propaganda/).length).toBeGreaterThan(0);
  expect(playerBadges(g.view(0), 1, g.catalog.behaviourOf).map(shortChip)).toContain('⚔ 2');
});

it('P11: what the engine changed or skipped is said; chores stay chores', async () => {
  const notes = ["Changed by the engine: Bear attacks Ana instead of Cara; Elf doesn't block Bird", "Bear doesn't attack: the cost wasn't paid", 'Ana skips this draw step', 'Bear died'];
  expect(notesChanged(notes)).toEqual(["The engine changed the declaration: Bear attacks Ana instead of Cara; Elf doesn't block Bird", "Bear doesn't attack: the cost wasn't paid", 'Ana skips this draw step']);
  expect(notesToDo(notes.slice(1, 3))).toEqual([]);
  await es();
  expect(notesChanged(notes)).toEqual(['El motor cambió la declaración: Bear ataca a Ana en vez de a Cara; Elf no bloquea a Bird', 'Bear no ataca: no se pagó el costo', 'Ana se salta este paso de robar']);
});

it('P12: the damage coming counts both strikes and says when it kills', async () => {
  const g = started([], ['Twin']);
  const [twin] = g.field('Twin', 1);
  const combat = { attackingSeat: 1, attackers: [{ iid: twin, defender: 0, blockedBy: [], blocked: false }], blockers: {}, struckFirst: [], damageSteps: 0 } as never;
  const at = (life: number) => { const t = withOverlay({ ...g.t, activeSeat: 1, step: 'declare_blockers' }, { combat }); return { ...t, players: t.players.map((p) => (p.seat === 0 ? { ...p, life } : p)) }; };
  expect(attackOnMe(at(40), g.behaviourOf)?.detail).toBe('Twin · 6 damage');
  const f = forecast(at(40), (at(40).rules as unknown as { overlay: RulesOverlay }).overlay, g.behaviourOf)!;
  expect(f.after[0].life).toBe(34);
  expect([...f.first]).toEqual([twin]);
  expect(attackOnMe(at(6), g.behaviourOf)?.detail).toBe('Twin · 6 damage · lethal');
  await es();
  expect(attackOnMe(at(6), g.behaviourOf)?.detail).toMatch(/ · letal$/);
});

it('P13: an icon of the turn row says itself in words when tapped', () => {
  const g = started([], []);
  render(<PlayerTurnRow state={g.t} seat={0} behaviourOf={g.behaviourOf} />);
  expect(screen.queryByTestId('this-turn-said')).toBeNull();
  const chip = screen.getAllByTestId(/^this-turn-(?!said)/).find((c) => c.props.accessibilityLabel)!;
  fireEvent.press(chip);
  expect(screen.getByTestId('this-turn-said')).toHaveTextContent(chip.props.accessibilityLabel);
});

it('P15: the dungeon says what its room does and where it leads', async () => {
  const g = started([], []);
  const t = { ...g.t, players: g.t.players.map((p) => ({ ...p, dungeon: { name: 'Lost Mine of Phandelver', room: 'Cave Entrance' } })) };
  const said = () => playerBadges(t, 0).find((b) => b.key.includes('dungeon'))?.line;
  expect(said()).toMatch(/Scry 1\. · next: Goblin Lair, Mine Tunnels$/);
  await es();
  expect(said()).toMatch(/sigue: Goblin Lair, Mine Tunnels$/);
});

it('P6: an opponent’s unspent mana is shown by colour', () => {
  const g = started([], []);
  const t = withOverlay(g.t, {}, { pool: { 1: { G: 2, R: 1 } } });
  render(<OpponentStrip state={t} mySeat={0} connected={[0, 1]} />);
  const l = screen.getByTestId('floating-1').props.accessibilityLabel as string;
  expect(l).toContain('Ana: ');
  expect(l).toMatch(/1 red mana, 2 green mana/);
});

it('P1: the log says who drew, died and was discarded, once', () => {
  const g = started(['Bear'], []);
  const [bear] = g.field('Bear');
  const drew = line(g.t, { type: 'draw', seat: 1, count: 1 });
  expect(drew).toBe('Drew a card (Ana)');
  expect(withActor(drew, 'Ana', ['Gabo', 'Ana'])).toBe('Drew a card (Ana)');
  expect(withActor('Cast Bear', 'Ana', ['Gabo', 'Ana'])).toBe('Ana: Cast Bear');
  expect(line(g.t, { type: 'move', seat: 0, iids: [bear], to: 'graveyard' })).toBe('Bear died');
  expect(line(g.t, { type: 'move', seat: 0, iids: [bear], to: 'graveyard', sacrifice: true })).toBe('Bear was sacrificed');
  const held = g.t.players[0].zones.hand[0] ?? g.t.players[0].zones.library[0];
  const t = { ...g.t, players: g.t.players.map((p) => (p.seat ? p : { ...p, zones: { ...p.zones, library: p.zones.library.filter((x) => x !== held), hand: [held] } })) };
  const name = t.defs[t.cards[held].defId].name;
  expect(line(t, { type: 'move', seat: 1, iids: [held], to: 'graveyard' })).toBe(`Discarded ${name} (${t.players[0].name})`);
  expect(line(t, { type: 'player_lost', seat: 1, reason: 'life' })).toMatch(/^Ana lost the game \(/);
});
