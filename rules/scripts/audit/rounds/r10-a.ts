// @ts-nocheck
// Round 10: the two decks added on 26 December 2026 (Seven of Nine; Daredevil, Fearless Fighter). Staged scenes, not a random
// sample. What the rules require was written first: rules/data/audit/round10/expected-a.json.
import { Stage, play } from '../stage';

const card = (name, typeLine, mana, manaValue, oracleText, extra = {}) => ({ id: name, name, typeLine, manaCost: mana, manaValue, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], ...extra });
const LABS = [
  card('Lab Choice', 'Sorcery', '{1}', 1, 'Choose one —\n• You gain 1 life.\n• You gain 2 life.'),
  card('Lab Bird', 'Creature — Bird', '{1}', 1, 'Flying', { power: '1', toughness: '1' }),
  card('Lab Fence', 'Creature — Wall', '{1}', 1, 'Defender', { power: '0', toughness: '4' }),
];
const n = (k, c) => Array(k).fill(c);
const LANDS = [...n(5, 'Island'), ...n(5, 'Swamp'), ...n(6, 'Mountain')];
const LIB = n(12, 'Forest');
const obj = (s, ...ids) => (q) => ids.map((w) => q.among?.find((i) => i === w || s.label(i) === w)).filter(Boolean);
const S = (id, seats, turn = 8) => {
  while (seats.length < 3) seats.push({});
  const s = new Stage(id, seats.map((x) => ({ library: LIB, ...x })), { turn, extra: LABS });
  const plain = s.act.bind(s); s.act = (a, l) => plain(a.kind === 'pass' ? { ...a, keep: true } : a, l);
  s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all), for the whole scene');
  s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
  return s;
};
const T = (s, who, seat = 0, always = false) => s.will(/target(?!:)/i, obj(s, who), seat, always);
const mode = (s, k, seat = 0) => s.will(/choose \d/i, { modes: k }, seat);
/** Resolve one item of the stack at a time, showing the table after each. */
const each = (s, name, most = 8) => { for (let k = 1; k <= most && (s.snap?.pending || s.snap?.stack.items.length); k++) { s.resolveTop(); s.show(`${name} ${k}`); } };
const life = (s, seat, to) => { s.t = { ...s.t, players: s.t.players.map((p) => (p.seat === seat ? { ...p, life: to } : p)) }; };
const D = 'Daredevil, Fearless Fighter';

play({
  'R10-001'() { const s = S('R10-001', [{ battlefield: ['Seven of Nine', 'Elim Garak, Simple Tailor', ...LANDS], hand: ['Resistance Is Futile'] }, { battlefield: ['Lab Bear'] }]); mode(s, [0]); T(s, 'Lab Bear'); s.put('Resistance Is Futile', 0, {}, { hold: true }); s.replies(); s.show('spell cast'); s.resolveTop(); s.resolveTop(); s.show('triggers resolved'); s.settle(); s.show('spell resolved'); },
  'R10-002'() { const s = S('R10-002', [{ battlefield: ['Seven of Nine', 'Kobayashi Maru Scenario', ...LANDS] }, { battlefield: LANDS, hand: ['Lab Choice'] }]); s.to('next_turn'); s.to('main1'); s.show('opponent main'); mode(s, [0], 1); s.put('Lab Choice', 1); s.settle(); s.show('opponent spell resolved'); mode(s, [1]); s.to('next_turn'); s.show("Cara's turn"); s.to('end'); for (let i = 0; i < 12 && !s.snap?.pending && s.t.activeSeat !== 0; i++) s.pass(); s.show('my upkeep begins'); s.replies(); s.settle(); s.show('upkeep done'); },
  'R10-003'() { const s = S('R10-003', [{ battlefield: ['Seven of Nine', 'Lab Relic', ...LANDS], hand: ['Sublime Epiphany'] }, { battlefield: ['Lab Blade', ...LANDS], hand: ['Lab Dragon'] }]); s.to('next_turn'); s.to('main1'); s.put('Lab Dragon', 1, {}, { hold: true }); s.act({ kind: 'pass', seat: 1 }); s.act({ kind: 'pass', seat: 2 }); s.show('dragon on the stack'); mode(s, [0, 2, 4]); s.will(/target spell/i, obj(s, 'Lab Dragon'), 0); s.will(/nonland permanent/i, obj(s, 'Lab Blade'), 0); s.will(/player/i, obj(s, 'p0'), 0); s.put('Sublime Epiphany', 0, {}, { hold: true }); s.settle(); s.show('all resolved'); },
  'R10-004'() { const s = S('R10-004', [{ battlefield: ['The Caretaker', ...LANDS], hand: ['Lab Choice'] }, { library: ['Forest', 'Forest', 'Lab Bear', 'Lab Elf', ...LIB] }]); mode(s, [0]); s.put('Lab Choice'); s.settle(); T(s, 'p1'); s.will(/cast Lab Bear/i, true); s.to('end'); s.settle(); s.show('end step done'); s.to('next_turn'); s.to('end'); s.settle(); s.show("Opp's end step done"); },
  'R10-005'() { const s = S('R10-005', [{ battlefield: ['Scotty, Miracle Worker', 'Seven of Nine', 'Lab Elf', ...LANDS], graveyard: ['Resistance Is Futile'] }, { battlefield: ['Lab Bear'] }]); mode(s, [0]); s.will(/return/i, 'Lab Elf'); T(s, 'Lab Bear'); s.put('Resistance Is Futile', 0, { alt: 'beam me up' }, { from: 'graveyard', hold: true }); s.replies(); s.show('spell cast'); s.settle(); s.show('all resolved'); },
  'R10-006'() { const s = S('R10-006', [{ battlefield: ['Silent Hallcreeper', 'Seven of Nine', 'Lab Dragon', ...LANDS] }, { battlefield: ['Lab Fence'] }]); mode(s, [0]); s.attack(['Silent Hallcreeper']); s.to('main2'); s.settle(); s.show('first hit done'); s.to('next_turn'); s.to('next_turn'); s.to('next_turn'); s.to('main1'); s.show('my next turn'); mode(s, [2]); T(s, 'Lab Dragon'); s.attack(['Silent Hallcreeper']); s.to('main2'); s.settle(); s.show('second hit done'); },
  'R10-007'() { const s = S('R10-007', [{ battlefield: ['Seven of Nine', 'Vision, Synthezoid Avenger', ...LANDS], hand: ['Drown in the Loch'] }, { battlefield: LANDS, hand: ['Lab Rite'], graveyard: ['Lab Elf', 'Lab Bear'] }]); s.to('next_turn'); s.to('main1'); s.put('Lab Rite', 1, {}, { hold: true }); s.act({ kind: 'pass', seat: 1 }); s.act({ kind: 'pass', seat: 2 }); s.show('rite on the stack'); mode(s, [0]); T(s, 'Lab Rite'); mode(s, [0]); s.put('Drown in the Loch', 0, {}, { hold: true }); s.settle(); s.show('all resolved'); },
  'R10-008'() { const s = S('R10-008', [{ battlefield: ['Seven of Nine', 'Talrand, Sky Summoner', 'Archmage Emeritus', ...LANDS], hand: ['Resistance Is Futile'] }, { battlefield: ['Lab Bear'] }]); mode(s, [0]); T(s, 'Lab Bear'); s.put('Resistance Is Futile', 0, {}, { hold: true }); s.settle(); s.show('all resolved'); },
  'R10-009'() { const s = S('R10-009', [{ battlefield: [D, 'Orcish Artillery', ...LANDS] }]); T(s, 'p2'); s.use('Orcish Artillery', 0, 0, { hold: true }); s.replies(); T(s, 'p1'); s.resolveTop(); s.replies(); s.show('artillery resolved'); s.settle(); s.show('all resolved'); },
  'R10-010'() { const s = S('R10-010', [{ battlefield: [D, 'Repercussion', ...LANDS], hand: ['Blasphemous Act'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }]); s.put('Blasphemous Act', 0, {}, { hold: true }); s.resolveTop(); s.replies(); s.show('act resolved'); s.settle(); s.show('all resolved'); },
  'R10-011'() { const s = S('R10-011', [{ battlefield: [D, ...LANDS], hand: ['Rolling Earthquake'] }, { battlefield: ['Lab Bird'] }]); T(s, 'p1'); s.put('Rolling Earthquake', 0, { x: 2 }); s.settle(); s.show('all resolved'); },
  'R10-012'() { const s = S('R10-012', [{ battlefield: [D, 'Orcish Artillery', 'Furnace of Rath', ...LANDS] }]); T(s, 'p1', 0, true); s.use('Orcish Artillery', 0, 0, { hold: true }); s.replies(); s.resolveTop(); s.replies(); s.show('artillery resolved'); s.settle(); s.show('all resolved'); },
  'R10-013'() { const s = S('R10-013', [{ battlefield: [D, ...LANDS], library: ['Lab Dragon', 'Mountain', ...LIB] }]); T(s, 'p1', 0, true); s.attack([D]); s.replies(); s.resolveTop(); s.replies(); s.show('attack trigger resolved'); s.to('main2'); s.settle(); s.show('combat done'); s.put('Lab Dragon', 0, {}, { from: 'exile' }); s.settle(); s.show('dragon cast'); },
  'R10-014'() { const s = S('R10-014', [{ battlefield: [D, ...n(3, 'Swamp')], library: ['Mountain', ...LIB] }]); T(s, 'p1', 0, true); s.attack([D]); s.replies(); s.resolveTop(); s.replies(); s.show('attack trigger resolved'); s.to('main2'); s.settle(); s.show('combat done'); s.act({ kind: 'play_land', seat: 0, iid: s.findAny('Mountain', 0, 'exile') }, 'plays Mountain from exile'); s.settle(); s.show('land played'); },
  'R10-015'() { const s = S('R10-015', [{ battlefield: [D, 'Basilisk Collar', ...LANDS], library: ['Lab Dragon', ...LIB] }]); s.setup({ type: 'attach', seat: 0, iid: s.find('Basilisk Collar'), to: s.find(D) }); T(s, 'p1', 0, true); s.attack([D]); s.replies(); s.resolveTop(); s.replies(); s.show('attack trigger resolved'); s.resolveTop(); s.replies(); s.show('second trigger resolved'); s.to('main2'); s.settle(); s.show('combat done'); },
  'R10-016'() { const s = S('R10-016', [{ battlefield: [D, 'Fortune Thief', ...LANDS], library: ['Lab Dragon', ...LIB] }]); life(s, 0, 3); T(s, 'p1', 0, true); s.attack([D]); s.replies(); s.resolveTop(); s.replies(); s.show('attack trigger resolved'); s.to('main2'); s.settle(); s.show('combat done'); },
  'R10-017'() { const s = S('R10-017', [{ battlefield: [D, 'Manabarbs', 'Mountain', 'Mountain'] }, { battlefield: ['Forest'] }]); T(s, 'p1', 0, true); for (const iid of s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Mountain')) { s.act({ kind: 'activate', seat: 0, iid, index: 0, face: 0, pay: { self: true } }, 'taps Mountain for mana'); s.settle(); } s.show('my lands tapped'); s.to('next_turn'); s.to('main1'); s.act({ kind: 'activate', seat: 1, iid: s.t.players[1].zones.battlefield.find((i) => s.name(i) === 'Forest'), index: 0, face: 0, pay: { self: true } }, 'taps Forest for mana'); s.settle(); s.show("Opp's land tapped"); },
  'R10-018'() { const s = S('R10-018', [{ battlefield: [D, 'Platinum Angel', ...LANDS], hand: ['Flame Rift'] }]); life(s, 0, 2); T(s, 'p1', 0, true); s.put('Flame Rift', 0, {}, { hold: true }); s.resolveTop(); s.replies(); s.show('rift resolved'); s.settle(); s.show('all resolved'); },
});
void each;
