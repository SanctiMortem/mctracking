/**
 * Trigger scenarios with answers worked out from the Comprehensive Rules
 * (S1–S8 were checked by an independent judge, 2026-12-03). Each one plays
 * through the sandbox with whatever card records `card()` supplies, so the
 * same scenarios test the reader (unit tests, inline text) and the full
 * database (rules/scripts/trigger-bench.ts).
 */
import { apply } from '@/game/core';
import { currentPT } from '../state/overlay';
import { Sandbox, type SandboxCard } from './sandbox';

export type CardSource = (name: string) => SandboxCard;
export interface Check { what: string; want: unknown; got: unknown }
export interface Scenario {
  id: string;
  title: string;
  play(card: CardSource): { sandbox: Sandbox; checks: Check[] };
}

const FILLER = ['Forest', 'Forest', 'Forest'];
function table(card: CardSource, seats: [string, string[]][]): Sandbox {
  return new Sandbox(seats.map(([name, cards]) => ({ name, cards: [...cards, ...FILLER].map(card) })));
}
const c = (what: string, want: unknown, got: unknown): Check => ({ what, want, got });

export const SCENARIOS: Scenario[] = [
  {
    id: 'S1', title: 'Wrath of God on an aristocrats board (3 players)',
    play(card) {
      const g = table(card, [['Gabo', ['Blood Artist', 'Zulaport Cutthroat', 'Grizzly Bears', 'Grizzly Bears', 'Wrath of God']], ['Ana', ['Grizzly Bears', 'Cruel Celebrant']], ['Cara', []]]);
      g.put(0, 'Blood Artist', 'Zulaport Cutthroat', 'Grizzly Bears', 'Grizzly Bears');
      g.put(1, 'Grizzly Bears', 'Cruel Celebrant');
      g.chooseTargets = (_t, slot) => (slot.kind === 'player' ? [{ seat: 1 }] : []);
      g.cast(0, 'Wrath of God'); g.run();
      return { sandbox: g, checks: [
        c('Blood Artist triggers (sees itself and the rest die, 603.10a)', 6, g.triggers('Blood Artist', 0)),
        c('Zulaport triggers (only its controller\'s creatures)', 4, g.triggers('Zulaport Cutthroat', 0)),
        c('Cruel Celebrant triggers', 2, g.triggers('Cruel Celebrant', 1)),
        c('Ana\'s triggers resolve first (APNAP, 603.3b)', ['Cruel Celebrant', 'Cruel Celebrant'], g.order().slice(1, 3)),
        c('life Gabo/Ana/Cara', [48, 32, 34], g.life()),
      ] };
    },
  },
  {
    id: 'S2', title: 'Teysa Karlov doubles only her controller\'s death triggers',
    play(card) {
      const g = table(card, [['Gabo', ['Teysa Karlov', 'Zulaport Cutthroat', 'Grizzly Bears']], ['Ana', ['Blood Artist', 'Murder']]]);
      g.put(0, 'Teysa Karlov', 'Zulaport Cutthroat', 'Grizzly Bears');
      g.put(1, 'Blood Artist');
      g.cast(1, 'Murder', { t0: [{ iid: g.find(0, 'Grizzly Bears', 'battlefield') }] }); g.run();
      return { sandbox: g, checks: [
        c('Zulaport triggers', 2, g.triggers('Zulaport Cutthroat', 0)),
        c('Blood Artist triggers', 1, g.triggers('Blood Artist', 1)),
        c('resolution order', ['Murder', 'Blood Artist', 'Zulaport Cutthroat', 'Zulaport Cutthroat'], g.order()),
        c('life Gabo/Ana', [41, 39], g.life()),
      ] };
    },
  },
  {
    id: 'S3', title: 'Cast triggers resolve before the spell; a token entering sets off both Wardens',
    play(card) {
      const g = table(card, [['Gabo', ['Young Pyromancer', 'Guttersnipe', 'Soul Warden', 'Lightning Bolt']], ['Ana', ['Essence Warden']]]);
      g.put(0, 'Young Pyromancer', 'Guttersnipe', 'Soul Warden');
      g.put(1, 'Essence Warden');
      g.resolveFirst = ['Young Pyromancer'];
      g.cast(0, 'Lightning Bolt', { t0: [{ seat: 1 }] }); g.run();
      return { sandbox: g, checks: [
        c('resolution order', ['Young Pyromancer', 'Essence Warden', 'Soul Warden', 'Guttersnipe', 'Lightning Bolt'], g.order()),
        c('Gabo tokens', 1, g.tokens(0)),
        c('life Gabo/Ana', [41, 36], g.life()),
      ] };
    },
  },
  {
    id: 'S4', title: 'Panharmonicon doubles only its controller\'s enter triggers',
    play(card) {
      const g = table(card, [['Gabo', ['Panharmonicon', 'Impact Tremors', 'Soul Warden', 'Raise the Alarm']], ['Ana', ['Soul Warden']]]);
      g.put(0, 'Panharmonicon', 'Impact Tremors', 'Soul Warden');
      g.put(1, 'Soul Warden');
      g.cast(0, 'Raise the Alarm'); g.run();
      return { sandbox: g, checks: [
        c('Impact Tremors triggers', 4, g.triggers('Impact Tremors', 0)),
        c('Gabo\'s Soul Warden triggers', 4, g.triggers('Soul Warden', 0)),
        c('Ana\'s Soul Warden triggers', 2, g.triggers('Soul Warden', 1)),
        c('life Gabo/Ana', [44, 38], g.life()),
        c('Gabo tokens', 2, g.tokens(0)),
      ] };
    },
  },
  {
    id: 'S5', title: 'Sacrifice in response: Blood Artist first, then the scry, then the trigger fizzles',
    play(card) {
      const g = table(card, [['Gabo', ['Ravenous Chupacabra']], ['Ana', ['Viscera Seer', 'Grizzly Bears', 'Blood Artist']]]);
      g.put(1, 'Viscera Seer', 'Grizzly Bears', 'Blood Artist');
      const bear = g.find(1, 'Grizzly Bears', 'battlefield');
      g.chooseTargets = (t, slot) => (slot.kind === 'player' ? [{ seat: t.controller === 1 ? 0 : 1 }] : [{ iid: bear }]);
      g.cast(0, 'Ravenous Chupacabra');
      g.resolveTop(); // the creature spell; its enters trigger targets the Bear
      g.activateSacrificing(1, 'Viscera Seer', 'Grizzly Bears');
      g.run();
      return { sandbox: g, checks: [
        c('resolution order', ['Ravenous Chupacabra', 'Blood Artist', 'Viscera Seer', 'Ravenous Chupacabra[fizzled]'], g.order()),
        c('life Gabo/Ana', [39, 41], g.life()),
        c('Ana scried 1 (asked)', ['order_library'], g.asked.map((x) => x.q.kind)),
      ] };
    },
  },
  {
    id: 'S6', title: 'Esper Sentinel: only an opponent\'s first noncreature spell each turn',
    play(card) {
      const g = table(card, [['Gabo', ['Esper Sentinel', 'Divination']], ['Ana', ['Counterspell', 'Lightning Bolt']]]);
      g.put(0, 'Esper Sentinel');
      g.cast(0, 'Divination');
      const div = g.stack.items[0].id;
      g.cast(1, 'Counterspell', { t0: [{ stackId: div }] }); g.run();
      g.cast(1, 'Lightning Bolt', { t0: [{ seat: 0 }] }); g.run();
      return { sandbox: g, checks: [
        c('Sentinel triggers', 1, g.triggers('Esper Sentinel', 0)),
        c('resolution order', ['Esper Sentinel', 'Counterspell', 'Divination[countered]', 'Lightning Bolt'], g.order()),
        c('Ana is asked to pay {1}', ['pay {1}'], g.asked.map((x) => (x.q.kind === 'pay' ? `pay ${x.q.costs}` : x.q.kind))),
        c('Gabo draws 1 (Ana doesn\'t pay)', 1, g.table.players[0].zones.hand.length),
        c('life Gabo/Ana', [37, 40], g.life()),
      ] };
    },
  },
  {
    id: 'S7', title: 'Massacre Wurm: −2/−2, state-based deaths, "that player loses 2"',
    play(card) {
      const g = table(card, [['Gabo', ['Massacre Wurm']], ['Ana', ['Grizzly Bears', 'Grizzly Bears', 'Soul Warden']]]);
      g.put(1, 'Grizzly Bears', 'Grizzly Bears', 'Soul Warden');
      g.cast(0, 'Massacre Wurm'); g.run();
      return { sandbox: g, checks: [
        c('Ana\'s creatures left', 0, g.table.players[1].zones.battlefield.length),
        c('Massacre Wurm death triggers', 3, g.triggers('Massacre Wurm', 0) - 1),
        c('life Gabo/Ana', [40, 35], g.life()),
      ] };
    },
  },
  {
    id: 'S8', title: 'Kokusho: drain 5, gain what was lost',
    play(card) {
      const g = table(card, [['Gabo', ['Kokusho, the Evening Star']], ['Ana', ['Murder']]]);
      g.put(0, 'Kokusho, the Evening Star');
      g.cast(1, 'Murder', { t0: [{ iid: g.find(0, 'Kokusho, the Evening Star', 'battlefield') }] }); g.run();
      return { sandbox: g, checks: [c('life Gabo/Ana', [45, 35], g.life())] };
    },
  },
  {
    id: 'S9', title: 'Lightning Bolt kills a 2/2 by damage; Blood Artist sees it die',
    play(card) {
      const g = table(card, [['Gabo', ['Lightning Bolt']], ['Ana', ['Grizzly Bears', 'Blood Artist']]]);
      g.put(1, 'Grizzly Bears', 'Blood Artist');
      g.cast(0, 'Lightning Bolt', { t0: [{ iid: g.find(1, 'Grizzly Bears', 'battlefield') }] }); g.run();
      return { sandbox: g, checks: [
        c('the Bear is in the graveyard (704.5g)', ['Grizzly Bears'], g.table.players[1].zones.graveyard.map((i) => g.table.defs[g.table.cards[i].defId].name)),
        c('life Gabo/Ana', [39, 41], g.life()),
      ] };
    },
  },
  {
    id: 'S10', title: 'Grave Pact: the opponent chooses what to sacrifice',
    play(card) {
      const g = table(card, [['Gabo', ['Grave Pact', 'Grizzly Bears']], ['Ana', ['Grizzly Bears', 'Soul Warden', 'Murder']]]);
      g.put(0, 'Grave Pact', 'Grizzly Bears');
      g.put(1, 'Grizzly Bears', 'Soul Warden');
      g.answer = (q) => (q.kind === 'choose_objects' ? q.among.filter((i) => g.table.defs[g.table.cards[i].defId].name === 'Soul Warden') : false);
      g.cast(1, 'Murder', { t0: [{ iid: g.find(0, 'Grizzly Bears', 'battlefield') }] }); g.run();
      const names = (seat: number) => g.table.players[seat].zones.battlefield.map((i) => g.table.defs[g.table.cards[i].defId].name);
      return { sandbox: g, checks: [
        c('Ana was asked to choose', ['choose_objects'], g.asked.map((x) => x.q.kind)),
        c('Ana keeps her Bear, sacrificed Soul Warden', ['Grizzly Bears'], names(1)),
        c('Gabo keeps Grave Pact', ['Grave Pact'], names(0)),
      ] };
    },
  },
  {
    id: 'S11', title: 'Mentor of the Meek: "you may pay {1}; if you do, draw" for each small creature',
    play(card) {
      const g = table(card, [['Gabo', ['Mentor of the Meek', 'Raise the Alarm']], ['Ana', []]]);
      g.put(0, 'Mentor of the Meek');
      g.answer = (q) => q.kind === 'may';
      g.cast(0, 'Raise the Alarm'); g.run();
      return { sandbox: g, checks: [
        c('Mentor triggers', 2, g.triggers('Mentor of the Meek', 0)),
        c('Gabo draws 2', 2, g.table.players[0].zones.hand.length),
      ] };
    },
  },
  {
    id: 'S12', title: 'Upkeep triggers across players: Phyrexian Arena and Sulfuric Vortex; no first draw for the starting player',
    play(card) {
      const g = table(card, [['Gabo', ['Phyrexian Arena']], ['Ana', ['Sulfuric Vortex']]]);
      g.put(0, 'Phyrexian Arena');
      g.put(1, 'Sulfuric Vortex');
      g.goTo('upkeep', 1);
      g.run();
      const gaboUpkeep = g.order();
      g.goTo('upkeep', 2);
      g.run();
      g.goTo('main1', 2);
      return { sandbox: g, checks: [
        c('Gabo\'s upkeep: Vortex (Ana\'s) resolves before Arena (APNAP)', ['Sulfuric Vortex', 'Phyrexian Arena'], gaboUpkeep),
        c('Ana\'s upkeep: only the Vortex', ['Sulfuric Vortex', 'Phyrexian Arena', 'Sulfuric Vortex'], g.order()),
        c('hands Gabo/Ana (Gabo skips his turn-1 draw, 103.8a)', [1, 1], g.table.players.map((p) => p.zones.hand.length)),
        c('life Gabo/Ana', [37, 38], g.life()),
        c('steps of turn 1', ['untap', 'upkeep', 'draw', 'main1', 'beginning_of_combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat', 'main2', 'end', 'cleanup'],
          g.stepLog.filter((x) => x.startsWith('1:')).map((x) => x.slice(2))),
      ] };
    },
  },
  {
    id: 'S13', title: 'Giant Growth then Bolt: the Bears survive; damage and +3/+3 wear off together at cleanup',
    play(card) {
      const g = table(card, [['Gabo', ['Grizzly Bears', 'Giant Growth']], ['Ana', ['Lightning Bolt']]]);
      g.put(0, 'Grizzly Bears');
      const bear = g.find(0, 'Grizzly Bears', 'battlefield');
      g.goTo('main1', 1);
      g.cast(0, 'Giant Growth', { t0: [{ iid: bear }] }); g.run();
      g.cast(1, 'Lightning Bolt', { t0: [{ iid: bear }] }); g.run();
      const mid = { pt: currentPT(g.table.cards[bear], g.table.defs[g.table.cards[bear].defId], g.overlay), damage: g.overlay.damage[bear] };
      g.goTo('upkeep', 2);
      const after = { pt: g.table.cards[bear] && currentPT(g.table.cards[bear], g.table.defs[g.table.cards[bear].defId], g.overlay), damage: g.overlay.damage[bear] ?? 0 };
      return { sandbox: g, checks: [
        c('after the Bolt: 5/5 with 3 damage', { pt: { power: 5, toughness: 5 }, damage: 3 }, mid),
        c('Ana\'s upkeep: a 2/2 with no damage (514.2)', { pt: { power: 2, toughness: 2 }, damage: 0 }, after),
      ] };
    },
  },
  {
    id: 'S14', title: 'Ball Lightning is sacrificed at the end step; Blood Artist sees it die',
    play(card) {
      const g = table(card, [['Gabo', ['Ball Lightning', 'Blood Artist']], ['Ana', []]]);
      g.put(0, 'Ball Lightning', 'Blood Artist');
      g.goTo('end', 1);
      g.run();
      g.goTo('end', 2);
      const endTwo = g.stack.items.length;
      g.run();
      return { sandbox: g, checks: [
        c('resolution order', ['Ball Lightning', 'Blood Artist'], g.order()),
        c('Ball Lightning is in the graveyard', true, g.table.players[0].zones.graveyard.some((i) => g.table.defs[g.table.cards[i].defId].name === 'Ball Lightning')),
        c('life Gabo/Ana', [41, 39], g.life()),
        c('nothing triggers at Ana\'s end step', 0, endTwo),
      ] };
    },
  },
];

/** Put every card of a name from the library onto the battlefield (setup helper). */
export function putAll(g: Sandbox, seat: number, name: string) {
  const iids = g.table.players[seat].zones.library.filter((i) => g.table.defs[g.table.cards[i].defId].name === name);
  g.table = apply(g.table, { type: 'move', seat, iids, to: 'battlefield' });
}
