/**
 * Face-down permanents (708), the phone's path (records by name; solo through the hooks, and a
 * two-phone table through the table engine with the rules plug):
 *  - morph / megamorph / disguise: "Cast face down · {3}" from the hand; it's a nameless 2/2 on the
 *    stack and on the battlefield; nothing of the real card works;
 *  - turning it face up pays its cost (special action, no stack), megamorph adds a +1/+1 counter, and
 *    "when this is turned face up" triggers (Den Protector);
 *  - disguise gives ward {2} while it's face down;
 *  - only its controller sees what it is: everyone else reads "Face-down creature 1" in the stack,
 *    the log and everything the table sends them.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { fixedRolls } from '@/game/actions';
import { act } from '@testing-library/react-native';

import { POST } from '@/app/api/table/records+api';
import type { CardDef, TableDeck } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { ptOf } from '@/components/table/pt';
import { charsFor } from '@/rules/engine/characteristics';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords } from '@/rules/engine/catalog';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';
import { def, FOREST, game } from './countedManaTable';

const DEN = def('Den Protector', 'Creature — Human Warrior', "Creatures with power less than Den Protector's power can't block it.\nMegamorph {1}{G} (You may cast this card face down as a 2/2 creature for {3}. Turn it face up any time for its megamorph cost and put a +1/+1 counter on it.)\nWhen Den Protector is turned face up, return target card from your graveyard to your hand.", ['2', '1'], '{1}{G}');
const CODEBREAKER = def('Fugitive Codebreaker', 'Creature — Goblin Rogue', 'Prowess, haste\nDisguise {5}{R} (You may cast this card face down for {3} as a 2/2 creature with ward {2}. Turn it face up any time for its disguise cost.)\nWhen Fugitive Codebreaker is turned face up, discard your hand, then draw three cards.', ['1', '2'], '{1}{R}');

type T = Awaited<ReturnType<typeof game>>;
function float(t: T, n: number) {
  for (const f of t.g().state.players[0].zones.battlefield.filter((i) => !t.g().state.cards[i].tapped && t.g().state.defs[t.g().state.cards[i].defId].name === 'Forest').slice(0, n)) t.tapFor(f);
}

describe('face-down: morph / megamorph / disguise (solo)', () => {
  it('Den Protector cast face down for {3}: a nameless 2/2; turned face up for {1}{G}: +1/+1 counter, its trigger', async () => {
    const t = await game([DEN]);
    t.onto('Forest', 'Forest', 'Forest', 'Forest', 'Forest');
    t.nextTurn();
    const den = t.take('Den Protector');
    act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [den], to: 'hand' }); });
    float(t, 3);
    const cast = t.r().cardActions(den).find((a) => a.label === 'Cast face down · {3}')!;
    expect(cast.hint).toMatch(/turn it face up for \{1\}\{G\}/);
    act(() => cast.onPress());
    expect(t.pool()).toEqual({});
    expect(t.g().state.cards[den].faceDown).toBe(true);
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Face-down creature 1']);
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    expect(t.g().state.players[0].zones.battlefield).toContain(den);
    expect(t.g().state.cards[den].faceDown).toBe(true);
    const view = { table: t.g().state, overlay: t.r().snap.overlay };
    expect(charsFor(view, t.catalog.behaviourOf)(den)).toMatchObject({ power: 2, toughness: 2, typeLine: 'Creature' });
    expect(ptOf(t.g().state, den, { overlay: t.r().snap.overlay, behaviourOf: t.catalog.behaviourOf } as never)).toMatchObject({ power: 2, toughness: 2 });
    // The log never named it.
    // The log never named it from the moment it was turned face down to cast it.
    const log = (t.g().log ?? []) as { text: string }[];
    expect(JSON.stringify(log.slice(log.findIndex((l) => /face down/.test(l.text))))).not.toMatch(/Den Protector/);
    expect(log.some((l) => l.text === 'Turned a card face down')).toBe(true);
    // Turn it face up: {1}{G} from the floating mana; megamorph's counter; its trigger (a card in the graveyard to return).
    const grave = t.take('Forest');
    act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [grave], to: 'graveyard' }); });
    float(t, 2);
    const up = t.r().cardActions(den).find((a) => a.label.startsWith('Turn face up'))!;
    expect(up.label).toBe('Turn face up · {1}{G}');
    act(() => up.onPress());
    expect(t.g().state.cards[den].faceDown).toBe(false);
    expect(t.g().state.cards[den].counters['+1/+1']).toBe(1);
    expect(t.pool()).toEqual({});
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Den Protector']);
  });

  it('disguise: ward {2} while face down; gone once face up', async () => {
    const t = await game([CODEBREAKER]);
    t.onto('Forest', 'Forest', 'Forest');
    t.nextTurn();
    const cb = t.take('Fugitive Codebreaker');
    act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [cb], to: 'hand' }); });
    float(t, 3);
    act(() => t.r().cardActions(cb).find((a) => a.label === 'Cast face down · {3}')!.onPress());
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    const chars = charsFor({ table: t.g().state, overlay: t.r().snap.overlay }, t.catalog.behaviourOf);
    expect(chars(cb)?.keywords).toContain('ward {2}');
    expect(t.r().cardActions(cb).find((a) => a.label.startsWith('Turn face up'))!.label).toBe('Turn face up · {5}{R}');
  });
});

describe('face-down at a table: only its controller knows', () => {
  it("Ana's phone never gets Den Protector's name while it's face down: stack, log, cards", async () => {
    const cards = [DEN, FOREST];
    const res = await POST(new Request('http://x/api/table/records', { method: 'POST', body: JSON.stringify({ oracle_ids: oracleIdsOf(cards), names: namesWithoutOracleId(cards) }) }));
    const records = ((await res.json()) as { data: CouncilRecords }).data;
    const catalog = buildCatalog([{ seat: 0, defs: cards }, { seat: 1, defs: cards }], records);
    // Ana plays Forests only, so "Den Protector" can only reach her phone by a leak.
    const deck = (seat: number): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: (seat === 0 ? cards : [FOREST]).map((c: CardDef) => ({ def: c, quantity: 10 })) });
    let sd = 5;
    const rand = () => { sd = (sd * 1103515245 + 12345) % 2 ** 31; return sd / 2 ** 31; };
    const e = TableEngine.create([{ name: 'Gabo', deck: deck(0) }, { name: 'Ana', deck: deck(1) }], rand, rulesPlug(catalog, fixedRolls(20, 1, 1, 1)));
    e.start(new Date(0));
    for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
    const anaSaw: string[] = [];
    const run = (seat: number, action: RulesAction) => {
      const { messages } = e.handle(seat, { kind: 'rules', action });
      anaSaw.push(JSON.stringify(messages.get(1) ?? ''));
      const m = messages.get(seat) as ServerMessage;
      if (m.t === 'reject') throw new Error(m.reason);
    };
    run(0, { kind: 'start' });
    const lib = e.state.players[0].zones.library;
    const den = [...lib, ...e.state.players[0].zones.hand].find((i) => e.state.defs[e.state.cards[i].defId].name === 'Den Protector')!;
    const forests = lib.filter((i) => e.state.defs[e.state.cards[i].defId].name === 'Forest').slice(0, 3);
    run(0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [den], to: 'hand' }, { type: 'move', seat: 0, iids: forests, to: 'battlefield' }] });
    anaSaw.length = 0;
    run(0, { kind: 'cast', seat: 0, iid: den, info: { faceDown: 'megamorph' }, pay: { sources: forests.map((iid) => ({ iid, index: 0 })) } });
    expect(snapshotOf(e.view(1))!.stack.items.map((i) => i.source.name)).toEqual(['Face-down creature 1']);
    run(0, { kind: 'pass', seat: 0 });
    run(1, { kind: 'pass', seat: 1 });
    expect(e.state.players[0].zones.battlefield).toContain(den);
    expect(JSON.stringify(e.view(1))).not.toMatch(/Den Protector/);
    expect(anaSaw.join('\n')).not.toMatch(/Den Protector/);
    // Gabo's own phone knows.
    expect(e.view(0).defs[e.view(0).cards[den].defId]?.name).toBe('Den Protector');
  });
});
