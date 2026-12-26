/**
 * What an ability's sentence says, for the wordings the clause pass repaired last (docs/ENGINE_CLAUSE_PASS.md). Only the
 * part that was wrong is looked at: the words that name, count or limit something.
 */
import RECORDS from '../../../rules/data/records.json';
import type { Ability } from '../../../rules/behaviour/types';
import { conditionWords, effectsWords } from '../../../rules/stack/words';

const BY = Object.fromEntries(Object.values(RECORDS as unknown as Record<string, { name: string; faces: { abilities: Ability[] }[] }>).map((r) => [r.name, r]));
const says = (name: string): string => BY[name].faces.flatMap((f) => f.abilities).map((a) => { const x = a as { effects?: never; condition?: never }; return x.effects ? `${effectsWords(x.effects)}${x.condition ? ` | IF ${conditionWords(x.condition)}` : ''}` : ''; }).join('\n');

const CASES: [string, string, RegExp[], RegExp[]?][] = [
  // What was paid is named.
  ['Birthing Pod', 'the sacrificed creature is named', [/equal to 1 plus the sacrificed creature's mana value/]],
  ['Oswald Fiddlebender', 'the sacrificed artifact is named', [/the sacrificed artifact's mana value/]],
  ["Kazuul's Fury // Kazuul's Cliffs", 'the sacrificed creature is named', [/the sacrificed creature's power/]],
  ["Life's Legacy", 'the sacrificed creature is named', [/the sacrificed creature's power/]],
  ['Susur Secundi, Void Altar', 'the sacrificed creature is named', [/the sacrificed creature's power/]],
  ['Rite of Consumption', 'the sacrificed creature is named', [/the sacrificed creature's power/]],
  ['Monstrous Emergence', 'the creature of the cost, not the target', [/power of the creature chosen or revealed for the cost/]],
  ['Reyhan, Last of the Abzan', 'the creature that left, not the target', [/counters the creature that left had/]],
  // "Other" and "not".
  ['Packsong Pup', 'another', [/IF you control another Wolf/]],
  ['Arid Archway', 'another, returned', [/if another Desert was returned this way/]],
  ['Ephara, God of the Polis', 'another', [/IF another creature/]],
  ['Valakut, the Molten Pinnacle', 'other', [/5 or more other Mountains/]],
  ['Printlifter Ooze', 'other', [/number of other creatures you control/]],
  ['Guardian Project', 'neither, not one or the other', [/you don't control another creature .* and there is no creature card in your graveyard/]],
  // Several of them.
  ["Semester's End", 'them, each by its kind', [/put them onto the battlefield under their owners' control/, /on each creature and .* on each planeswalker/]],
  ['Chandra, Acolyte of Flame', 'they, and them', [/they gain haste/, /sacrifice them/]],
  ["Tilonalli's Summoner", 'them', [/exile them/]],
  ['Living Laser', "they aren't", [/they aren't legendary/, /exile them/]],
  ['Myojin of Roaring Blades', 'as much to each', [/7 damage to each of up to 3 targets/]],
  // Whose, where, what exactly.
  ['Rancor', "the owner's graveyard", [/from the graveyard to its owner's hand/], [/your graveyard/]],
  ['Ojer Axonil, Deepest Might // Temple of Power', "the owner's graveyard", [/under its owner's control/], [/your graveyard/]],
  ['Bringer of the Last Gift', 'under whose control', [/under its owner's control/]],
  ['Multiply by Zero', 'base power and toughness', [/has base power and toughness 0\/0/]],
  ['Everything Comes to Dust', 'the exception is about creatures only', [/each artifact, each enchantment and each creature that/]],
  ['Ugin, the Ineffable', 'the one card, to its owner', [/put the exiled card into your hand/], [/each card/]],
  ['Sword of Hearth and Home', 'which card returns', [/put the exiled card onto the battlefield under your control/]],
  ['Wrenn and Six', 'cards where they are', [/card in your graveyard gains retrace/], [/from your graveyard gains/]],
  ['Legion Warboss', 'this combat', [/attacks this combat if able/]],
  ['Locke, Treasure Hunter', 'milled', [/was milled this way/]],
  ['The Irencrag', 'equip', [/gain equip \{3\}/]],
  ['Ultima, Origin of Oblivion', 'land types, and for how long', [/loses all land types and abilities for as long as it has a blight counter/]],
  // One thing said once, in order.
  ["Sunbird's Invocation", 'the rest goes last', [/without paying its mana cost, then put the rest on the bottom/, /less than or equal to that spell's mana value/]],
  ['Electro, Assaulting Battery', 'when you do', [/you may pay \{X\}; when you do/], [/if you do, when/]],
  ['Grand Warlord Radha', 'that much mana', [/add that much mana in any combination/]],
  ['Klauth, Unrivaled Ancient', 'X mana', [/add X mana in any combination/], [/times mana/]],
  ['Roxanne, Starfall Savant', 'a tapped artifact token', [/a tapped colorless Meteorite artifact token with/]],
  ['Overlord of the Hauntwoods', 'a tapped token', [/a tapped colorless Everywhere land token/]],
  ['Wheel of Misfortune', 'secretly', [/secretly chooses a number/]],
];
describe.each(CASES)('%s', (name, what, has, not = []) => {
  it(what, () => {
    const w = says(name);
    for (const r of has) expect(w).toMatch(r);
    for (const r of not) expect(w).not.toMatch(r);
  });
});
