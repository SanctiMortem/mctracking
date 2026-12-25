/**
 * What a card on the table says about itself now, and why (card audit 2026-12-25, F2-F13): abilities it was given,
 * a face-down card's public facts (never its name), rules from other permanents, summoning sickness, the terms of a
 * "you may cast it", shields and where they come from, what is coming up, the commander tax, the other side of a
 * double-faced card, the next chapter. In English and Spanish. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('react-native-gesture-handler', () => {
  const chain = (): unknown => new Proxy({}, { get: () => () => chain() });
  return { Gesture: { Pan: () => chain() }, GestureDetector: ({ children }: { children: unknown }) => children };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { StyleSheet } from 'react-native';

import i18n from '@/constants/i18n';
import { apply, type TableState } from '@/game';
import { CardByHandSheet } from '@/components/table/ByHandSheet';
import { iconLines } from '@/components/table/cardIcons';
import { FocusPanel } from '@/components/table/FocusPanel';
import { layeredLines, sourcedText } from '@/components/table/layered';
import { permissionLabel, permissionsFor } from '@/components/table/mayPlay';
import { OpponentStrip } from '@/components/table/OpponentStrip';
import { pendingAll } from '@/components/table/pending';
import { chosenSubtitle, permanentStatus } from '@/components/table/playerStatus';
import { ptOf } from '@/components/table/pt';
import { CardPeek } from '@/components/table/RulesPanel';
import { ZoneBrowser } from '@/components/table/TableSheets';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { Ability, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from '../rules/liveTable';
import { BASE, rec, THAT } from '../rules/newDecksHelpers';

beforeEach(async () => { await i18n.changeLanguage('en'); });
afterEach(async () => { await i18n.changeLanguage('en'); });
const es = () => i18n.changeLanguage('es');

const EACH = { quantifier: 'each', types: ['creature'], controller: 'you' } as const;
const stat = (effect: unknown) => ({ kind: 'static', effect }) as unknown as Ability;
const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Tutor: ['Enchantment', 'Creatures you control have "{1}: Draw a card."'],
  Rampart: ['Enchantment', ''], Wall: ['Creature — Wall', 'Defender', ['0', '5'], 2, '{1}{W}'], Net: ['Enchantment', ''], Jail: ['Enchantment', ''],
  Owl: ['Creature — Owl', 'Flying', ['5', '5'], 5, '{4}{U}'],
  Saga: ['Enchantment — Saga', 'I — Draw a card.\nII, III — You gain 2 life.'],
  Station: ['Artifact — Spacecraft', 'Station\n8+ | Flying\n12+ | Draw a card.'],
};
const RECORDS = {
  Tutor: rec('Tutor', [stat({ kind: 'grant_all', what: EACH, keywords: [], abilities: [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'draw', who: 'you', amount: 1 }], isManaAbility: false }], layer: '6' })]),
  Rampart: rec('Rampart', [
    stat({ kind: 'damage_by_toughness', what: EACH }), stat({ kind: 'attack_despite_defender', what: EACH }), stat({ kind: 'extra_block', what: EACH, amount: 1 }),
    stat({ kind: 'cant', what: EACH, action: 'be_blocked', by: { quantifier: 'each', types: ['creature'], stat: { stat: 'power', op: '>=', value: 3 } } }),
  ]),
  Jail: rec('Jail', [stat({ kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you' })]),
  Net: rec('Net', [stat({ kind: 'grant_all', what: { ...EACH, controller: 'opponent' }, keywords: [], remove: ['flying'], layer: '6' })]),
};
function table(mine: string[], theirs: string[] = [], hand: string[] = []) {
  const g = new LiveTable(CARDS, [[...mine, ...hand], theirs], RECORDS);
  g.put(0, ...mine).put(1, ...theirs);
  return g.act({ kind: 'start' });
}
const over = (g: LiveTable, patch: Record<string, unknown>) => { const r = g.t.rules as unknown as { overlay: object }; g.t = { ...g.t, rules: { ...r, overlay: { ...r.overlay, ...patch } } } as unknown as TableState; };
const effects = (g: LiveTable, ...list: Record<string, unknown>[]) => over(g, { effects: list.map((e, k) => ({ until: 'end_of_turn', by: 0, seq: 9000 + k, ...e })) });
const engine = (g: LiveTable) => ({ overlay: g.snap.overlay, behaviourOf: g.behaviourOf });
const lines = (g: LiveTable, iid: string, viewer = 0) => layeredLines(g.t, iid, engine(g), viewer).map(sourcedText);
const chips = (g: LiveTable, iid: string, viewer = 0) => permanentStatus(g.t, iid, viewer).map((c) => [c.name, c.source, c.until].filter(Boolean).join(' · '));
const panel = (g: LiveTable, iid: string, more: Partial<Parameters<typeof FocusPanel>[0]> = {}) => (
  <FocusPanel state={g.t} iid={iid} mySeat={0} locked={false} maxHeight={600} dispatch={() => true} onFocus={() => {}} onMore={() => {}} onCounters={() => {}} onByHand={() => {}}
    ptLines={(x) => ptOf(g.t, x, engine(g))?.lines ?? null} iconLines={(x) => [...iconLines(g.t, x, engine(g)), ...chips(g, x)]} sourced={(x) => layeredLines(g.t, x, engine(g), 0)} {...more} />);
const said = () => JSON.stringify(screen.toJSON());

it('F3: an ability another card gave it is written on it, with the card it comes from', async () => {
  const g = table(['Bear', 'Tutor']);
  const [bear] = g.field('Bear');
  expect(lines(g, bear)).toContain('Has: “{1}: Draw a card” · from Tutor');
  await es();
  expect(lines(g, bear)).toContain('Tiene: «{1}: Draw a card» · de Tutor');
});

describe('F6: a face-down card of the computer, on the phone that holds the real card (solo)', () => {
  function hidden() {
    const g = table(['Bear'], ['Owl']);
    const [owl] = g.field('Owl', 1);
    g.t = apply(g.t, { type: 'flip', seat: 1, iid: owl, faceDown: true });
    g.t = apply(g.t, { type: 'counter', seat: 1, iid: owl, kind: '+1/+1', delta: 1 });
    // An effect it made on itself, and one it made on Gabo's Bear: both name it as their source.
    effects(g, { kind: 'regen', iid: owl, source: owl, by: 1 }, { kind: 'exile_if_dies', iid: g.field('Bear')[0], source: owl, by: 1 });
    over(g, { pumps: [{ iid: owl, power: 1, toughness: 1, until: 'end_of_turn', by: 1, seq: 9100, source: 'Owl' }] });
    expect(g.t.defs[g.t.cards[owl].defId].name).toBe('Owl'); // the name is there to leak
    return { g, owl };
  }
  const rules = (g: LiveTable, iid: string) => ({ peek: { iid, caption: 'Owl' }, showPeek: () => {}, snap: g.snap, act: () => true, pickAbility: () => {}, catalog: { behaviourOf: g.behaviourOf } }) as unknown as RulesControls;

  it.each(['en', 'es'])('its details: size, counters, By hand… and never the name (%s)', async (lang) => {
    await i18n.changeLanguage(lang);
    const { g, owl } = hidden();
    const onByHand = jest.fn();
    render(panel(g, owl, { onByHand }));
    expect(screen.getByText(lang === 'en' ? 'Face-down creature' : 'Criatura boca abajo')).toBeTruthy();
    expect(said()).toContain('4/4'); // 2/2, a +1/+1 counter, +1/+1
    expect(said()).toContain('+1/+1');
    fireEvent.press(screen.getByTestId('focus-by-hand'));
    expect(onByHand).toHaveBeenCalledWith(owl);
    expect(said()).not.toMatch(/Owl|Flying|5\/5/);
  });

  it.each(['en', 'es'])('shown large, its By hand sheet, and what it did to another card: never the name (%s)', async (lang) => {
    await i18n.changeLanguage(lang);
    const { g, owl } = hidden();
    const peek = render(<CardPeek state={g.t} rules={rules(g, owl)} lines={(x) => [...(ptOf(g.t, x, engine(g))?.lines ?? []), ...lines(g, x), ...chips(g, x)]} />);
    expect(said()).toContain('4/4');
    expect(said()).not.toMatch(/Owl|Flying/);
    peek.unmount();
    render(<CardByHandSheet state={g.t} rules={rules(g, owl)} iid={owl} onClose={() => {}} />);
    expect(screen.getByTestId('hand-tap')).toBeTruthy();
    expect(said()).not.toMatch(/Owl|Flying/);
    const bear = chips(g, g.field('Bear')[0]).join('\n');
    expect(bear).toContain(lang === 'en' ? 'Face-down creature 1' : 'Criatura boca abajo 1');
    expect(bear).not.toContain('Owl');
  });

  it('its own controller still reads the name', () => {
    const { g, owl } = hidden();
    expect(chips(g, owl, 1).join('\n')).toContain('Owl');
  });
});

it('F9: rules from other permanents are said on the creature they are about', async () => {
  const g = table(['Wall', 'Rampart', 'Net'], ['Owl']);
  const [wall] = g.field('Wall'), [owl] = g.field('Owl', 1);
  const en = lines(g, wall);
  expect(en).toEqual(expect.arrayContaining([
    'Deals combat damage equal to its toughness · from Rampart', "Can attack as though it didn't have defender · from Rampart", 'Can block 1 more creature · from Rampart',
  ]));
  expect(en.find((l) => /^Can't be blocked by creatures.*3.* · from Rampart$/.test(l))).toBeTruthy();
  expect(lines(g, owl)).toContain('Loses flying · from Net');
  await es();
  expect(lines(g, wall).find((l) => /^No puede ser bloqueada por criaturas con fuerza.*3.* · de Rampart$/.test(l))).toBeTruthy();
  expect(lines(g, owl)).toContain('Pierde flying · de Net');
});

it("F9: \"can't attack you\" says whom on the other phones, and nothing on that player's own creatures", async () => {
  const g = table(['Bear', 'Jail'], ['Owl']);
  const [bear] = g.field('Bear'), [owl] = g.field('Owl', 1);
  const on = (iid: string, viewer: number) => lines(g, iid, viewer).filter((l) => /attack|atacar/.test(l));
  expect(on(bear, 0)).toEqual([]);
  expect(on(owl, 0)).toEqual(["Can't attack you · from Jail"]);
  expect(on(owl, 1)).toEqual([`Can't attack ${g.t.players[0].name} · from Jail`]);
  await es();
  expect(on(owl, 1)).toEqual([`No puede atacar a ${g.t.players[0].name} · de Jail`]);
});

it('a short phone: the panel fits its height, so the main button is never under the bottom bar', () => {
  const g = table(['Bear']);
  const height = (id: string, k: 'height' | 'maxHeight') => Number(StyleSheet.flatten(screen.getByTestId(id).props.style)[k]);
  for (const maxHeight of [300, 330, 360]) {
    const r = render(panel(g, g.field('Bear')[0], { maxHeight, engineMore: () => ['One', 'Two', 'Three'].map((label) => ({ label, onPress: () => {} })) }));
    expect(height('focus-top', 'height') + height('focus-actions', 'maxHeight') + 32).toBeLessThanOrEqual(maxHeight);
    r.unmount();
  }
});

it('a button that is off keeps its reason on a line of its own, however long the ability is', () => {
  const g = table(['Bear']);
  const label = '−9: You get an emblem with "Whenever a creature you control deals combat damage to a player, that player loses the game."';
  render(panel(g, g.field('Bear')[0], { engineMore: () => [{ label, disabled: 'not enough loyalty', onPress: () => {} }] }));
  expect(screen.getByTestId('action-why').props.children).toMatch(/loyalty/);
});

it("an opponent's commander says what it costs them more to cast it again", async () => {
  await es();
  const g = table(['Bear'], ['Wolf']);
  const wolf = g.field('Wolf', 1)[0];
  const state = apply(apply(g.t, { type: 'move', seat: 1, iids: [wolf], to: 'command' } as never), { type: 'commander_casts', seat: 1, defId: g.t.cards[wolf].defId, delta: 2 } as never);
  render(<FocusPanel state={state} iid={wolf} mySeat={0} locked={false} maxHeight={600} dispatch={() => true} onFocus={() => {}} onMore={() => {}} onCounters={() => {}} onByHand={() => {}} />);
  expect(screen.getByTestId('focus-tax').props.children).toBe('impuesto +4');
});

it('F4: a creature that came this turn says why it cannot attack yet', async () => {
  const g = table(['Wolf'], [], ['Bear']);
  const bear = g.hand('Bear');
  g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'move', seat: 0, iids: [bear], to: 'battlefield', put: true }] });
  expect(layeredLines(g.t, bear, engine(g))[0]?.text).toMatch(/^Summoning sick/);
  expect(iconLines(g.t, bear)).toEqual([]);
  await es();
  expect(layeredLines(g.t, bear, engine(g))[0]?.text).toMatch(/^Mareo de invocación/);
});

it('F5: "you may cast it" says what it asks for, and a warped card waits for a later turn', async () => {
  const g = table(['Bear'], [], ['Ogre', 'Elf']);
  const [ogre, elf] = [g.hand('Ogre'), g.hand('Elf')];
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [ogre, elf], to: 'exile' });
  over(g, { mayPlay: [
    { iids: [ogre], seat: 0, mode: 'cast', until: 'end_of_turn', extra: '{2}', anyManaType: true, limit: 1 },
    { iids: [elf], seat: 0, mode: 'cast', until: 'permanent', warped: true, turn: g.t.turn },
  ] });
  const label = (iid: string) => permissionsFor(g.t, iid, g.behaviourOf).map((e) => permissionLabel(g.t, e, 0)).join('\n');
  expect(label(ogre)).toBe('You may cast it · this turn · costs {2} more · with mana of any type · only one of these cards');
  expect(label(elf)).toContain('from a later turn');
  expect(chips(g, ogre).join('\n')).toContain('costs {2} more · with mana of any type · only one of these cards');
  expect(chips(g, elf).join('\n')).toContain('from a later turn');
  await es();
  expect(label(ogre)).toContain('cuesta {2} más · con maná de cualquier tipo · solo una de estas cartas');
  g.t = { ...g.t, turn: g.t.turn + 1 };
  expect(label(elf)).not.toContain('desde un turno posterior');
});

it('F8: shields say where they come from and whose damage they stop, for each reader', async () => {
  const g = table(['Bear', 'Wolf'], ['Ogre']);
  const [bear] = g.field('Bear'), [wolf] = g.field('Wolf'), [ogre] = g.field('Ogre', 1);
  const theirs = { quantifier: 'each', types: ['creature'], controller: 'opponent' };
  effects(g, { kind: 'regen', iid: bear, source: wolf }, { kind: 'prevent', iid: '', toIid: bear, fromSpec: theirs, amount: 'all' }, { kind: 'prevent', iid: '', fromSpec: theirs, amount: 'all', combatOnly: true, source: wolf, sourceName: 'Wolf' });
  expect(chips(g, bear)).toEqual(expect.arrayContaining([expect.stringContaining('a regeneration shield from Wolf'), expect.stringContaining('from creatures your opponents control')]));
  expect(chips(g, bear, 1).join('\n')).toContain("from creatures Gabo's opponents control");
  expect(lines(g, ogre).join('\n')).toMatch(/The combat damage it would deal is prevented · until end of turn · from Wolf/);
  expect(lines(g, bear).join('\n')).not.toContain('prevented');
  const r = { snap: g.snap, act: () => true, pickAbility: () => {} } as unknown as RulesControls;
  await es();
  render(<CardByHandSheet state={g.t} rules={r} iid={bear} onClose={() => {}} />);
  expect(said()).toContain('un escudo de regeneración · de Wolf');
  expect(chips(g, bear).join('\n')).toContain('de criaturas que controlan tus oponentes');
});

it('F7: what is coming up is said in full, for who controls it and in Spanish', async () => {
  const g = table(['Bear'], ['Ogre']);
  const [bear] = g.field('Bear');
  const d = (id: string, controller: number, event: unknown, list: unknown[], more = {}) => ({ id, controller, source: bear, sourceName: 'Bear', event, effects: list as Effect[], objects: [bear], turn: g.t.turn, ...more });
  const draw = { kind: 'draw', who: 'you', amount: 1 };
  over(g, { delayed: [
    d('a', 0, { on: 'step', step: 'end', whose: 'next' }, [{ kind: 'sacrifice', who: 'you', what: THAT }, draw]),
    d('b', 0, { on: 'any_of', events: [{ on: 'step', step: 'main1', whose: 'your' }, { on: 'step', step: 'main2', whose: 'your' }] }, [draw]),
    d('c', 0, { on: 'deals_combat_damage_to_player', what: THAT }, [draw], { repeats: true }),
    d('e', 1, { on: 'step', step: 'upkeep', whose: 'your_next' }, [draw]),
  ] });
  const en = pendingAll(g.t, 0).map((p) => p.line);
  expect(en[0]).toMatch(/^Sacrificed · Draw .*card at the next end step$/);
  expect(en[1]).toMatch(/at your next main phase$/);
  expect(en[2]).toMatch(/whenever it deals combat damage to a player · until end of turn$/);
  expect(en[3]).toMatch(/at Ana's next upkeep$/);
  expect(pendingAll(g.t, 1)[1].line).toMatch(/at Gabo's next main phase$/);
  await es();
  const sp = pendingAll(g.t, 0).map((p) => p.line);
  expect(sp[0]).toMatch(/^Se sacrifica · Robar .*carta.* en el próximo paso final$/);
  expect(sp[2]).toMatch(/cada vez que haga daño de combate a un jugador/);
  expect(sp[3]).toMatch(/Ana roba .*mantenimiento de Ana$/);
  expect(sp.join('\n')).not.toMatch(/draw|next|when/i);
});

it("F10: an opponent's commander shows its tax", () => {
  const g = table(['Bear'], ['Hero']);
  const [hero] = g.field('Hero', 1);
  g.t = { ...g.t, cards: { ...g.t.cards, [hero]: { ...g.t.cards[hero], commander: true } } };
  const strip = () => render(<OpponentStrip state={g.t} mySeat={0} connected={[0, 1]} />);
  const none = strip();
  expect(screen.getAllByText('Hero').length).toBeGreaterThan(0);
  expect(said()).not.toContain('tax +');
  none.unmount();
  g.t = apply(g.t, { type: 'commander_casts', seat: 1, defId: g.t.cards[hero].defId, delta: 1 });
  strip();
  expect(screen.getByText('tax +2')).toBeTruthy();
});

it('F11: the other side of a double-faced card can be read, and a card in a graveyard shown large', async () => {
  const g = table(['Bear', 'Wolf']);
  const [bear] = g.field('Bear'), [wolf] = g.field('Wolf');
  const side = (name: string, oracleText: string) => ({ name, typeLine: 'Creature — Bear', oracleText, imageNormal: null, imageSmall: null, manaCost: null });
  const id = g.t.cards[bear].defId;
  g.t = { ...g.t, defs: { ...g.t.defs, [id]: { ...g.t.defs[id], faces: [side('Bear', 'Day words'), side('Night Bear', 'Night words')] as never } } };
  const p = render(panel(g, bear));
  fireEvent.press(screen.getByTestId('focus-other-side'));
  expect(said()).toContain('Night Bear');
  expect(screen.getByText('Back to this side')).toBeTruthy();
  expect(g.t.cards[bear].faceIndex).toBe(0);
  p.rerender(panel(g, wolf));
  expect(screen.queryByTestId('focus-other-side')).toBeNull();
  p.unmount();
  const peek = render(<CardPeek state={g.t} rules={{ peek: { iid: bear }, showPeek: () => {}, snap: g.snap } as unknown as RulesControls} />);
  fireEvent.press(screen.getByText('Read the other side'));
  expect(said()).toContain('Night words');
  peek.unmount();
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [bear], to: 'graveyard' });
  const onRead = jest.fn();
  await es();
  render(<ZoneBrowser state={g.t} zone="graveyard" dispatch={() => true} onClose={() => {}} commanderDefIds={new Set()} onRead={onRead} />);
  fireEvent.press(screen.getByLabelText(/^Bear/));
  fireEvent.press(screen.getByText('Leerla'));
  expect(onRead).toHaveBeenCalledWith(bear);
});

it('F12: a Saga says its next chapter, a station card its next number', async () => {
  const g = table(['Saga', 'Station']);
  const [saga] = g.field('Saga'), [station] = g.field('Station');
  const count = (iid: string, kind: string, delta: number) => { g.t = apply(g.t, { type: 'counter', seat: 0, iid, kind, delta }); };
  const lore = g.t.cards[saga].counters.lore ?? 0;
  if (lore !== 1) count(saga, 'lore', 1 - lore);
  count(station, 'charge', 8);
  const all = (iid: string) => iconLines(g.t, iid, engine(g)).join('\n');
  expect(all(saga)).toContain('chapter II next');
  expect(all(station)).toContain('next at 12');
  await es();
  expect(all(saga)).toContain('sigue el capítulo II');
  count(saga, 'lore', 2);
  expect(all(saga)).toContain('último capítulo');
  count(station, 'charge', 4);
  expect(all(station)).not.toContain('lo siguiente');
});

it('F2, F13: a chosen colour and the size lines in Spanish, and the same "is N/N" once', async () => {
  const g = table(['Bear']);
  const [bear] = g.field('Bear');
  const set = { kind: 'becomes', iid: bear, power: 4, toughness: 4, source: null };
  effects(g, set, set);
  const same = ptOf(g.t, bear, engine(g))!.lines;
  expect(new Set(same).size).toBe(same.length);
  g.t = apply(g.t, { type: 'choose', seat: 0, iid: bear, key: 'color', value: 'green' });
  expect(chosenSubtitle(g.t, g.t.cards[bear])).toContain('green');
  await es();
  expect(chosenSubtitle(g.t, g.t.cards[bear])).toContain('verde');
  expect(ptOf(g.t, bear, engine(g))!.lines.join('\n')).not.toMatch(/an effect|printed/);
});
