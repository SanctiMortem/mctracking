/**
 * The table events the engine gained (phase, choose, player_counter, token_create with tapped /
 * emblem, move with destroy) through the table server's path: they pass validation when a phone
 * sends them by hand, sync to the other seats' views, and a seat can't use them on someone else's things.
 */
import { applyPatch } from '@/game/view';
import type { ServerMessage } from '@/game/engine';
import type { CardDef, TableEvent, TableState } from '@/game/types';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const CARDS: Record<string, Spec> = {
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  Cloak: ['Enchantment — Aura', '{G}', null, 'Enchant creature'],
};
const token = (name: string, typeLine: string): CardDef => ({ id: `token:${name}`, name, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] });

/** A table whose seat 1 keeps a phone-side view built only from welcome + patches, like the app. */
function table() {
  const g = new JudgeTable(CARDS, [{ battlefield: ['Bear', 'Bear', 'Cloak'] }, { battlefield: ['Bear'] }]);
  let phone: TableState = (g.engine.welcome(1) as Extract<ServerMessage, { t: 'welcome' }>).view;
  const send = (seat: number, events: TableEvent[], viaRules = true) => {
    const { messages } = g.engine.handle(seat, viaRules ? { kind: 'rules', action: { kind: 'manual', seat, events } } : { kind: 'events', events });
    const mine = messages.get(seat);
    if (mine?.t === 'reject') return mine.reason;
    const m = messages.get(1);
    if (m?.t === 'update') phone = applyPatch(phone, m.patch);
    return null;
  };
  return { g, send, phone: () => phone };
}

it('phase out and in: validated, synced with what is attached, and the patched phone equals a fresh view', () => {
  const { g, send, phone } = table();
  const [bear] = g.find(0, 'Bear');
  const cloak = g.field(0, 'Cloak');
  expect(send(0, [{ type: 'attach', seat: 0, iid: cloak, to: bear }])).toBeNull();
  expect(send(0, [{ type: 'phase', seat: 0, iids: [bear], out: true }])).toBeNull();
  expect(phone().players[0].zones.phased).toEqual(expect.arrayContaining([bear, cloak]));
  expect(phone().players[0].zones.battlefield).not.toContain(bear);
  expect(phone().cards[bear]).toBeDefined(); // still a card the other phone can draw (faded)
  expect(phone()).toEqual(g.engine.view(1));
  // Phasing out something already phased out, or someone else's permanent, is refused.
  expect(send(0, [{ type: 'phase', seat: 0, iids: [bear], out: true }])).toMatch(/not on the battlefield/);
  expect(send(1, [{ type: 'phase', seat: 1, iids: [g.find(0, 'Bear')[0]], out: true }])).toMatch(/not yours/);
  expect(send(0, [{ type: 'phase', seat: 0, iids: [bear], out: false }])).toBeNull();
  expect(phone().players[0].zones.battlefield).toEqual(expect.arrayContaining([bear, cloak]));
  expect(phone().players[0].zones.phased ?? []).toEqual([]);
  expect(phone().cards[cloak].attachedTo).toBe(bear);
});

it('a choice remembered on a permanent, player counters, tapped tokens and emblems reach the other phone', () => {
  const { g, send, phone } = table();
  const [bear] = g.find(0, 'Bear');
  expect(send(0, [{ type: 'choose', seat: 0, iid: bear, key: 'creature_type', value: 'Elf' }])).toBeNull();
  expect(phone().cards[bear].chosen).toEqual({ creature_type: 'Elf' });
  expect(send(1, [{ type: 'choose', seat: 1, iid: bear, key: 'creature_type', value: 'Goblin' }])).toMatch(/not yours/);
  expect(send(0, [{ type: 'choose', seat: 0, iid: bear, key: 'x'.repeat(60), value: 'Elf' }])).toMatch(/Not a choice/);
  expect(send(0, [{ type: 'player_counter', seat: 0, kind: 'energy', delta: 3 }])).toBeNull();
  expect(phone().players[0].counters).toEqual({ energy: 3 });
  expect(send(0, [{ type: 'player_counter', seat: 0, kind: 'energy', delta: 0.5 }])).toMatch(/Not a counter/);
  expect(send(0, [{ type: 'token_create', seat: 0, def: token('Treasure', 'Token Artifact — Treasure'), count: 2, tapped: true }])).toBeNull();
  const treasures = phone().players[0].zones.battlefield.filter((i) => phone().cards[i].defId === 'token:Treasure');
  expect(treasures.map((i) => phone().cards[i].tapped)).toEqual([true, true]);
  expect(send(0, [{ type: 'token_create', seat: 0, def: token('Emblem — Vow', 'Emblem'), count: 1, emblem: true }])).toBeNull();
  const emblem = phone().players[0].zones.command.find((i) => phone().defs[phone().cards[i].defId].typeLine === 'Emblem');
  expect(emblem).toBeDefined();
  expect(phone()).toEqual(g.engine.view(1));
});

it('destroy by hand (a move marked destroy) goes through and the creature is in the graveyard on both phones', () => {
  const { g, send, phone } = table();
  const [bear] = g.find(0, 'Bear');
  expect(send(0, [{ type: 'move', seat: 0, iids: [bear], to: 'graveyard', destroy: true }])).toBeNull();
  expect(phone().players[0].zones.graveyard).toContain(bear);
  expect(phone()).toEqual(g.engine.view(1));
});

it('the same events with the rules engine off (plain table events) are validated the same way', () => {
  const { g, send, phone } = table();
  g.act(0, { kind: 'stop' });
  const [bear] = g.find(0, 'Bear');
  expect(send(0, [{ type: 'phase', seat: 0, iids: [bear], out: true }], false)).toBeNull();
  expect(send(1, [{ type: 'phase', seat: 1, iids: [bear], out: false }], false)).toMatch(/not yours/);
  expect(send(0, [{ type: 'choose', seat: 0, iid: bear, key: 'color', value: 'green' }], false)).toBeNull();
  expect(send(0, [{ type: 'player_counter', seat: 0, kind: 'experience', delta: 1 }], false)).toBeNull();
  expect(phone().players[0].zones.phased).toEqual([bear]);
  expect(phone().players[0].counters).toEqual({ experience: 1 });
});
