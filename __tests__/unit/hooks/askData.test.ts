/**
 * Questions as data (askData.ts, docs/ASK_DATA_DESIGN.md): read back from the engine's sentences until it sends them.
 * English stays word for word what the engine says; Spanish is whole; card names are never translated.
 */
import i18n from 'i18next';

import { askOf, costInWords, optionWords, renderAsk } from '@/components/table/askData';
import { askWords, plainWords } from '@/components/table/askWords';
import en from '../../../locales/en.json';
import es from '../../../locales/es.json';

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
const inSpanish = async (f: () => void) => { await i18n.changeLanguage('es'); try { f(); } finally { await i18n.changeLanguage('en'); } };

/** One sentence per shape, written as the engine writes it (rules/engine, rules/stack). */
const SAID: [string, string][] = [
  ['kickModes', 'You: kick Inscription? (kicked, it may have more of its modes)'], ['kickTimes', 'You: how many times is Everflowing Chalice kicked?'],
  ['whatX', 'You: what was X for Hooded Hydra?'], ['manaSpent', 'You: how much mana did you spend to cast Bolt?'],
  ['bargain', 'You: bargain Beseech? Sacrifice an artifact, enchantment or token (702.166a)'], ['gift', 'You: Kitnap — promise which opponent the gift? (702.174a)'],
  ['whichMana', 'You: Command Tower — add which mana?'], ['colourFor', 'You: Birds of Paradise, choose a colour'], ['payWhich', 'You: Den — pay which?'],
  ['untapFor', 'You: untap 2 for Seedborn'], ['counterFor', 'You: remove which counter for Den?'], ['unlockDoor', 'You: unlock which door of Rooms?'],
  ['castWhich', 'You: cast which half of Fire // Ice? (709.3)'], ['faceUpCost', 'You: turn Den Protector face up — pay which cost?'], ['payFor', 'You: Mana Leak — pay {3}?'],
  ['madness', 'You: madness — cast Fiery Temper for {R}? (702.35a)'], ['modesTrigger', "You: choose 1 for Ephara's trigger"], ['modes', 'You: choose 2 for Cryptic Command'],
  ['modesRange', 'You: choose 1 to 3 for Collective Brutality'], ['chooseOne', 'You: Charm — choose one'], ['creatureType', 'You: Kindred — choose a creature type'],
  ['chooseColour', 'You: Mox — choose a color'], ['chooseOpponent', 'You: Bribery — choose an opponent'], ['choosePlayer', 'You: Curse — choose a player'],
  ['populate', 'You: populate — choose a creature token to copy'], ['proliferate', 'You: proliferate — choose any number of permanents and players with counters (players are p0, p1, …)'],
  ['legend', 'You: the legend rule (704.5j). Keep which Kambal? The others go to the graveyard'], ['enterUntapped', 'You: pay 2 life to have Steam Vents enter untapped?'],
  ['entersNumber', 'You: Sanctum Prelate enters — choose a number'], ['entersOpponent', 'You: Rat enters — choose an opponent'], ['entersPlayer', 'You: Rat enters — choose a player'],
  ['entersOne', 'You: Siege enters — choose one'], ['entersColour', 'You: Gate enters — choose a color'], ['entersType', 'You: Cavern enters — choose a creature type'],
  ['entersCopy', 'You: Clone enters as a copy of which permanent?'], ['riot', 'You: riot — Domri enters with a +1/+1 counter or with haste? (702.136a)'],
  ['commandInstead', 'You: put Yarus in the command zone instead? (903.9b)'], ['commandFrom', 'You: move Yarus from your graveyard to the command zone? (903.9a)'],
  ['discard', 'You: discard 2'], ['connive', 'You: connive — discard 1'], ['discardFor', 'You: Looting — discard 2'], ['scry', 'You: scry 2'], ['surveil', 'You: surveil 1'],
  ['explore', 'You: explore — put Forest into your graveyard?'], ['orderBottom', 'You: order the rest for the bottom'], ['orderTop', 'You: Brainstorm — put them back on top in which order? (the first ends on top)'],
  ['manifestDread', 'You: manifest dread — choose the card to manifest (the other goes to your graveyard)'], ['castExileFree', 'You: cast Rift Bolt from exile without paying its mana cost?'],
  ['castOneFree', 'You: cast one of these without paying its mana cost?'], ['castFree', 'You: cast Bolt without paying its mana cost?'], ['playFree', 'You: play Forest without paying its mana cost?'],
  ['attackWhom', 'You: attack whom?'], ['attackSplit', 'You: 4 Elf attack — how many at each?'], ['blockSplit', 'You: 3 Elf block — how many block each attacker?'],
  ['blocksMany', 'You: Hundred-Handed One blocks which attackers? (up to 99)'], ['attackCost', 'You: pay {2} for Bear to attack Ana? (Propaganda, 508.1h)'],
  ['roll', 'You: roll a d20'], ['discardRandom', 'You: discard a card at random (1 of 5)'],
];
const bare = (s: string) => plainWords(s).slice('You: '.length);

it('every key has a sentence here, and each sentence is read as its own key', () => {
  expect(SAID.map(([, s]) => askOf(bare(s))?.key)).toEqual(SAID.map(([k]) => k));
  const keys = Object.keys(en.table.askq).filter((k) => !['and', 'or', 'opt', 'w', 'cost'].includes(k) && !k.endsWith('_one'));
  expect(SAID.map(([k]) => k).sort()).toEqual(keys.sort());
});

it('in English nothing changes: word for word the engine\'s sentence', () => {
  for (const [key, s] of SAID) {
    const was = bare(s).charAt(0).toUpperCase() + bare(s).slice(1);
    // (The one it shortens: "players are p0, p1" says nothing to a player.)
    expect(askWords(s, 'You')).toBe(key === 'proliferate' ? was.replace(' (players are p0, p1, …)', '') : was);
  }
});

it('in Spanish every one of them is translated, with its card names and numbers kept', async () => {
  await inSpanish(() => {
    for (const [, s] of SAID) {
      const ask = askOf(bare(s))!;
      const out = askWords(s, 'You');
      expect(out).not.toBe(bare(s).charAt(0).toUpperCase() + bare(s).slice(1));
      expect(out).not.toMatch(/\{\{|askq|\b(choose|which|without|enters|the)\b/i);
      for (const v of Object.values(ask.p ?? {})) if (typeof v !== 'object') expect(out).toContain(String(v));
    }
    expect(askWords('You: cast which door of Rooms? (709.5)', 'You')).toBe('¿Qué puerta lanzas de Rooms?');
    expect(askWords('You: discard 1', 'You')).toBe('Descarta 1 carta');
    expect(optionWords('Split them up')).toBe('Repartirlas');
    expect(optionWords('White')).toBe('Blanco');
    expect(optionWords('Goblin')).toBe('Goblin');
  });
  expect(optionWords('White')).toBe('White');
  expect(optionWords('All attack Ana')).toBe('All attack Ana');
});

it('sent by the engine: lists and words are joined in the language; a key or word this phone does not know falls back to the English', async () => {
  const ask = { key: 'untapFor', p: { n: 2, card: { all: ['Bear', 'Elf', { w: 'graveyard' }] } } };
  expect(renderAsk(ask)).toBe('Untap 2 for Bear, Elf and graveyard');
  await inSpanish(() => {
    expect(askWords('You: whatever the engine says', 'You', ask)).toBe('Endereza 2 para Bear, Elf y cementerio');
    expect(askWords('You: whatever the engine says', 'You', { key: 'fromTheFuture' })).toBe('Whatever the engine says');
    expect(askWords('You: whatever the engine says', 'You', { key: 'discardFor', p: { n: 1, card: { w: 'nope' } } })).toBe('Whatever the engine says');
    expect(renderAsk({ key: 'scry', p: { n: 1 }, who: 'Ana' })).toBe('Ana: Adivina (scry) 1');
  });
});

it('asked again after a refusal: why, then the question', () => {
  expect(askWords('Not allowed: Rager must attack. You: attack Ana with which creatures?', 'You')).toBe('Not allowed: Rager must attack. Which creatures attack Ana?');
});

it('costs: known pieces in the language, joined; anything unknown keeps the engine\'s words', async () => {
  for (const c of ['{2}', '3 life', '{2} and 2 life', 'sacrifice an artifact', 'discard 2 cards', 'exile a red card from your graveyard']) expect(costInWords(c).words).toBe(c);
  expect(costInWords('pay {2} and 2 life')).toEqual({ words: '{2} and 2 life', act: false });
  await inSpanish(() => {
    expect(costInWords('{2} and 2 life')).toEqual({ words: '{2} y 2 vidas', act: false });
    expect(costInWords('sacrifice a land')).toEqual({ words: 'sacrificar un terreno', act: true });
    expect(costInWords('{1} and exile a red card')).toEqual({ words: '{1} and exile a red card', act: false });
  });
});
