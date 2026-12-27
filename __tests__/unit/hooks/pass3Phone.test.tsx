jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

/**
 * What the engine gained in the third pass and the phone must show or send (solo, through the
 * hooks; made-up cards):
 *  - mana kept apart from the floating pool (106.6) is drawn beside the pool with a few words,
 *    the pay sheet says what it does for this cost, and paying with it works;
 *  - a modal double-faced card's back face is offered with its own name and cost, and the pay
 *    sheet asks for THAT cost (a deck loaded before faces had costs: paid by hand, as before);
 *  - dividing a spell's damage or counters: each gets at least 1, the total must add up;
 *  - saddled, exerted, a Room's doors by name, linked exiles, prevention shields, face-down
 *    permanents and stun / shield / finality counters read in plain words.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { counterIcons } from '@/components/table/cardIcons';
import { permanentStatus, playerBadges } from '@/components/table/playerStatus';
import { ManaSheet, PaySheet, QuestionBody, RulesBar } from '@/components/table/RulesPanel';
import { tiedLabel } from '@/components/table/tiedMana';
import { tw } from '@/components/table/words';
import type { CardDef, TableState } from '@/game';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { defaultAnswer } from '@/rules/engine/sandbox';
import type { Question } from '@/rules/stack/resolve';
import type { RulesOverlay } from '@/rules/state/overlay';

import { BEAR, def, game } from './countedManaTable';

const HEIRLOOM = def('Heirloom', 'Artifact', '{T}: Add {G}. Spend this mana only to cast creature spells.', null, '{1}');
const RITE = def('Green Rite', 'Sorcery', 'You gain 1 life.', null, '{G}');
const ROOM = def('Quiet Study // Grand Hall', 'Enchantment — Room // Enchantment — Room', 'When you unlock this door, you gain 3 life.\n//\nCreatures you control get +1/+1.', null, '{1}{G} // {2}{G}');
const face = (name: string, typeLine: string, manaCost?: string) => ({ name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, ...(manaCost ? { manaCost } : {}) });
/** A modal double-faced card: a creature in front, an artifact behind with its own cost. */
const modal = (backCost?: string): CardDef => ({ ...def('Grove Warden // Warden Shield', 'Creature — Elf', '', ['1', '1'], '{G}'), faces: [face('Grove Warden', 'Creature — Elf', '{G}'), face('Warden Shield', 'Artifact', backCost)] });

type T = Awaited<ReturnType<typeof game>>;
const toHand = (t: T, name: string) => { const iid = t.take(name); act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [iid], to: 'hand' }); }); return iid; };
const action = (t: T, iid: string, label: string) => t.r().cardActions(iid).find((a) => a.label === label)!;
const withOverlay = (s: TableState, patch: Partial<RulesOverlay>): TableState => ({ ...s, rules: { ...(s.rules as object), overlay: { ...(s.rules as unknown as { overlay: RulesOverlay }).overlay, ...patch } } as TableState['rules'] });

describe('mana kept apart from the pool', () => {
  it('shows beside the pool with what it is for; the pay sheet uses it first for a creature and not for a sorcery; paying works', async () => {
    const t = await game([HEIRLOOM, RITE]);
    const [heirloom, forest] = t.onto('Heirloom', 'Forest');
    t.nextTurn();
    const bear = toHand(t, BEAR.name);
    const rite = toHand(t, RITE.name);
    expect(t.tapFor(heirloom)).toBe(true);
    expect(t.pool()).toEqual({});
    expect(t.r().snap.tied?.['0']).toHaveLength(1);
    expect(tiedLabel(t.r().snap.tied!['0'][0])).toBe('only for creature spells');
    // The bar: its own framed pips, read out with its restriction.
    const bar = render(<RulesBar state={t.g().state} rules={t.r()} onStack={() => {}} />);
    expect(screen.getByTestId('tied-mana')).toBeTruthy();
    expect(screen.getByLabelText(/Kept apart: 1 green mana, only for creature spells/)).toBeTruthy();
    bar.unmount();
    // The Mana sheet lists it under the floating mana, with the card that made it.
    act(() => t.r().openManaSheet(true));
    const sheet = render(<ManaSheet state={t.g().state} rules={t.r()} />);
    expect(screen.getByText(/only for creature spells · Heirloom/)).toBeTruthy();
    sheet.unmount();
    act(() => t.r().openManaSheet(null));
    // A sorcery: it can't pay; the whole cost is still asked for.
    act(() => action(t, rite, 'Cast').onPress());
    expect(t.r().payAsk).toMatchObject({ total: 1, tied: [{ pays: 'no', used: 0, label: 'only for creature spells' }] });
    const no = render(<PaySheet state={t.g().state} rules={t.r()} />);
    expect(screen.getByText("can't pay for this")).toBeTruthy();
    no.unmount();
    act(() => t.r().closePay());
    // A creature: it pays first; one more mana is asked for, and paying spends it.
    act(() => action(t, bear, 'Cast').onPress());
    expect(t.r().payAsk).toMatchObject({ total: 1, tied: [{ pays: 'yes', used: 1 }] });
    const yes = render(<PaySheet state={t.g().state} rules={t.r()} />);
    expect(screen.getByText('pays 1 of this first')).toBeTruthy();
    fireEvent.press(screen.getByText('Tap 1 and cast'));
    yes.unmount();
    expect(t.r().error).toBeNull();
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual([BEAR.name]);
    expect(t.g().state.cards[forest].tapped).toBe(true);
    expect(t.r().snap.tied?.['0'] ?? []).toEqual([]);
    expect(t.pool()).toEqual({});
  });

  it('sims-05: "any colour" kept apart pays the colour the lands can\'t: the sheet asks for the Forest only, and casts', async () => {
    const PRISM = def('Prism', 'Artifact', '{T}: Add one mana of any color. Spend this mana only to cast creature spells.', null, '{1}');
    const HYBRID = def('Marsh Bear', 'Creature — Bear', '', ['2', '2'], '{G}{B}');
    const t = await game([PRISM, HYBRID]);
    const [prism, forest] = t.onto('Prism', 'Forest');
    t.nextTurn();
    const bear = toHand(t, HYBRID.name);
    expect(t.tapFor(prism)).toBe(true);
    const q = t.r().snap.private['0']?.question as { kind: string; options: string[] }; // Its colour is chosen as it is made (106.1b).
    act(() => { t.r().act({ kind: 'answer', seat: 0, answer: q.options.indexOf('{B}') }); });
    act(() => action(t, bear, 'Cast').onPress());
    expect(t.r().payAsk).toMatchObject({ total: 1, tied: [{ pays: 'yes', used: 1 }] });
    const sheet = render(<PaySheet state={t.g().state} rules={t.r()} />);
    fireEvent.press(screen.getByText('Tap 1 and cast'));
    sheet.unmount();
    expect(t.r().error).toBeNull();
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual([HYBRID.name]);
    expect(t.g().state.cards[forest].tapped).toBe(true);
    expect(t.pool()).toEqual({});
  });

  it('labels: what it is for, what it gives, how long it stays', () => {
    expect(tiedLabel({ persists: 'end_of_turn' })).toBe('stays until end of turn');
    expect(tiedLabel({ only: 'Dragon spells', grantsSpell: { cantBeCountered: true } })).toBe("only for Dragon spells · the spell it pays for can't be countered");
    expect(tiedLabel({ spendOnly: 'activate abilities' })).toBe('only to activate abilities');
    expect(tiedLabel({})).toBe('Kept apart');
  });
});

describe("a modal double-faced card's back face", () => {
  it('is offered with its name and cost; the sheet asks for the back cost, and paying it casts that face', async () => {
    const card = modal('{2}{G}');
    const t = await game([card]);
    const forests = t.onto('Forest', 'Forest', 'Forest', 'Forest');
    t.nextTurn();
    const iid = toHand(t, card.name);
    const back = action(t, iid, 'Cast Warden Shield');
    expect(back.hint).toBe('the back face · {2}{G}');
    expect(back.disabled).toBeUndefined();
    act(() => back.onPress());
    expect(t.r().payAsk).toMatchObject({ kind: 'cast', cost: '{2}{G}', total: 3, backFace: { name: 'Warden Shield' } });
    const sheet = render(<PaySheet state={t.g().state} rules={t.r()} />);
    expect(screen.getByText('Pay to cast Warden Shield')).toBeTruthy();
    expect(screen.getByLabelText('Cost {2}{G}')).toBeTruthy();
    fireEvent.press(screen.getByText('Tap 3 and cast'));
    sheet.unmount();
    expect(t.r().error).toBeNull();
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Warden Shield']);
    expect(forests.filter((f) => t.g().state.cards[f].tapped)).toHaveLength(3);
    expect(t.pool()).toEqual({});
    expect(t.r().snap.notes.join('\n')).not.toMatch(/pay it by hand/);
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    expect(t.g().state.players[0].zones.battlefield).toContain(iid);
    expect(t.g().state.cards[iid].faceIndex).toBe(1);
  });

  it('a deck loaded before faces carried costs: cast with the cost paid by hand, said in words', async () => {
    const card = modal();
    const t = await game([card]);
    t.onto('Forest');
    t.nextTurn();
    const iid = toHand(t, card.name);
    const back = action(t, iid, 'Cast Warden Shield');
    expect(back.hint).toBe('the back face · pay its cost by hand');
    act(() => back.onPress());
    expect(t.r().payAsk).toBeNull();
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Warden Shield']);
    expect(t.r().snap.notes.join('\n')).toMatch(/pay it by hand/);
  });
});

describe('dividing among several (601.2d)', () => {
  const q: Extract<Question, { kind: 'divide' }> = { kind: 'divide', seat: 0, total: 5, parts: [{ id: 'a', label: 'Bear' }, { id: 'b', label: 'Elf' }, { id: 'p1', label: 'Ana' }], preset: [2, 2, 1], text: 'You: Fire Rain — divide 5 damage (at least 1 each)' };

  it('each one keeps at least 1, the total must add up, and the answer is the amounts', () => {
    const answer = jest.fn();
    render(<QuestionBody q={q} state={{ cards: {}, defs: {}, players: [] } as unknown as TableState} answer={answer} />);
    expect(screen.getByText('All 5 assigned')).toBeTruthy();
    // Ana has 1: it can't go to 0.
    expect(screen.getByLabelText('Ana minus 1').props.accessibilityState?.disabled ?? screen.getByLabelText('Ana minus 1').props.disabled).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Bear minus 1'));
    expect(screen.getByText('1 left to assign')).toBeTruthy();
    fireEvent.press(screen.getByText('Confirm the division'));
    expect(answer).not.toHaveBeenCalled(); // 4 of 5: not sent
    fireEvent.press(screen.getByLabelText('Ana plus 1'));
    fireEvent.press(screen.getByText('Confirm the division'));
    expect(answer).toHaveBeenCalledWith([1, 2, 2]);
  });

  it('combat damage keeps its own words and may give a blocker nothing', () => {
    const answer = jest.fn();
    const combat: Extract<Question, { kind: 'divide' }> = { ...q, parts: [{ id: 'a', label: 'Bear', need: 2 }, { id: 'p1', label: 'Ana', past: true }], total: 3, preset: [3, 0], text: "You: divide Wurm's 3 damage — trample: lethal to each blocker first (702.19b)" };
    render(<QuestionBody q={combat} state={{ cards: {}, defs: {}, players: [] } as unknown as TableState} answer={answer} />);
    fireEvent.press(screen.getByText('Deal combat damage'));
    expect(answer).toHaveBeenCalledWith([3, 0]);
  });

  it('"Let the engine choose" for a look at the top cards never takes a card and sends it away too', () => {
    const dig: Question = { kind: 'dig', seat: 0, cards: ['a', 'b', 'c'], fit: ['a', 'b'], min: 1, max: 1, to: 'hand', rest: 'bottom_any_order', reveal: false, text: 'look' };
    expect(defaultAnswer(dig)).toEqual({ top: ['a'], away: ['b', 'c'] });
  });
});

describe('state in plain words', () => {
  it('saddled and exerted for as long as they matter; a Room names its doors, locked and unlocked', async () => {
    const t = await game([ROOM]);
    const [bear] = t.onto(BEAR.name);
    const [room] = t.onto(ROOM.name);
    const turn = t.g().state.turn;
    act(() => { t.g().dispatch([{ type: 'choose', seat: 0, iid: bear, key: 'saddled', value: String(turn) }, { type: 'choose', seat: 0, iid: bear, key: 'exerted', value: String(turn) }, { type: 'choose', seat: 0, iid: room, key: 'door1', value: '1' }]); });
    const names = (iid: string) => permanentStatus(t.g().state, iid).map((s) => s.name);
    expect(names(bear)).toEqual(expect.arrayContaining(['Saddled', 'Exerted']));
    // Never the raw note ("3 · chosen saddled").
    expect(names(bear).join(' ')).not.toMatch(/\d/);
    expect(names(room)).toEqual(['Locked: Quiet Study', 'Unlocked: Grand Hall']);
    expect(permanentStatus(t.g().state, room)[0].source).toBe("unlock it for {1}{G} from the card's menu");
    // A later turn: saddled ended with its turn (702.171b); exerted ended once its controller's untap step came.
    const later = { ...t.g().state, turn: turn + 1 };
    expect(permanentStatus(later, bear).map((s) => s.name)).toEqual([]);
  });

  it('linked exile, prevention shields on a permanent and a player, "exiled if it would die", face down, counters with rules', async () => {
    const t = await game();
    const [bear, elf] = t.onto(BEAR.name, 'Elvish Mystic');
    const exiled = t.take(BEAR.name);
    act(() => { t.g().dispatch([{ type: 'move', seat: 0, iids: [exiled], to: 'exile' }, { type: 'flip', seat: 0, iid: elf, faceDown: true }]); });
    const base = { until: 'end_of_turn' as const, seq: 1, turn: 1 };
    const s = withOverlay(t.g().state, {
      exiledWith: { [exiled]: bear },
      effects: [
        { ...base, kind: 'prevent', iid: '', toIid: bear, amount: 3, sourceName: 'Healing Salve' },
        { ...base, seq: 2, kind: 'prevent', iid: '', toSeat: 0, amount: 'all', combatOnly: true, sourceName: 'Fog' },
        { ...base, seq: 3, kind: 'exile_if_dies', iid: bear },
      ] as RulesOverlay['effects'],
    });
    const lines = (iid: string) => permanentStatus(s, iid).map((x) => [x.name, x.source, x.until].filter(Boolean).join(' · '));
    expect(lines(exiled)).toEqual([`Exiled with ${BEAR.name} · that card's abilities refer to it`]);
    expect(lines(bear)).toEqual(expect.arrayContaining([
      `Holds 1 exiled · ${BEAR.name}`,
      'Damage shield · Prevents the next 3 damage · from Healing Salve · until end of turn',
      'Exiled if it would die · instead of going to the graveyard · until end of turn',
    ]));
    expect(lines(elf)).toEqual(['Face down · a 2/2 with no name; only you may look at it']);
    expect(permanentStatus(s, elf, 1).map((x) => x.source)).toEqual(['a 2/2 with no name; only its controller may look at it']);
    expect(playerBadges(s, 0).map((b) => b.line)).toEqual(['Prevents all combat damage · from Fog · until end of turn']);
    // Engine off: the plain count, as before.
    expect(counterIcons({ counters: { stun: 2 } }).map((c) => c.line)).toEqual(['2 stun counters']);
    expect(permanentStatus({ ...t.g().state, rules: undefined }, elf)).toEqual([]);
    expect(counterIcons({ counters: { stun: 2, shield: 1, finality: 1 } }, true).map((c) => c.line)).toEqual([
      '2 stun counters · instead of untapping, one is removed',
      '1 shield counter · the next damage or destruction removes one instead',
      '1 finality counter · exiled if it would die',
    ]);
  });
});

describe('words in both languages', () => {
  const keys = (o: unknown, at = ''): string[] => (o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => keys(v, at ? `${at}.${k}` : k)) : [at]);
  it('every table string exists in English and Spanish with the same values to fill in', () => {
    const e = (en as { table: unknown }).table, s = (es as { table: unknown }).table;
    expect(keys(s)).toEqual(keys(e));
    const at = (o: unknown, k: string) => k.split('.').reduce<unknown>((x, p) => (x as Record<string, unknown>)[p], o) as string;
    for (const k of keys(e)) expect([k, (at(s, k).match(/\{\{\w+\}\}/g) ?? []).sort()]).toEqual([k, (at(e, k).match(/\{\{\w+\}\}/g) ?? []).sort()]);
    expect(tw('status.locked', { name: 'Grand Hall' })).toBe('Locked: Grand Hall');
    expect(tw('no.such.key')).toBe('no.such.key');
  });
});

describe('split cards with aftermath, and Omens, on the card menu', () => {
  const AFTER = def('Spring // Mind', 'Sorcery // Sorcery', 'You gain 2 life.\n//\nAftermath (Cast this spell only from your graveyard. Then exile it.)\nDraw two cards.', null, '{2}{G} // {4}{U}{U}');
  const OMEN = def('Scout Drake // Far Sight', 'Creature — Dragon // Sorcery — Omen', 'Flying\n//\nDraw a card.', ['2', '2'], '{2}{G} // {G}');

  it('the aftermath half is greyed out in the hand with why, and offered from the graveyard; an Omen says it is shuffled away', async () => {
    const t = await game([AFTER, OMEN]);
    t.onto('Forest', 'Forest');
    t.nextTurn();
    const split = toHand(t, AFTER.name);
    expect(action(t, split, 'Cast').disabled).toBeUndefined();
    expect(action(t, split, 'Cast Mind').disabled).toMatch(/only from your graveyard/);
    act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [split], to: 'graveyard' }); });
    expect(action(t, split, 'Cast Mind')).toMatchObject({ disabled: undefined, hint: 'Mind {4}{U}{U} · aftermath: from your graveyard, then exiled' });
    const omen = toHand(t, OMEN.name);
    expect(action(t, omen, 'Cast Far Sight').hint).toBe('Omen {G} · then shuffled into your library');
  });
});

describe('mana for creature spells and an adventurer card', () => {
  const ROGUE = def('Sly Rogue // Quick Theft', 'Creature — Faerie Rogue // Sorcery — Adventure', 'Flying\n//\nYou gain 3 life.', ['3', '1'], '{1}{G}{G} // {G}');

  it("pays for the creature half, not for its Adventure (709.3b: the half's own types)", async () => {
    const t = await game([HEIRLOOM, ROGUE]);
    const [heirloom] = t.onto('Heirloom', 'Forest', 'Forest');
    t.nextTurn();
    const rogue = toHand(t, ROGUE.name);
    expect(t.tapFor(heirloom)).toBe(true);
    act(() => action(t, rogue, 'Cast Quick Theft').onPress());
    expect(t.r().payAsk).toMatchObject({ half: 1, total: 1, tied: [{ pays: 'no', used: 0 }] });
    act(() => t.r().closePay());
    act(() => action(t, rogue, 'Cast').onPress());
    expect(t.r().payAsk).toMatchObject({ half: 0, total: 2, tied: [{ pays: 'yes', used: 1 }] });
  });
});

describe('a land on the back of a modal double-faced card', () => {
  const PATH: CardDef = { ...def('Timber Path // Stone Path', 'Sorcery', 'You gain 2 life.', null, '{1}{G}'), faces: [{ ...face('Timber Path', 'Sorcery', '{1}{G}'), oracleText: 'You gain 2 life.' }, { ...face('Stone Path', 'Land'), oracleText: '{T}: Add {G}.' }] };

  it('is played from the hand with that face up; not offered from the graveyard (712.8a) or from exile without a grant', async () => {
    const t = await game([PATH]);
    t.nextTurn();
    const inHand = toHand(t, PATH.name);
    const exiled = t.take(PATH.name);
    const buried = t.take(PATH.name);
    act(() => { t.g().dispatch([{ type: 'move', seat: 0, iids: [exiled], to: 'exile' }, { type: 'move', seat: 0, iids: [buried], to: 'graveyard' }]); });
    const labels = (iid: string) => t.r().cardActions(iid).map((a) => a.label);
    expect(labels(inHand)).toContain('Play as land: Stone Path');
    expect(labels(buried)).not.toContain('Play as land: Stone Path');
    expect(labels(exiled)).not.toContain('Play as land: Stone Path');
    act(() => action(t, inHand, 'Play as land: Stone Path').onPress());
    expect(t.r().error).toBeNull();
    expect(t.g().state.players[0].zones.battlefield).toContain(inHand);
    expect(t.g().state.cards[inHand].faceIndex).toBe(1);
  });

  // As the deck loader builds them: the joined type line ("Instant // Land"), each face's own.
  const AMBUSH: CardDef = { ...def('Thorn Ambush // Thorn Vale', 'Instant // Land', '', null, '{1}{G}'), faces: [{ ...face('Thorn Ambush', 'Instant', '{1}{G}'), oracleText: 'You gain 2 life.' }, { ...face('Thorn Vale', 'Land'), oracleText: 'Thorn Vale enters tapped.\n{T}: Add {G}.' }] };
  const TWIN: CardDef = { ...def('Sun Path // Moon Path', 'Land // Land', '', null, ''), faces: [{ ...face('Sun Path', 'Land'), oracleText: '{T}: Add {W}.' }, { ...face('Moon Path', 'Land'), oracleText: '{T}: Add {U}.' }] };
  const TURNING: CardDef = { ...def('Sunken Map // Sunken Vault', 'Enchantment // Land', '', null, '{1}{U}'), faces: [{ ...face('Sunken Map', 'Enchantment', '{1}{U}'), oracleText: 'At the beginning of your upkeep, you may transform this enchantment.' }, { ...face('Sunken Vault', 'Land'), oracleText: '{T}: Add {U}.' }] };

  it('a real "Instant // Land" card: both "Cast Thorn Ambush" and "Play as land: Thorn Vale", the land enters tapped with its own face', async () => {
    const t = await game([AMBUSH]);
    t.nextTurn();
    const iid = toHand(t, AMBUSH.name);
    const labels = t.r().cardActions(iid).map((a) => a.label);
    expect(labels).toEqual(expect.arrayContaining(['Cast Thorn Ambush', 'Play as land: Thorn Vale']));
    expect(labels).not.toContain('Play land');
    expect(action(t, iid, 'Cast Thorn Ambush').disabled).toBeUndefined();
    act(() => action(t, iid, 'Play as land: Thorn Vale').onPress());
    expect(t.r().error).toBeNull();
    expect(t.g().state.cards[iid]).toMatchObject({ faceIndex: 1, tapped: true });
  });

  it('the land drop used, or not the time: the land option stays, greyed out with why (305.1-2); an instant front is still castable', async () => {
    const t = await game([AMBUSH]);
    t.nextTurn();
    const iid = toHand(t, AMBUSH.name);
    const forest = toHand(t, 'Forest');
    act(() => { t.r().act({ kind: 'play_land', seat: 0, iid: forest }); });
    const land = action(t, iid, 'Play as land: Thorn Vale');
    expect(land.disabled).toMatch(/already played your land/);
    expect(action(t, iid, 'Cast Thorn Ambush').disabled).toBeUndefined();
  });

  it('with a spell on the stack the land option is greyed out (305.1: main phase, empty stack)', async () => {
    const t = await game([AMBUSH, RITE]);
    t.nextTurn();
    const iid = toHand(t, AMBUSH.name);
    const rite = toHand(t, RITE.name);
    act(() => { t.r().act({ kind: 'cast', seat: 0, iid: rite, pay: { self: true } }); });
    expect(t.r().snap.stack.items).toHaveLength(1);
    expect(action(t, iid, 'Play as land: Thorn Vale').disabled).toMatch(/stack is empty/);
  });

  it('a land // land card offers each face as a land; a transforming card with a land back is only its front (712.8a)', async () => {
    const t = await game([TWIN, TURNING]);
    t.nextTurn();
    const twin = toHand(t, TWIN.name);
    const turning = toHand(t, TURNING.name);
    expect(t.r().cardActions(twin).map((a) => a.label)).toEqual(expect.arrayContaining(['Play as land: Sun Path', 'Play as land: Moon Path']));
    const tl = t.r().cardActions(turning).map((a) => a.label);
    expect(tl).toContain('Cast');
    expect(tl.some((l) => /land/i.test(l))).toBe(false);
    // The engine refuses it too.
    let ok = true;
    act(() => { ok = t.r().act({ kind: 'play_land', seat: 0, iid: turning, face: 1 }); });
    expect(ok).toBe(false);
    expect(t.r().error).toMatch(/712\.8a/);
    act(() => action(t, twin, 'Play as land: Moon Path').onPress());
    expect(t.g().state.cards[twin].faceIndex).toBe(1);
  });
});
