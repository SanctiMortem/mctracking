/**
 * A busy table for measuring what the board draws and what an event costs: real cards from the council's records by
 * name (only type line, cost and size are given; no card text), piles of identical tokens, counters, attachments. Three
 * seats: 51 permanents and up; four: 68.
 */
import type { TableEvent } from '@/game/types';
import { defOf, JudgeTable, type SeatSpec, type Spec } from '../unit/rules/judgeSimTable';

export const BUSY_CARDS: Record<string, Spec> = {
  'Elvish Archdruid': ['Creature — Elf Druid', '{1}{G}{G}', ['2', '2']],
  'Llanowar Elves': ['Creature — Elf Druid', '{G}', ['1', '1']],
  'Avenger of Zendikar': ['Creature — Elemental', '{5}{G}{G}', ['5', '5']],
  'Swiftfoot Boots': ['Artifact — Equipment', '{2}'],
  'Lightning Greaves': ['Artifact — Equipment', '{2}'],
  'Sol Ring': ['Artifact', '{1}'],
  'Arcane Signet': ['Artifact', '{2}'],
  'Smothering Tithe': ['Enchantment', '{3}{W}'],
  'Shared Animosity': ['Enchantment', '{2}{R}'],
  'Intangible Virtue': ['Enchantment', '{1}{W}'],
  Rancor: ['Enchantment — Aura', '{G}'],
  'Command Tower': ['Land', null],
  'Craterhoof Behemoth': ['Creature — Beast', '{5}{G}{G}{G}', ['5', '5']],
  'Quiet Bear': ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  'Tall Ogre': ['Creature — Ogre', '{3}{G}', ['5', '4'], 'Trample'],
  'Small Study': ['Sorcery', '{G}', null, 'Scry 2.'],
};
/** On each seat's battlefield, before its seven tokens. */
const FIELD = ['Forest', 'Forest', 'Forest', 'Island', 'Command Tower', 'Elvish Archdruid', 'Llanowar Elves', 'Quiet Bear', 'Tall Ogre', 'Swiftfoot Boots', 'Sol Ring', 'Arcane Signet', 'Smothering Tithe', 'Intangible Virtue'];

export function busyTable(players = 3, { field = FIELD, tokens = 5 }: { field?: string[]; tokens?: number } = {}): JudgeTable {
  const seat: SeatSpec = { battlefield: field, hand: ['Rancor', 'Forest', 'Island', 'Craterhoof Behemoth', 'Quiet Bear', 'Small Study', 'Tall Ogre', 'Small Study'], graveyard: ['Quiet Bear', 'Tall Ogre'], library: Array(20).fill('Quiet Bear') };
  const t = new JudgeTable(BUSY_CARDS, Array.from({ length: players }, () => seat));
  for (let s = 0; s < players; s++) {
    const events: TableEvent[] = [
      { type: 'token_create', seat: s, def: { ...defOf('Soldier', ['Token Creature — Soldier', null, ['1', '1'], '']), id: 'token:soldier' }, count: tokens } as TableEvent,
      { type: 'token_create', seat: s, def: { ...defOf('Treasure', ['Token Artifact — Treasure', null, null, '']), id: 'token:treasure' }, count: 2 } as TableEvent,
      { type: 'attach', seat: s, iid: t.field(s, 'Swiftfoot Boots'), to: t.field(s, 'Quiet Bear') },
      // (Both at once: an Aura on nothing is put into the graveyard.)
      { type: 'move', seat: s, iids: [t.hand(s, 'Rancor')], to: 'battlefield' }, { type: 'attach', seat: s, iid: t.hand(s, 'Rancor'), to: t.field(s, 'Tall Ogre') },
      { type: 'counter', seat: s, iid: t.field(s, 'Quiet Bear'), kind: '+1/+1', delta: 2 } as TableEvent,
      { type: 'tap', seat: s, iids: [t.field(s, 'Forest')], tapped: true },
    ];
    t.manual(s, events);
  }
  return t;
}
export const permanents = (t: JudgeTable) => t.t.players.reduce((n, p) => n + p.zones.battlefield.length, 0);
