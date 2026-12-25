/**
 * See and use, the second list: floating mana says whether it is kept, restricted sources say what for, totals of power,
 * a search left empty or with several cards, a revealed top card in plain view, what each order ends in, identical
 * triggers, several Treasures at once, copies and haste, a cast from the graveyard, a free cast with no target, a
 * trigger left to do by hand. In English and Spanish. Made-up cards.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null, setItemAsync: async () => {} }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
jest.mock('@/components/table/DragLayer', () => ({ DragProvider: ({ children }: { children: unknown }) => children, DraggableCard: ({ children }: { children: unknown }) => children, useDrag: () => ({ registerZone: () => () => {}, dragging: null }) }));
jest.mock('@/components/table/TableCamera', () => ({ useCamera: () => ({}), TableViewport: ({ children }: { children: unknown }) => children }));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import i18n from 'i18next';

import { BoardCard } from '@/components/table/BoardCard';
import { hintWords } from '@/components/table/actionWords';
import { keywordIcons } from '@/components/table/cardIcons';
import { NoteBanner, ZonePop } from '@/components/table/GoldfishTable';
import { ptOf } from '@/components/table/pt';
import { ManaButton, ManaSheet, payGroups, PaySheet, QuestionBody, QuestionPrompt } from '@/components/table/RulesPanel';
import { apply } from '@/game';
import { shownDef } from '@/game/faceDown';
import type { RulesControls } from '@/hooks/useRulesEngine';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { parseCost } from '@/rules/engine/mana';
import type { Question } from '@/rules/stack/resolve';
import { LiveTable, type CardSpec } from '../rules/liveTable';
import { def, game } from './countedManaTable';

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
afterEach(async () => { await i18n.changeLanguage('en'); });

const controls = (g: LiveTable, more: object = {}) => ({ snap: g.snap, act: jest.fn(), catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn(), abilitiesOf: () => [], showPeek: jest.fn(), openManaSheet: jest.fn(), floatSources: () => [], manaSheet: null, ...more }) as unknown as RulesControls;
const record = (name: string, effects: Effect[]): CardBehaviour => ({ name, faces: [{ name, abilities: [{ kind: 'spell', effects }] }] }) as unknown as CardBehaviour;
const q = (g: LiveTable) => g.question as Question & Record<string, never>;
/** Everyone passes until something is asked or the stack is empty. */
const settle = (g: LiveTable) => { for (let i = 0; i < 12 && !g.snap.pending && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! }); return g; };
const onTop = (g: LiveTable, name: string) => { const iid = g.hand(name); const e = { type: 'move' as const, seat: 0, iids: [iid], to: 'library' as const, where: 'top' as const }; g.t = apply(g.t, e); return iid; };

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Ox: ['Creature — Ox', '', ['4', '4'], 4, '{4}'],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  Charm: ['Sorcery', 'Draw a card.', undefined, 1, '{G}'],
};

describe('1. floating mana says whether it stays', () => {
  const CARDS = { ...BASE, Keeper: ['Enchantment', "You don't lose unspent red mana as steps and phases end."] as CardSpec, Hoard: ['Enchantment', 'If you would lose unspent mana, that mana becomes red instead.'] as CardSpec };
  const float = (card: string | null, ...lands: string[]) => {
    const g = new LiveTable(CARDS, [[...(card ? [card] : []), ...lands], ['Bear']]).put(0, ...(card ? [card] : []), ...lands).act({ kind: 'start' });
    for (const l of lands) g.act({ kind: 'activate', seat: 0, iid: g.field(l).find((i) => !g.t.cards[i].tapped)!, index: 0 });
    return g;
  };
  it('without a card that keeps it: the sheet says it empties, the button carries no mark', async () => {
    const g = float(null, 'Forest');
    const b = render(<ManaButton rules={controls(g)} state={g.t} />);
    expect(screen.queryByTestId('mana-kept')).toBeNull();
    b.unmount();
    await i18n.changeLanguage('es');
    render(<ManaSheet rules={controls(g, { manaSheet: true })} state={g.t} />);
    expect(screen.getByText('se vacía al terminar este paso')).toBeTruthy();
  });
  it('kept, all of it or a part, and what it becomes, with the card that says so', async () => {
    const all = float('Keeper', 'Mountain');
    const b = render(<ManaButton rules={controls(all)} state={all.t} />);
    expect(screen.getByTestId('mana-kept').props.children).toBe('kept');
    b.unmount();
    const s = render(<ManaSheet rules={controls(all, { manaSheet: true })} state={all.t} />);
    expect(screen.getByText('you keep it when steps end (Keeper)')).toBeTruthy();
    expect(screen.getByText('Tap a source: its mana stays floating as steps end')).toBeTruthy();
    s.unmount();
    const part = float('Keeper', 'Mountain', 'Forest');
    const p = render(<ManaButton rules={controls(part)} state={part.t} />);
    expect(screen.getByTestId('mana-kept').props.children).toBe('part kept');
    p.unmount();
    await i18n.changeLanguage('es');
    const red = float('Hoard', 'Forest');
    render(<ManaButton rules={controls(red)} state={red.t} />);
    expect(screen.getByLabelText(/lo conservas al terminar los pasos, como \{R\} \(Hoard\)/)).toBeTruthy();
  });
});

it('2. a source whose mana is only for some things is its own group, and says it (EN, ES)', async () => {
  const CARDS = { ...BASE, Workshop: ['Land', '{T}: Add {G}. Spend this mana only to cast creature spells.'] as CardSpec };
  const g = new LiveTable(CARDS, [['Bear', 'Forest', 'Workshop'], ['Bear']]).put(0, 'Forest', 'Workshop').act({ kind: 'start' });
  const [forest] = g.field('Forest'), [shop] = g.field('Workshop');
  const engine = { overlay: g.snap.overlay, behaviourOf: g.behaviourOf };
  const sources = [forest, shop].map((iid) => ({ iid, index: 0, makes: { G: 1 }, rank: 0 }));
  expect(payGroups(g.t, sources, engine).map((x) => x.strings ?? '')).toEqual(['', 'only for creature spells']);
  await i18n.changeLanguage('es');
  const ask = { kind: 'cast' as const, iid: g.hand('Bear'), cost: '{1}{G}', parts: parseCost('{1}{G}'), sources, suggested: [forest, shop], total: 2, lines: ['{1}{G}'] };
  const v = render(<PaySheet state={g.t} rules={controls(g, { payAsk: ask, pay: jest.fn(), closePay: jest.fn() })} />);
  expect(screen.getByText('solo para hechizos de criatura')).toBeTruthy();
  v.unmount();
  // The same words once it floats.
  g.act({ kind: 'activate', seat: 0, iid: shop, index: 0 });
  render(<ManaButton rules={controls(g)} state={g.t} />);
  expect(screen.getByText('solo para hechizos de criatura')).toBeTruthy();
});

describe('3. totals', () => {
  it('"total power 4 or less": the running total, and a card that would go over it is off', () => {
    const wipe = record('Wipe', [{ kind: 'sacrifice_rest', who: 'you', among: { quantifier: 'each', types: ['creature'] }, keep: [{ quantifier: 'any_number', types: ['creature'], totalPower: { op: '<=', value: 4 } }] }] as unknown as Effect[]);
    const g = new LiveTable({ ...BASE, Wipe: ['Sorcery', '', undefined, 0, '{0}'] }, [['Wipe', 'Bear', 'Ox', 'Elf'], ['Bear']], { Wipe: wipe }).put(0, 'Bear', 'Ox', 'Elf').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wipe'), pay: { self: true } });
    settle(g);
    const answer = jest.fn();
    render(<QuestionBody q={q(g)} state={g.t} answer={answer} />);
    fireEvent.press(screen.getByLabelText('Bear'));
    expect(screen.getByTestId('choice-total').props.children).toBe('Total power: 2 (4 or less)');
    fireEvent.press(screen.getByLabelText('Ox'));
    expect(screen.getByTestId('choice-total').props.children).toBe('Total power: 2 (4 or less)');
    fireEvent.press(screen.getByLabelText('Elf'));
    fireEvent.press(screen.getByText('Confirm (2)'));
    expect(answer).toHaveBeenCalledWith([g.field('Bear')[0], g.field('Elf')[0]]);
  });
  it('crew 3: not enough yet is said, and Confirm waits', async () => {
    const g = new LiveTable({ ...BASE, Cart: ['Artifact — Vehicle', 'Crew 3', ['3', '3'], 2, '{2}'] }, [['Cart', 'Bear', 'Elf'], ['Bear']]).put(0, 'Cart', 'Bear', 'Elf').act({ kind: 'start' });
    const cart = g.field('Cart')[0];
    const index = g.behaviourOf('Cart')!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'crew');
    g.act({ kind: 'activate', seat: 0, iid: cart, index });
    expect(q(g)).toMatchObject({ total: { stat: 'power', op: '>=', value: 3 } });
    await i18n.changeLanguage('es');
    const answer = jest.fn();
    render(<QuestionBody q={q(g)} state={g.t} answer={answer} />);
    fireEvent.press(screen.getByLabelText('Bear'));
    expect(screen.getByTestId('choice-total').props.children).toMatch(/^Fuerza total: 2/);
    expect(screen.getByTestId('choice-total-why').props.children).toBe('Aún no alcanza: elige más para confirmar');
    fireEvent.press(screen.getByLabelText('Elf'));
    expect(screen.queryByTestId('choice-total-why')).toBeNull();
  });
  it('targets with a total mana value: the question carries it', () => {
    const lift = record('Lift', [{ kind: 'destroy', what: { quantifier: 'any_number_target', count: 9, types: ['creature'], totalManaValue: { op: '<=', value: 3 } } }] as unknown as Effect[]);
    const g = new LiveTable({ ...BASE, Lift: ['Sorcery', '', undefined, 0, '{0}'] }, [['Lift', 'Bear', 'Ox', 'Elf'], ['Bear']], { Lift: lift }).put(0, 'Bear', 'Ox', 'Elf').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Lift'), pay: { self: true } });
    expect(q(g)).toMatchObject({ kind: 'choose_objects', total: { stat: 'mana_value', op: '<=', value: 3 } });
  });
});

it('4. a search: several can be picked, and taking nothing is a button', async () => {
  const g = new LiveTable({ ...BASE, Quest: ['Sorcery', 'Search your library for up to two basic land cards, put them into your hand, then shuffle.', undefined, 1, '{G}'] }, [['Quest'], ['Bear']]).act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Quest'), pay: { self: true } });
  settle(g);
  expect(q(g)).toMatchObject({ kind: 'search', max: 2 });
  const answer = jest.fn();
  const v = render(<QuestionBody q={q(g)} state={g.t} answer={answer} />);
  const forests = screen.getAllByLabelText('Forest');
  fireEvent.press(forests[0]);
  fireEvent.press(screen.getAllByLabelText('Forest')[1]);
  fireEvent.press(screen.getByText('Confirm (2)'));
  expect(answer.mock.calls[0][0]).toHaveLength(2);
  v.unmount();
  await i18n.changeLanguage('es');
  render(<QuestionBody q={q(g)} state={g.t} answer={answer} />);
  fireEvent.press(screen.getByText('No tomar nada'));
  expect(answer).toHaveBeenLastCalledWith([]);
});

it('5. a revealed top card is drawn on the closed zones button, and named', () => {
  const g = new LiveTable(BASE, [['Bear'], ['Bear']]).act({ kind: 'start' });
  onTop(g, 'Bear');
  const v = render(<ZonePop state={g.t} onLibrary={() => {}} onZone={() => {}} compact />);
  expect(screen.queryByTestId('library-top-revealed')).toBeNull();
  v.unmount();
  g.t = apply(g.t, { type: 'top_revealed', seat: 0, on: true });
  render(<ZonePop state={g.t} onLibrary={() => {}} onZone={() => {}} compact />);
  expect(screen.getByTestId('library-top-revealed')).toBeTruthy();
  expect(screen.getByLabelText(/Top card: Bear/)).toBeTruthy();
});

it('6. two replacement effects on one event: each answer says the number it ends in', async () => {
  const CARDS = { ...BASE, Doubler: ['Enchantment', 'If one or more +1/+1 counters would be put on a creature you control, twice that many +1/+1 counters are put on it instead.'] as CardSpec,
    Scales: ['Enchantment', 'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.'] as CardSpec,
    Grow: ['Sorcery', 'Put two +1/+1 counters on target creature.', undefined, 1, '{G}'] as CardSpec };
  const g = new LiveTable(CARDS, [['Doubler', 'Scales', 'Bear', 'Grow'], []]).put(0, 'Doubler', 'Scales', 'Bear').act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Grow'), pay: { self: true } });
  if (g.snap.pending?.kind === 'targets') g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0]] });
  settle(g);
  const asked = q(g) as unknown as Extract<Question, { kind: 'choose_option' }>;
  expect(asked.kind).toBe('choose_option');
  // (2 + 1) × 2 = 6; 2 × 2 + 1 = 5.
  expect(Object.fromEntries(asked.options.map((o, i) => [o.split(' ')[0], asked.optionResults![i]]))).toEqual({ Scales: [6, 6], Doubler: [5, 5] });
  const answer = jest.fn();
  const v = render(<QuestionBody q={asked} state={g.t} answer={answer} />);
  expect(screen.getByText('Result: 6')).toBeTruthy();
  v.unmount();
  await i18n.changeLanguage('es');
  render(<QuestionBody q={asked} state={g.t} answer={answer} />);
  expect(screen.getByText('Resultado: 5')).toBeTruthy();
  g.act({ kind: 'answer', seat: 0, answer: asked.optionResults!.findIndex((r) => r[0] === 6) });
  settle(g);
  expect(g.t.cards[g.field('Bear')[0]].counters['+1/+1']).toBe(6);
});

it('7. identical triggers ask no order', () => {
  const g = new LiveTable({ ...BASE, Warden: ['Creature — Cleric', 'Whenever another creature enters, you gain 1 life.', ['1', '1']] }, [['Warden', 'Warden', 'Warden', 'Bear'], []]).put(0, 'Warden', 'Warden', 'Warden').act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } });
  for (let i = 0; i < 4 && g.stackNames().includes('Bear'); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect(g.snap.pending).toBeFalsy();
  expect(g.stackNames()).toEqual(['Warden', 'Warden', 'Warden']);
});

it('8. several Treasures at once: one tap uses as many as the cost still needs, no colour asked', () => {
  const names = ['Gem', 'Gem', 'Gem', 'Gem'];
  const g = new LiveTable({ ...BASE, Gem: ['Artifact — Treasure', '{T}, Sacrifice this artifact: Add one mana of any color.'] }, [['Ox', ...names], []]).put(0, ...names).act({ kind: 'start' });
  const gems = g.field('Gem');
  const pay = jest.fn();
  const ask = { kind: 'cast' as const, iid: g.hand('Ox'), cost: '{3}', parts: parseCost('{3}'), sources: gems.map((iid) => ({ iid, index: 0, makes: { any: 1 }, options: ['W', 'U', 'B', 'R', 'G'], rank: 8 })), suggested: null, total: 3, lines: ['{3}'] };
  render(<PaySheet state={g.t} rules={controls(g, { payAsk: ask, pay, closePay: jest.fn() })} />);
  fireEvent.press(screen.getByLabelText('Use 3 more at once: Gem'));
  expect(screen.queryByText('Use 3')).toBeNull();
  fireEvent.press(screen.getByText('Tap 3 and cast'));
  expect(pay).toHaveBeenCalledWith(ask, { sources: gems.slice(0, 3), colors: {} });
});

it('9. a token copy says it is a copy and shows its size now; a creature given haste shows it', () => {
  const g = new LiveTable({ ...BASE, Rally: ['Sorcery', 'Creatures you control get +1/+0 and gain haste until end of turn.', undefined, 1, '{G}'] }, [['Bear', 'Rally'], []]).put(0, 'Bear').act({ kind: 'start' });
  const [bear] = g.field('Bear');
  g.t = apply(g.t, { type: 'copy', seat: 0, iid: bear });
  const copy = g.field('Bear').find((i) => i !== bear)!;
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Rally'), pay: { self: true } });
  settle(g);
  const engine = { overlay: g.snap.overlay, behaviourOf: g.behaviourOf };
  expect(keywordIcons(g.t, copy, engine).map((k) => k.name.toLowerCase())).toContain('haste');
  const draw = (iid: string) => <BoardCard def={shownDef(g.t, g.t.cards[iid])} card={g.t.cards[iid]} width={100} pt={ptOf(g.t, iid, engine)} keywords={keywordIcons(g.t, iid, engine)} />;
  const v = render(draw(copy));
  expect(screen.getByTestId('copy-badge')).toBeTruthy();
  expect(screen.getByText('3/2')).toBeTruthy();
  v.unmount();
  render(draw(bear));
  expect(screen.queryByTestId('copy-badge')).toBeNull();
});

it('10. a card castable from the graveyard by another card says from where and by which card', async () => {
  const LICH = def('Grave Reader', 'Creature — Zombie', '', ['1', '1'], '{B}');
  const t = await game([LICH]);
  const catalog = t.catalog as { behaviourOf: (id: string) => CardBehaviour | null }, own = catalog.behaviourOf;
  const reads = { name: LICH.name, faces: [{ name: LICH.name, abilities: [{ kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'each', types: ['creature'], noun: 'card' }, zone: 'graveyard', mode: 'cast' } }] }] } as unknown as CardBehaviour;
  catalog.behaviourOf = (id) => (id === LICH.name ? reads : own(id));
  t.onto('Grave Reader', 'Forest', 'Forest');
  t.nextTurn();
  const bear = t.take('Grizzly Bears');
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [bear], to: 'graveyard' }); });
  const cast = t.r().cardActions(bear).find((a) => a.label === 'Cast')!;
  expect(cast.disabled).toBeUndefined();
  expect(cast.hint).toBe('from your graveyard (Grave Reader)');
  await i18n.changeLanguage('es');
  expect(hintWords(cast.hint)).toMatch(/cementerio.*Grave Reader/);
});

it('11. cascade into a card with no legal target: said before the yes; with a target, nothing is said', async () => {
  const CARDS = { ...BASE, Rush: ['Enchantment', 'Cascade', undefined, 4, '{4}'] as CardSpec, Shock: ['Instant', 'Shock deals 2 damage to target creature.', undefined, 1, '{R}'] as CardSpec };
  const run = (withBear: boolean) => {
    const g = new LiveTable(CARDS, [['Rush', 'Shock', ...(withBear ? ['Bear'] : [])], []]);
    if (withBear) g.put(0, 'Bear');
    g.act({ kind: 'start' });
    const shock = onTop(g, 'Shock');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rush'), pay: { self: true } });
    settle(g);
    expect((q(g) as unknown as { among: string[] }).among).toEqual([shock]);
    return { g, shock };
  };
  const { g, shock } = run(false);
  expect(Object.keys(q(g).noCast ?? {})).toEqual([shock]);
  // (Nothing of it in what every player reads.)
  expect(JSON.stringify(g.snap.pending)).not.toContain('noCast');
  const v = render(<QuestionPrompt state={g.t} rules={controls(g)} />);
  expect(screen.getByText("Shock can't be cast now: no legal target. If you choose to, it isn't cast.")).toBeTruthy();
  v.unmount();
  await i18n.changeLanguage('es');
  render(<QuestionPrompt state={g.t} rules={controls(g)} />);
  expect(screen.getByText(/^Shock no se puede lanzar ahora: .*objetivo.*Si lo eliges, no se lanza\.$/)).toBeTruthy();
  expect(q(run(true).g).noCast).toBeUndefined();
});

it('12. a trigger the engine can not carry out: when it happens, a line names the card', async () => {
  const g = new LiveTable({ ...BASE, Oddity: ['Enchantment', 'Whenever a creature enters, juggle three oranges.'] }, [['Oddity', 'Bear'], []]).put(0, 'Oddity').act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } });
  settle(g);
  const said = g.snap.notes.filter((n) => /Oddity/.test(n));
  expect(said.join(' | ')).toMatch(/by hand/);
  render(<NoteBanner byHand={said} state={g.t} onSee={() => {}} onDone={() => {}} />);
  expect(screen.getByText(/Oddity/)).toBeTruthy();
});
