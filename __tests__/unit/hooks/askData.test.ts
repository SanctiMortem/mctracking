/**
 * Questions as data (askData.ts, docs/ASK_DATA_DESIGN.md): read back from the engine's sentences until it sends them.
 * English stays word for word what the engine says; Spanish is whole; card names are never translated.
 */
import i18n from 'i18next';

import { askOf, costInWords, optionWords, renderAsk } from '@/components/table/askData';
import { askWords, plainWords } from '@/components/table/askWords';
import en from '../../../locales/en.json';
import es from '../../../locales/es.json';
import type { Effect } from '@/rules/behaviour/types';
import { spell, table } from '../rules/liveZonesKit';

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
const inSpanish = async (f: () => void) => { await i18n.changeLanguage('es'); try { f(); } finally { await i18n.changeLanguage('en'); } };

/** One sentence per shape, written as the engine writes it (rules/engine, rules/stack). */
const SAID: [string, string][] = [
  ['kickModes', 'You: kick Inscription? (kicked, it may have more of its modes)'], ['kickTimes', 'You: how many times is Everflowing Chalice kicked?'],
  ['whatX', 'You: what was X for Hooded Hydra?'], ['manaSpent', 'You: how much mana did you spend to cast Bolt?'],
  ['bargain', 'You: bargain Beseech? Sacrifice an artifact, enchantment or token (702.166a)'], ['gift', 'You: Kitnap — promise which opponent the gift? (702.174a)'],
  ['whichMana', 'You: Command Tower — add which mana?'], ['keepMana', 'You: Rampant Growth — keep which mana floating?'], ['colourFor', 'You: Birds of Paradise, choose a colour'], ['payWhich', 'You: Den — pay which?'],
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
  ['discard', 'You: discard 2'], ['discardCard', 'You: discard a card'], ['discardCards', 'You: discard 2 cards'], ['connive', 'You: connive — discard 1'], ['discardFor', 'You: Looting — discard 2'], ['scry', 'You: scry 2'], ['surveil', 'You: surveil 1'],
  ['explore', 'You: explore — put Forest into your graveyard?'], ['orderBottom', 'You: order the rest for the bottom'], ['orderTop', 'You: Brainstorm — put them back on top in which order? (the first ends on top)'],
  ['manifestDread', 'You: manifest dread — choose the card to manifest (the other goes to your graveyard)'], ['castExileFree', 'You: cast Rift Bolt from exile without paying its mana cost?'],
  ['castOneFree', 'You: cast one of these without paying its mana cost?'], ['castFree', 'You: cast Bolt without paying its mana cost?'], ['playFree', 'You: play Forest without paying its mana cost?'],
  ['attackWhom', 'You: attack whom?'], ['attackSplit', 'You: 4 Elf attack — how many at each?'], ['blockSplit', 'You: 3 Elf block — how many block each attacker?'],
  ['blocksMany', 'You: Hundred-Handed One blocks which attackers? (up to 99)'], ['attackCost', 'You: pay {2} for Bear to attack Ana? (Propaganda, 508.1h)'],
  ['roll', 'You: roll a d20'], ['discardRandom', 'You: discard a card at random (1 of 5)'],
];
const bare = (s: string) => plainWords(s).slice('You: '.length);

it('each sentence is read as its own key, and each key has its words', () => {
  expect(SAID.map(([, s]) => askOf(bare(s))?.key)).toEqual(SAID.map(([k]) => k));
  // (The engine sends more of them as data only: askEngine.test.ts.)
  expect(Object.keys(en.table.askq)).toEqual(expect.arrayContaining(SAID.map(([k]) => k)));
});

it('in English nothing changes: word for word the engine\'s sentence', () => {
  for (const [key, s] of SAID) {
    const was = bare(s).charAt(0).toUpperCase() + bare(s).slice(1);
    // (What stays is asked as what is spent, spendMana.test.tsx: the engine's sentence is for phones from before.)
    // (The one it shortens: "players are p0, p1" says nothing to a player.)
    expect(askWords(s, 'You')).toBe(key === 'proliferate' ? was.replace(' (players are p0, p1, …)', '') : key === 'keepMana' ? was.replace('keep which mana floating', 'spend which floating mana') : was);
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

it('the card that asks in front of any of them ("Lab Looter — discard a card"): its name is kept, the rest is translated', async () => {
  // (Those that begin with a card of their own are never given another in front; "X — discard 2" has a key of its own.)
  const more = SAID.filter(([key, s]) => key !== 'discard' && !/ — /.test(bare(s)) && !/^[A-Z]/.test(bare(s)) && !/ enters?\b/.test(bare(s)));
  expect(more.length).toBeGreaterThan(20);
  for (const [key, s] of more) {
    expect(askOf(`Lab Looter — ${bare(s)}`)).toMatchObject({ key, src: 'Lab Looter' });
    expect(askWords(`You: Lab Looter — ${bare(s)}`, 'You')).toBe(`Lab Looter — ${bare(s)}`);
  }
  await inSpanish(() => {
    expect(askWords('You: Lab Looter — discard a card', 'You')).toBe('Lab Looter: descarta una carta');
    expect(askWords('You: Lab Looter — discard 2 cards', 'You')).toBe('Lab Looter: descarta 2 cartas');
    expect(askWords('You: Lab Oracle — scry 2', 'You')).toBe('Lab Oracle: adivina (scry) 2');
    expect(askWords('You: Lab Storm — cast Bolt without paying its mana cost?', 'You')).toBe('Lab Storm: ¿lanzar Bolt sin pagar su coste de maná?');
    expect(askWords('You: Lab Mirror — Clone enters as a copy of which permanent?', 'You')).not.toMatch(/which/);
  });
});

it('what the engine really asks as a spell resolves is recognised: no question loses its Spanish by being reworded there', async () => {
  const each: Record<string, Effect[]> = {
    'Lab Scry': [{ kind: 'scry', who: 'you', amount: 2 }], 'Lab Surveil': [{ kind: 'surveil', who: 'you', amount: 1 }],
    'Lab Loss': [{ kind: 'discard', who: 'you', amount: 1 }], 'Lab Losses': [{ kind: 'discard', who: 'you', amount: 2 }],
    'Lab Growth': [{ kind: 'keyword_action', name: 'proliferate', who: 'you', rule: '701.34' }],
    'Lab Kin': [{ kind: 'choose', who: 'you', choice: 'creature_type' }], 'Lab Hue': [{ kind: 'choose', who: 'you', choice: 'color' }],
  } as never;
  const said: string[] = [];
  for (const [name, effects] of Object.entries(each)) {
    const g = table({ [name]: ['Sorcery', ''] }, [[name, 'Bear', 'Bear', 'Bear', 'Bear', 'Bear'], ['Bear', 'Bear']], { [name]: spell(name, effects) }).put(0, 'Bear');
    g.t = { ...g.t, cards: { ...g.t.cards, [g.field('Bear')[0]]: { ...g.t.cards[g.field('Bear')[0]], counters: { '+1/+1': 1 } } } };
    g.act({ kind: 'start' }).act({ kind: 'cast', seat: 0, iid: g.hand(name) });
    for (let i = 0; i < 4 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    said.push(g.question?.text ?? `${name}: nothing asked`);
  }
  await inSpanish(() => { for (const t of said) { const s = plainWords(t).replace(/^Gabo: /, ''); expect(askOf(s) ? s : `not recognised: ${s}`).toBe(s); expect(askWords(t, 'Gabo')).toMatch(/adivina|vigila|descarta|proliferate: elige|elige un/i); } });
});

it('choosing a target is said in Spanish also when what it is for has brackets', async () => {
  const asks = ['choose a target for Volley — any target (deal 4 damage divided as you choose among any number of targets)', 'choose a target for Map (before its cost is paid) — explore target creature you control'];
  for (const a of asks) expect(askWords(`You: ${a}`, 'You')).toBe(`C${a.slice(1)}`);
  await inSpanish(() => {
    expect(askWords(`You: ${asks[0]}`, 'You')).toMatch(/^Elige un objetivo para Volley — /);
    expect(askWords(`You: ${asks[1]}`, 'You')).toMatch(/^Elige un objetivo para Map \(antes de pagar su coste\) — /);
  });
});

it('costs: known pieces in the language, joined; anything unknown keeps the engine\'s words', async () => {
  for (const c of ['{2}', '3 life', '{2} and 2 life', 'sacrifice an artifact', 'discard 2 cards', 'exile a red card from your graveyard']) expect(costInWords(c).words).toBe(c);
  expect(costInWords('pay {2} and 2 life')).toEqual({ words: '{2} and 2 life', act: false });
  await inSpanish(() => {
    expect(costInWords('{2} and 2 life')).toEqual({ words: '{2} y 2 vidas', act: false });
    expect(costInWords('sacrifice a land')).toEqual({ words: 'sacrificar una tierra', act: true });
    expect(costInWords('{1} and exile a red card')).toEqual({ words: '{1} and exile a red card', act: false });
  });
});
