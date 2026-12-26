import type { SeatId } from '@/game/types';
import type { Seam } from '../kit';
import { n, scenes } from '../kit';

/** Every permanent of this name a seat controls, as sorted "3/4". */
const pts = (s: Seam, name: string, seat: SeatId = 0): string[] => s.perms(name, seat).map((i) => { const c = (s as any).chars(i); return `${c.power}/${c.toughness}`; }).sort();
/** How many of them have a keyword. */
const having = (s: Seam, name: string, word: string, seat: SeatId = 0): number => s.perms(name, seat).filter((i) => (s as any).chars(i).keywords.some((k: string) => k.toLowerCase().startsWith(word))).length;
/** Turn a face-down permanent face up. */
const up = (s: Seam, name: string, seat: SeatId = 0): boolean => { const ok = (s as any).act({ kind: 'turn_face_up', seat, iid: s.one(name), pay: { self: true } }, 'turns it face up'); s.replies(); return !!ok; };
const keep = (s: Seam, what: Record<string, unknown>) => { Object.assign(s as any, what); };
// To a step of this turn, stopping there with every hand up: what triggers in it waits on the stack until `s.all_()`. (`s.turnOf(seat, 'upkeep')` overshoots: it goes to that turn's main phase first.)
const until = (s: any, step: string) => { s.all_(); s.hands(false); for (let i = 0; i < 40 && s.t.step !== step && !s.snap?.stack.items.length; i++) if (!s.act({ kind: 'advance', seat: s.t.activeSeat, until: step }, `goes to ${step}`)) break; return s.hands(); };
/** To the next turn's upkeep: this turn's end step resolves first, then what the cleanup triggers. */
const nextUpkeep = (s: any) => { until(s, 'end'); s.all_(); for (let i = 0; i < 4 && s.t.step !== 'upkeep'; i++) until(s, 'upkeep'); return s; };
// An attachment made as a move by hand (not `s.attached`), so the engine sees it and gives it its timestamp.
const worn = (s: Seam, what: string, to: string, seat: number, toSeat = seat) => (s as any).act({ kind: 'manual', seat, events: [{ type: 'attach', seat, iid: (s as any).findAny(what, seat, 'battlefield'), to: (s as any).findAny(to, toSeat, 'battlefield') }] }, `attaches ${what}`);
/** Zones of the cards printed with this name (`s.where` also finds what is a copy of it now). */
const cards = (s: any, name: string) => { const l = s.t.players.flatMap((p: any) => Object.keys(p.zones).flatMap((z) => p.zones[z].filter((i: string) => s.name(i) === name).map(() => `${p.name} ${z}`))).sort(); return l.length > 1 ? l : l[0] ?? 'nowhere'; };
/** Two lands from the library for somebody who will be asked to pay {2}: the engine doesn't ask a player with no mana (118.3), and a payment by hand can't be told to it there. */
const lands = (s: any, seat: SeatId) => s.setup({ type: 'move', seat, iids: s.t.players[seat].zones.library.filter((i: string) => s.name(i) === 'Forest').slice(-2), to: 'battlefield' });

export default scenes([
  {
    id: 'S-CP-01', seam: 'copies × an Aura that blanks, counters, enters and dies triggers',
    setup: "You: Sakashima's Student in hand, no lands. Opp: Solemn Simulacrum with two +1/+1 counters. Cara: Unable to Scream attached to Opp's Solemn Simulacrum, Lab Kill in hand.",
    steps: ["You cast Sakashima's Student for its mana cost; it enters as a copy of Solemn Simulacrum", 'You say yes to every "may" and take a Forest if a search is offered', "Cara casts Lab Kill on Sakashima's Student"],
    seats: [{ hand: ["Sakashima's Student"] }, { battlefield: ['Solemn Simulacrum'] }, { battlefield: ['Unable to Scream'], hand: ['Lab Kill'] }],
    play: (s) => {
      worn(s, 'Unable to Scream', 'Solemn Simulacrum', 2, 1); s.counters('Solemn Simulacrum', '+1/+1', 2, 1);
      s.choose(0, 'Solemn Simulacrum'); s.casts("Sakashima's Student", 0); s.all_(); s.mark('the Student is in');
      s.casts('Lab Kill', 2, { at: s.one("Sakashima's Student") }); s.all_();
    },
    facts: [
      { ask: "Power/toughness of Opp's Solemn Simulacrum", be: '2/4', rule: '613.4b', at: 'the Student is in', see: (s) => s.pt('Solemn Simulacrum', 1) },
      { ask: "Power/toughness of Sakashima's Student", be: '2/2', rule: '707.2', at: 'the Student is in', see: (s) => s.pt("Sakashima's Student") },
      { ask: "Is Sakashima's Student a Toy?", be: false, rule: '707.2', at: 'the Student is in', see: (s) => s.types("Sakashima's Student").includes('Toy') },
      { ask: "Is Sakashima's Student a Ninja?", be: true, rule: '707.9b', at: 'the Student is in', see: (s) => s.types("Sakashima's Student").includes('Ninja') },
      { ask: 'How many Forests does You control before Lab Kill?', be: 1, rule: '707.5', at: 'the Student is in', see: (s) => s.count('Forest', 0) },
      { ask: "Cards in You's hand at the end", be: 1, rule: '603.10a', see: (s) => s.handSize(0) },
    ],
  },
  {
    id: 'S-CP-02', seam: 'copies × haste that was not part of the copy, two controllers',
    setup: 'You: Orthion, Hero of Lavabrink and Lab Ox, Second Harvest in hand. Opp: Kambal, Profiteering Mayor. Cara: nothing that matters. Everybody at 40.',
    steps: ["You activate Orthion's first ability on Lab Ox; everything resolves", 'You cast Second Harvest; everything resolves', "The game goes on to Opp's upkeep"],
    seats: [{ battlefield: ['Orthion, Hero of Lavabrink', 'Lab Ox'], hand: ['Second Harvest'] }, { battlefield: ['Kambal, Profiteering Mayor'] }, { battlefield: ['Island'] }],
    play: (s) => { s.activate('Orthion, Hero of Lavabrink', 0, 0, { at: 'Lab Ox' }); s.all_(); s.casts('Second Harvest', 0); s.all_(); s.mark('after Second Harvest'); nextUpkeep(s); s.all_(); },
    facts: [
      { ask: 'How many Lab Oxen does You control after Second Harvest?', be: 3, rule: '707.2', at: 'after Second Harvest', see: (s) => s.count('Lab Ox', 0) },
      { ask: "How many of You's Lab Oxen have haste then?", be: 1, rule: '707.2', at: 'after Second Harvest', see: (s) => having(s, 'Lab Ox', 'haste') },
      { ask: 'How many Lab Oxen does Opp control then?', be: 1, rule: '603.2', at: 'after Second Harvest', see: (s) => s.count('Lab Ox', 1) },
      { ask: "How many Lab Oxen does You control in Opp's upkeep?", be: 2, rule: '603.7c', see: (s) => s.count('Lab Ox', 0) },
      { ask: "How many Lab Oxen does Opp control in Opp's upkeep?", be: 1, rule: '603.7c', see: (s) => s.count('Lab Ox', 1) },
      { ask: "Opp's life at the end", be: 41, rule: '603.2', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-CP-03', seam: 'copies × an ability the copy was made with, copied again',
    setup: "You: Heat Shimmer and Second Harvest in hand. Opp: nothing that matters. Cara: Blood Artist. Everybody at 40.",
    steps: ["You cast Heat Shimmer on Cara's Blood Artist", 'You cast Second Harvest', "The game goes on to Opp's upkeep"],
    seats: [{ hand: ['Heat Shimmer', 'Second Harvest'] }, { battlefield: ['Island'] }, { battlefield: ['Blood Artist'] }],
    play: (s) => { s.casts('Heat Shimmer', 0, { at: 'Blood Artist' }); s.all_(); s.casts('Second Harvest', 0); s.all_(); s.mark('two tokens'); nextUpkeep(s); s.all_(); },
    facts: [
      { ask: 'How many Blood Artists does You control after Second Harvest?', be: 2, rule: '707.2', at: 'two tokens', see: (s) => s.count('Blood Artist', 0) },
      { ask: 'How many of those have haste?', be: 2, rule: '707.9a', at: 'two tokens', see: (s) => having(s, 'Blood Artist', 'haste') },
      { ask: "How many Blood Artists does You control in Opp's upkeep?", be: 0, rule: '707.9a', see: (s) => s.count('Blood Artist', 0) },
      { ask: "You's life at the end", be: 40, rule: '700.4', see: (s) => s.life(0) },
      { ask: "Cara's life at the end", be: 40, rule: '700.4', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-CP-04', seam: 'copies × X in the cost of a permanent, counters and mana value',
    setup: 'You: Hangarback Walker and Rally the Galadhrim in hand. Opp: Fatal Push in hand; no permanent of Opp has left the battlefield this turn. Cara: Blood Artist. Everybody at 40.',
    steps: ['You cast Hangarback Walker with X = 3; it resolves', 'You cast Rally the Galadhrim (no conspire) on it; everything resolves', 'Opp casts Fatal Push on the Hangarback Walker still on the battlefield; everything resolves', "Cara's Blood Artist targets You every time it triggers"],
    seats: [{ hand: ['Hangarback Walker', 'Rally the Galadhrim'] }, { hand: ['Fatal Push'] }, { battlefield: ['Blood Artist'] }],
    play: (s) => {
      s.choose(2, 'You'); s.choose(2, 'You');
      s.casts('Hangarback Walker', 0, { x: 3 }); s.all_(); keep(s, { w: s.one('Hangarback Walker') });
      s.casts('Rally the Galadhrim', 0, { at: (s as any).w }); s.all_(); s.mark('after Rally');
      s.casts('Fatal Push', 1, { at: (s as any).w }); s.all_();
    },
    facts: [
      { ask: 'How many Hangarback Walkers does You control after Rally the Galadhrim has resolved?', be: 1, rule: '704.5f', at: 'after Rally', see: (s) => s.count('Hangarback Walker', 0) },
      { ask: 'How many Thopters does You control then?', be: 0, rule: '603.10a', at: 'after Rally', see: (s) => s.count('Thopter', 0) },
      { ask: "You's life then", be: 39, rule: '603.10a', at: 'after Rally', see: (s) => s.life(0) },
      { ask: 'How many Thopters does You control at the end?', be: 3, rule: '202.3e', see: (s) => s.count('Thopter', 0) },
      { ask: "Cara's life at the end", be: 42, rule: '603.10a', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-CP-05', seam: 'copies × X of a spell copied on the stack, then copied as a permanent',
    setup: 'You: Hangarback Walker and Double Major in hand. Opp: Kambal, Profiteering Mayor. Cara: nothing that matters. Everybody at 40.',
    steps: ['You cast Hangarback Walker with X = 2', 'With it on the stack You cast Double Major on it', 'Everything resolves'],
    seats: [{ hand: ['Hangarback Walker', 'Double Major'] }, { battlefield: ['Kambal, Profiteering Mayor'] }, { battlefield: ['Island'] }],
    play: (s) => { s.casts('Hangarback Walker', 0, { x: 2 }); s.casts('Double Major', 0, { at: 'Hangarback Walker' }); s.all_(); },
    facts: [
      { ask: "Power/toughness of each Hangarback Walker You controls", be: ['2/2', '2/2'], rule: '707.10', see: (s) => pts(s, 'Hangarback Walker') },
      { ask: 'How many Hangarback Walkers does Opp control?', be: 0, rule: '202.3e', see: (s) => s.count('Hangarback Walker', 1) },
      { ask: 'How many Thopters does Opp control?', be: 0, rule: '603.10a', see: (s) => s.count('Thopter', 1) },
      { ask: "Opp's life", be: 41, rule: '603.6a', see: (s) => s.life(1) },
      { ask: "Cara's life", be: 39, rule: '603.6a', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-CP-06', seam: 'copies × a face-down permanent that is later turned face up',
    setup: "You: Reality Shift and Sakashima's Student in hand. Opp: Lab Bear; the top card of Opp's library is Lab Dragon. Cara: nothing that matters.",
    steps: ["You cast Reality Shift on Opp's Lab Bear", "You cast Sakashima's Student for its mana cost; it enters as a copy of Opp's face-down creature", 'Opp turns the manifested Lab Dragon face up for its mana cost', "You try to turn Sakashima's Student face up"],
    seats: [{ hand: ['Reality Shift', "Sakashima's Student"] }, { battlefield: ['Lab Bear'], library: ['Lab Dragon'] }, { battlefield: ['Island'] }],
    play: (s) => {
      s.casts('Reality Shift', 0, { at: 'Lab Bear' }); s.all_();
      s.choose(0, s.one('Lab Dragon')); s.casts("Sakashima's Student", 0); s.all_();
      s.prio(1); up(s, 'Lab Dragon', 1); s.all_(); s.prio(0);
      keep(s, { got: s.tries(() => up(s, "Sakashima's Student")) });
    },
    facts: [
      { ask: 'Power/toughness of Lab Dragon at the end', be: '5/5', rule: '708.8', see: (s) => s.pt('Lab Dragon') },
      { ask: "Power/toughness of Sakashima's Student at the end", be: '2/2', rule: '707.2b', see: (s) => s.pt("Sakashima's Student") },
      { ask: "Does Sakashima's Student have flying?", be: false, rule: '708.2', see: (s) => s.has("Sakashima's Student", 'flying') },
      { ask: "Is Sakashima's Student a Dragon?", be: false, rule: '708.2', see: (s) => s.types("Sakashima's Student").includes('Dragon') },
      { ask: "Could You turn Sakashima's Student face up?", be: false, rule: '707.2', see: (s) => (s as any).got },
    ],
  },
  {
    id: 'S-CP-07', seam: 'face-down × enters triggers, turned-face-up counters, ward and dying as itself',
    setup: 'You: Experiment Twelve, Hunted Bonebrute in hand. Opp: nothing that matters. Cara: Lab Kill in hand. Everybody at 40.',
    steps: ['You cast Hunted Bonebrute face down (disguise); it resolves', 'You turn it face up for its disguise cost; everything resolves', 'Cara casts Lab Kill on Hunted Bonebrute'],
    seats: [{ battlefield: ['Experiment Twelve'], hand: ['Hunted Bonebrute'] }, { battlefield: ['Island'] }, { hand: ['Lab Kill'] }],
    play: (s) => { s.casts('Hunted Bonebrute', 0, { faceDown: 'disguise' }); s.all_(); s.prio(0); up(s, 'Hunted Bonebrute'); s.all_(); s.mark('it is face up'); s.casts('Lab Kill', 2, { at: 'Hunted Bonebrute' }); s.all_(); },
    facts: [
      { ask: 'Power/toughness of Hunted Bonebrute once face up and all triggers resolved', be: '12/8', rule: '708.8', at: 'it is face up', see: (s) => s.pt('Hunted Bonebrute') },
      { ask: 'How many Dogs are on the battlefield then?', be: 0, rule: '708.8', at: 'it is face up', see: (s) => s.count('Dog') },
      { ask: 'How many times was Cara asked to pay something?', be: 0, rule: '702.168a', see: (s) => s.askedOf(2, { kind: 'pay' }).length },
      { ask: 'Where is Hunted Bonebrute at the end?', be: 'You graveyard', rule: '701.8a', see: (s) => s.where('Hunted Bonebrute') },
      { ask: "Opp's life at the end", be: 37, rule: '603.10a', see: (s) => s.life(1) },
      { ask: "You's life at the end", be: 40, rule: '603.10a', see: (s) => s.life(0) },
    ],
  },
  {
    id: 'S-CP-08', seam: 'face-down × dying, returned face down and turned face up by an effect',
    setup: 'You: Yarus, Roar of the Old Gods; Greenbelt Radical in hand. Opp: Lab Kill in hand. Cara: Blood Artist. Everybody at 40.',
    steps: ['You cast Greenbelt Radical face down (disguise); it resolves', 'Opp casts Lab Kill on it and pays when asked to', "Everything resolves; Cara's Blood Artist targets Opp every time it triggers"],
    seats: [{ battlefield: ['Yarus, Roar of the Old Gods'], hand: ['Greenbelt Radical'] }, { hand: ['Lab Kill'] }, { battlefield: ['Blood Artist'] }],
    play: (s) => { lands(s, 1); s.casts('Greenbelt Radical', 0, { faceDown: 'disguise' }); s.all_(); s.choose(2, 'Opp'); s.yes(1); s.casts('Lab Kill', 1, { at: s.one('Greenbelt Radical') }); s.all_(); },
    facts: [
      { ask: 'How many times was Opp asked to pay something?', be: 1, rule: '702.168a', see: (s) => s.askedOf(1, { kind: 'pay' }).length },
      { ask: 'Power/toughness of Greenbelt Radical', be: '5/5', rule: '708.8', see: (s) => s.pt('Greenbelt Radical') },
      { ask: 'Power/toughness of Yarus', be: '5/5', rule: '603.2', see: (s) => s.pt('Yarus, Roar of the Old Gods') },
      { ask: 'Does Yarus have trample?', be: true, rule: '603.2', see: (s) => s.has('Yarus, Roar of the Old Gods', 'trample') },
      { ask: "Opp's life", be: 39, rule: '603.10a', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-CP-09', seam: 'face-down × a dies trigger the face-down card does not have',
    setup: 'You: Ashcloud Phoenix, face up. Opp, Cara and Dani: Lab Kill in hand each. Everybody at 40.',
    steps: ['Opp casts Lab Kill on Ashcloud Phoenix; everything resolves', 'You turn Ashcloud Phoenix face up for its morph cost; everything resolves', 'Cara casts Lab Kill on Ashcloud Phoenix; everything resolves', 'Dani casts Lab Kill on Ashcloud Phoenix; everything resolves'],
    seats: [{ battlefield: ['Ashcloud Phoenix'] }, { hand: ['Lab Kill'] }, { hand: ['Lab Kill'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.casts('Lab Kill', 1, { at: 'Ashcloud Phoenix' }); s.all_(); s.mark('after the first');
      s.prio(0); up(s, 'Ashcloud Phoenix'); s.all_(); s.mark('turned up');
      s.casts('Lab Kill', 2, { at: s.one('Ashcloud Phoenix') }); s.all_(); s.mark('after the second');
      s.casts('Lab Kill', 3, { at: s.one('Ashcloud Phoenix') }); s.all_();
    },
    facts: [
      { ask: 'Power/toughness of the Phoenix after the first Lab Kill', be: '2/2', rule: '708.2a', at: 'after the first', see: (s) => s.pt('Ashcloud Phoenix') },
      { ask: 'Does it have flying then?', be: false, rule: '708.2a', at: 'after the first', see: (s) => s.has('Ashcloud Phoenix', 'flying') },
      { ask: "You's life once it has been turned face up", be: 38, rule: '708.8', at: 'turned up', see: (s) => s.life(0) },
      { ask: 'Where is it after the second Lab Kill?', be: 'You battlefield', rule: '603.10a', at: 'after the second', see: (s) => s.where('Ashcloud Phoenix') },
      { ask: 'Where is it after the third Lab Kill?', be: 'You graveyard', rule: '603.10a', see: (s) => s.where('Ashcloud Phoenix') },
      { ask: "Dani's life at the end", be: 38, rule: '708.3', see: (s) => s.life(3) },
    ],
  },
  {
    id: 'S-CP-10', seam: 'face-down × exiled and returned, against being turned face up',
    setup: 'You: Trail of Mystery and Pyrotechnic Performer; Thelonite Hermit is the only card in hand. Opp: nothing that matters. Cara: Lab Blink in hand. Everybody at 40.',
    steps: ['You cast Thelonite Hermit face down (morph); it resolves', 'You say yes to any search and take a Forest', 'Cara casts Lab Blink on the face-down creature; everything resolves'],
    seats: [{ battlefield: ['Trail of Mystery', 'Pyrotechnic Performer'], hand: ['Thelonite Hermit'] }, { battlefield: ['Island'] }, { hand: ['Lab Blink'] }],
    play: (s) => { s.casts('Thelonite Hermit', 0, { faceDown: 'morph' }); s.all_(); s.mark('face down'); s.casts('Lab Blink', 2, { at: s.one('Thelonite Hermit') }); s.all_(); },
    facts: [
      { ask: 'Power/toughness of the Hermit before Lab Blink', be: '2/2', rule: '708.2', at: 'face down', see: (s) => s.pt('Thelonite Hermit') },
      { ask: 'Power/toughness of the Hermit at the end', be: '1/1', rule: '400.7', see: (s) => s.pt('Thelonite Hermit') },
      { ask: 'How many Saprolings does You control?', be: 0, rule: '708.8', see: (s) => s.count('Saproling', 0) },
      { ask: "Opp's life", be: 40, rule: '708.8', see: (s) => s.life(1) },
      { ask: "Cards in You's hand", be: 1, rule: '603.6a', see: (s) => s.handSize(0) },
    ],
  },
  {
    id: 'S-CP-11', seam: 'face-down × a manifested instant, turned up or exiled and returned',
    setup: "You: Reality Shift in hand. Opp: Lab Bear; the top card of Opp's library is Lab Zap. Cara: Lab Blink in hand.",
    steps: ["You cast Reality Shift on Opp's Lab Bear", 'Opp tries to turn the manifested card face up', 'Cara casts Lab Blink on it'],
    seats: [{ hand: ['Reality Shift'] }, { battlefield: ['Lab Bear'], library: ['Lab Zap'] }, { hand: ['Lab Blink'] }],
    play: (s) => { s.casts('Reality Shift', 0, { at: 'Lab Bear' }); s.all_(); s.mark('manifested'); s.prio(1); keep(s, { got: s.tries(() => up(s, 'Lab Zap', 1)) }); s.casts('Lab Blink', 2, { at: s.one('Lab Zap') }); s.all_(); },
    facts: [
      { ask: 'Where is Lab Zap after Reality Shift?', be: 'Opp battlefield', rule: '701.40a', at: 'manifested', see: (s) => s.where('Lab Zap') },
      { ask: 'Its power/toughness then', be: '2/2', rule: '701.40a', at: 'manifested', see: (s) => s.pt('Lab Zap') },
      { ask: 'Could Opp turn it face up?', be: false, rule: '701.40b', see: (s) => (s as any).got },
      { ask: 'Where is Lab Zap after Lab Blink?', be: 'Opp exile', rule: '400.4a', see: (s) => s.where('Lab Zap') },
    ],
  },
  {
    id: 'S-CP-12', seam: 'face-down × an effect that turns up what cannot be turned up',
    setup: 'You: Scroll of Fate, Skirk Alarmist and Pyrotechnic Performer; Lab Zap is the only card in hand. Opp: nothing that matters. Cara: Blood Artist. Everybody at 40.',
    steps: ['You activate Scroll of Fate and manifest Lab Zap', "You activate Skirk Alarmist on that face-down creature", "The game goes on to Opp's upkeep; Cara's Blood Artist targets Opp every time it triggers"],
    seats: [{ battlefield: ['Scroll of Fate', 'Skirk Alarmist', 'Pyrotechnic Performer'], hand: ['Lab Zap'] }, { battlefield: ['Island'] }, { battlefield: ['Blood Artist'] }],
    play: (s) => {
      s.choose(2, 'Opp'); s.activate('Scroll of Fate', 0, 0); s.all_();
      s.activate('Skirk Alarmist', 0, 0, { at: s.one('Lab Zap') }); s.all_(); s.mark('after the Alarmist');
      nextUpkeep(s); s.all_();
    },
    facts: [
      { ask: "Where is Lab Zap after Skirk Alarmist's ability resolved?", be: 'You battlefield', rule: '701.40g', at: 'after the Alarmist', see: (s) => s.where('Lab Zap') },
      { ask: 'Its power/toughness then', be: '2/2', rule: '701.40g', at: 'after the Alarmist', see: (s) => s.pt('Lab Zap') },
      { ask: "Opp's life then", be: 40, rule: '701.40g', at: 'after the Alarmist', see: (s) => s.life(1) },
      { ask: "Where is Lab Zap in Opp's upkeep?", be: 'You graveyard', rule: '603.7c', see: (s) => s.where('Lab Zap') },
      { ask: "Opp's life in Opp's upkeep", be: 39, rule: '603.10a', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-CP-13', seam: 'faces × mana value of a back face and of a copy of it',
    setup: "You: Heliod, the Radiant Dawn. Opp: Sakashima's Student in hand. Cara: Ratchet Bomb with no counters.",
    steps: ["On You's turn You activate Heliod's ability and it transforms", "On Opp's turn, in the first main phase, Opp casts Sakashima's Student for its mana cost; it enters as a copy of Heliod, the Warped Eclipse", 'Cara activates the second ability of Ratchet Bomb (tap and sacrifice it)'],
    seats: [{ battlefield: ['Heliod, the Radiant Dawn'] }, { hand: ["Sakashima's Student"] }, { battlefield: ['Ratchet Bomb'] }],
    play: (s) => {
      s.activate('Heliod, the Radiant Dawn', 0, 0); s.all_(); s.turnOf(1, 'main1');
      s.choose(1, s.one('Heliod, the Radiant Dawn')); s.casts("Sakashima's Student", 1); s.all_(); s.mark('the copy is in');
      s.activate('Ratchet Bomb', 1, 2); s.all_();
    },
    facts: [
      { ask: "Power/toughness of You's Heliod", be: '4/6', rule: '701.27a', at: 'the copy is in', see: (s) => s.pt('Heliod, the Radiant Dawn', 0) },
      { ask: "Power/toughness of Sakashima's Student", be: '4/6', rule: '707.8', at: 'the copy is in', see: (s) => s.pt("Sakashima's Student") },
      { ask: "Where is Sakashima's Student at the end?", be: 'Opp graveyard', rule: '202.3b', see: (s) => s.where("Sakashima's Student") },
      { ask: "Where is You's Heliod at the end?", be: 'You battlefield', rule: '202.3b', see: (s) => s.where('Heliod, the Radiant Dawn') },
    ],
  },
  {
    id: 'S-CP-14', seam: 'faces × exiled and returned transformed, then returned to hand',
    setup: 'You: Ajani, Nacatl Pariah in hand. Opp: Lab Kill in hand. Cara: Sink into Stupor in hand.',
    steps: ['You cast Ajani, Nacatl Pariah; everything resolves', "Opp casts Lab Kill on You's Cat Warrior token; You say yes to Ajani's trigger", 'Cara casts Sink into Stupor on Ajani; it resolves', 'You cast Ajani, Nacatl Pariah again; everything resolves'],
    seats: [{ hand: ['Ajani, Nacatl Pariah'] }, { hand: ['Lab Kill'] }, { hand: ['Sink into Stupor'] }],
    play: (s) => {
      s.casts('Ajani, Nacatl Pariah', 0); s.all_(); s.yes(0); s.casts('Lab Kill', 1, { at: 'Cat Warrior' }); s.all_(); s.mark('returned');
      s.casts('Sink into Stupor', 2, { at: s.one('Ajani, Nacatl Pariah') }); s.all_(); s.mark('bounced');
      s.casts('Ajani, Nacatl Pariah', 0); s.all_();
    },
    facts: [
      { ask: "Is Ajani a planeswalker after his trigger has resolved?", be: true, rule: '712.11a', at: 'returned', see: (s) => s.types('Ajani, Nacatl Pariah').includes('Planeswalker') },
      { ask: 'How many loyalty counters does he have then?', be: 3, rule: '306.5b', at: 'returned', see: (s) => s.counter('Ajani, Nacatl Pariah', 'loyalty') },
      { ask: 'Where is Ajani after Sink into Stupor?', be: 'You hand', rule: '400.7', at: 'bounced', see: (s) => s.where('Ajani, Nacatl Pariah') },
      { ask: "Ajani's power/toughness at the end", be: '1/2', rule: '712.8', see: (s) => s.pt('Ajani, Nacatl Pariah') },
      { ask: 'How many Cat Warrior tokens does You control at the end?', be: 1, rule: '603.6a', see: (s) => s.count('Cat Warrior', 0) },
    ],
  },
  {
    id: 'S-CP-15', seam: 'faces × a token copy of a transformed permanent',
    setup: 'You: Mayor of Avabruck; Moonmist and Rally the Galadhrim in hand. Opp: nothing that matters. No other spells are cast.',
    steps: ['You cast Moonmist', 'You cast Rally the Galadhrim (no conspire) on Howlpack Alpha', "The game goes to You's end step; its triggers resolve", "The game goes on to Opp's upkeep; its triggers resolve"],
    seats: [{ battlefield: ['Mayor of Avabruck'], hand: ['Moonmist', 'Rally the Galadhrim'] }, { battlefield: ['Island'] }],
    play: (s) => {
      s.casts('Moonmist', 0); s.all_(); s.casts('Rally the Galadhrim', 0, { at: s.one('Mayor of Avabruck') }); s.all_(); s.mark('after Rally');
      until(s, 'end'); s.all_(); s.mark('end step'); nextUpkeep(s); s.all_();
    },
    facts: [
      { ask: 'Power/toughness of each Howlpack Alpha after Rally the Galadhrim', be: ['4/4', '4/4'], rule: '707.8a', at: 'after Rally', see: (s) => pts(s, 'Howlpack Alpha') },
      { ask: "Power/toughness of each Wolf token in You's end step, triggers resolved", be: ['4/4', '4/4'], rule: '707.8a', at: 'end step', see: (s) => pts(s, 'Wolf') },
      { ask: "How many Howlpack Alphas does You control after Opp's upkeep triggers?", be: 0, rule: '701.27a', see: (s) => s.count('Howlpack Alpha', 0) - s.perms('Howlpack Alpha', 0).filter((i) => (s as any).chars(i).name !== 'Howlpack Alpha').length },
      { ask: 'Power/toughness of each Mayor of Avabruck then', be: ['2/2', '2/2'], rule: '707.8a', see: (s) => pts(s, 'Mayor of Avabruck') },
      { ask: 'Power/toughness of each Wolf token then', be: ['2/2', '2/2'], rule: '701.27a', see: (s) => pts(s, 'Wolf') },
    ],
  },
  {
    id: 'S-CP-16', seam: 'faces × mana value of an Adventure and of its creature, on the stack',
    setup: "You: Thranduil, Sindarin Liege in hand; the top four cards of You's library are Lab Bear, Lab Ox, Lab Bolt, Lab Relic. Opp: Disdainful Stroke in hand.",
    steps: ['You cast Silvan Rally (the Adventure of Thranduil)', 'Opp tries to cast Disdainful Stroke on it', 'Silvan Rally resolves', 'You cast Thranduil, Sindarin Liege from exile', 'Opp tries to cast Disdainful Stroke on it; if cast, it resolves'],
    seats: [{ hand: ['Thranduil, Sindarin Liege'], library: ['Lab Bear', 'Lab Ox', 'Lab Bolt', 'Lab Relic'] }, { hand: ['Disdainful Stroke'] }],
    play: (s) => {
      s.casts('Thranduil, Sindarin Liege', 0, { half: 1 }); keep(s, { got: s.tries(() => s.casts('Disdainful Stroke', 1)) }); s.all_(); s.mark('Rally resolved');
      s.casts('Thranduil, Sindarin Liege', 0, { from: 'exile' }); keep(s, { got2: s.tries(() => s.casts('Disdainful Stroke', 1)) }); s.all_();
    },
    facts: [
      { ask: 'Could Opp cast Disdainful Stroke on Silvan Rally?', be: false, rule: '716.3b', see: (s) => (s as any).got },
      { ask: 'Where is the Thranduil card after Silvan Rally resolved?', be: 'You exile', rule: '716.3d', at: 'Rally resolved', see: (s) => s.where('Thranduil, Sindarin Liege') },
      { ask: 'Could Opp cast Disdainful Stroke on Thranduil, Sindarin Liege?', be: true, rule: '716.4', see: (s) => (s as any).got2 },
      { ask: 'Where is the Thranduil card at the end?', be: 'You graveyard', rule: '701.6a', see: (s) => s.where('Thranduil, Sindarin Liege') },
      { ask: 'Where is Lab Relic at the end?', be: 'You graveyard', rule: '701.17a', see: (s) => s.where('Lab Relic') },
    ],
  },
  {
    id: 'S-CP-17', seam: 'copies × an adventurer card cast from exile, the copy becoming a token',
    setup: 'You: Nalfeshnee; Brazen Borrower in hand. Opp: Lab Ox. Cara: Blood Artist. Everybody at 40.',
    steps: ["You cast Petty Theft (the Adventure of Brazen Borrower) on Opp's Lab Ox; it resolves", 'You cast Brazen Borrower from exile; everything resolves', "The game goes on to Opp's upkeep; Cara's Blood Artist targets Opp every time it triggers"],
    seats: [{ battlefield: ['Nalfeshnee'], hand: ['Brazen Borrower'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Blood Artist'] }],
    play: (s) => {
      s.choose(2, 'Opp'); s.casts('Brazen Borrower', 0, { half: 1, at: 'Lab Ox' }); s.all_(); s.mark('Theft resolved');
      s.casts('Brazen Borrower', 0, { from: 'exile' }); s.all_(); s.mark('Borrower resolved'); nextUpkeep(s); s.all_();
    },
    facts: [
      { ask: 'Where is Lab Ox after Petty Theft?', be: 'Opp hand', rule: '608.2c', at: 'Theft resolved', see: (s) => s.where('Lab Ox') },
      { ask: 'How many Brazen Borrowers does You control after casting it from exile?', be: 2, rule: '608.3f', at: 'Borrower resolved', see: (s) => s.count('Brazen Borrower', 0) },
      { ask: 'How many of them have haste?', be: 1, rule: '707.10', at: 'Borrower resolved', see: (s) => having(s, 'Brazen Borrower', 'haste') },
      { ask: "How many does You control in Opp's upkeep?", be: 1, rule: '707.10f', see: (s) => s.count('Brazen Borrower', 0) },
      { ask: "Opp's life in Opp's upkeep", be: 39, rule: '603.10a', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-CP-18', seam: 'faces × mana value of split cards met by cascade',
    setup: "You: Sakashima's Protege in hand; the top two cards of You's library are Dusk // Dawn, then Cut // Ribbons. Opp: Lab Ox. Cara: Lab Dragon. No permanent has entered the battlefield this turn.",
    steps: ["You cast Sakashima's Protege from hand", 'With cascade You cast whatever card may be cast, choosing the half Cut if there is a choice of halves, on Lab Ox', "Everything resolves; Sakashima's Protege copies nothing"],
    seats: [{ hand: ["Sakashima's Protege"], library: ['Dusk', 'Cut'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Dragon'] }],
    play: (s) => { s.choose(0, 'Lab Ox'); s.casts("Sakashima's Protege", 0); s.all_(); },
    facts: [
      { ask: 'Where is Dusk // Dawn?', be: 'You library', rule: '202.3d', see: (s) => s.where('Dusk') },
      { ask: 'Where is Cut // Ribbons?', be: 'You graveyard', rule: '702.85a', see: (s) => s.where('Cut') },
      { ask: 'Where is Lab Ox?', be: 'Opp graveyard', rule: '704.5g', see: (s) => s.where('Lab Ox') },
      { ask: 'Where is Lab Dragon?', be: 'Cara battlefield', rule: '702.85a', see: (s) => s.where('Lab Dragon') },
      { ask: "Power/toughness of Sakashima's Protege", be: '3/1', rule: '614.12', see: (s) => s.pt("Sakashima's Protege") },
    ],
  },
  {
    id: 'S-CP-19', seam: 'copies × a Room, its doors and its mana value',
    setup: 'You: Spiked Corridor // Torture Pit and Mirrormade in hand. Opp: nothing that matters. Cara: Ratchet Bomb with no counters. Everybody at 40.',
    steps: ['You cast Spiked Corridor (left half); everything resolves', 'You cast Mirrormade; it enters as a copy of that Room', 'Cara activates the second ability of Ratchet Bomb (tap and sacrifice it)', 'Every damage trigger You gets targets Cara'],
    seats: [{ hand: ['Spiked Corridor', 'Mirrormade'] }, { battlefield: ['Island'] }, { battlefield: ['Ratchet Bomb'] }],
    play: (s) => {
      s.casts('Spiked Corridor', 0, { half: 0 }); s.all_(); s.choose(0, s.one('Spiked Corridor')); s.casts('Mirrormade', 0); s.all_(); s.mark('Mirrormade is in');
      s.choose(0, 'Cara'); s.choose(0, 'Cara'); s.choose(0, 'Cara'); s.activate('Ratchet Bomb', 1, 2); s.all_();
    },
    facts: [
      { ask: 'How many Devils does You control after Mirrormade resolved?', be: 3, rule: '709.5d', at: 'Mirrormade is in', see: (s) => s.count('Devil', 0) },
      { ask: 'Is Mirrormade a Room then?', be: true, rule: '709.5a', at: 'Mirrormade is in', see: (s) => s.types('Mirrormade').includes('Room') },
      { ask: 'Where is Mirrormade at the end?', be: 'You graveyard', rule: '709.5', see: (s) => s.where('Mirrormade') },
      { ask: 'Where is Spiked Corridor // Torture Pit at the end?', be: 'You battlefield', rule: '709.5', see: (s) => s.where('Spiked Corridor') },
      { ask: "Cara's life at the end", be: 37, rule: '709.5', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-CP-20', seam: 'copies × damage already marked, counters, and a dies trigger copied away',
    setup: 'You: Lab Bear; Lab Zap and Mirrorweave in hand. Opp: Lab Ox with one +1/+1 counter. Cara: Kokusho, the Evening Star. Everybody at 40.',
    steps: ['You cast Lab Zap on Kokusho', 'You cast Mirrorweave on Lab Bear', "The game goes on to Opp's upkeep"],
    seats: [{ battlefield: ['Lab Bear'], hand: ['Lab Zap', 'Mirrorweave'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Kokusho, the Evening Star'] }],
    play: (s) => {
      s.counters('Lab Ox', '+1/+1', 1, 1); s.casts('Lab Zap', 0, { at: 'Kokusho, the Evening Star' }); s.all_(); s.mark('after Lab Zap');
      s.casts('Mirrorweave', 0, { at: 'Lab Bear' }); s.all_(); s.mark('after Mirrorweave'); nextUpkeep(s); s.all_();
    },
    facts: [
      { ask: 'Where is Kokusho after Lab Zap?', be: 'Cara battlefield', rule: '704.5g', at: 'after Lab Zap', see: (s) => s.where('Kokusho, the Evening Star') },
      { ask: 'Where is Kokusho after Mirrorweave?', be: 'Cara graveyard', rule: '704.5g', at: 'after Mirrorweave', see: (s) => s.where('Kokusho, the Evening Star') },
      { ask: "Power/toughness of Opp's creature after Mirrorweave", be: '3/3', rule: '613.4c', at: 'after Mirrorweave', see: (s) => s.pt('Lab Ox', 1) },
      { ask: "You's life at the end", be: 40, rule: '603.10a', see: (s) => s.life(0) },
      { ask: "Power/toughness of Opp's creature in Opp's upkeep", be: '4/4', rule: '514.2', see: (s) => s.pt('Lab Ox', 1) },
    ],
  },
  {
    id: 'S-CP-21', seam: 'last known × a commander dying as a copy of another card',
    setup: "You: Scion of the Ur-Dragon, You's commander, on the battlefield; Kokusho, the Evening Star is on top of You's library. Opp: Lab Kill in hand. Cara and Dani: nothing that matters. Everybody at 40.",
    steps: ["You activate Scion's ability and find Kokusho", 'Opp casts Lab Kill on Scion of the Ur-Dragon', 'You put Scion into the command zone if asked; everything resolves'],
    seats: [{ command: ['Scion of the Ur-Dragon'], library: ['Kokusho, the Evening Star'] }, { hand: ['Lab Kill'] }, { battlefield: ['Island'] }, { battlefield: ['Swamp'] }],
    play: (s) => {
      s.bring('Scion of the Ur-Dragon'); s.choose(0, 'Kokusho, the Evening Star'); s.activate('Scion of the Ur-Dragon', 0, 0); s.all_(); s.mark('Scion is a copy');
      s.yes(0); s.casts('Lab Kill', 1, { at: s.one('Scion of the Ur-Dragon') }); s.all_();
    },
    facts: [
      { ask: "Scion's power/toughness after its ability resolved", be: '5/5', rule: '707.2', at: 'Scion is a copy', see: (s) => s.pt('Scion of the Ur-Dragon') },
      { ask: 'Where is the Kokusho card then?', be: 'You graveyard', rule: '707.2', at: 'Scion is a copy', see: (s) => cards(s, 'Kokusho, the Evening Star') },
      { ask: "Dani's life at the end", be: 35, rule: '603.10a', see: (s) => s.life(3) },
      { ask: "You's life at the end", be: 55, rule: '603.10a', see: (s) => s.life(0) },
      { ask: 'Where is Scion of the Ur-Dragon at the end?', be: 'You command', rule: '903.9a', see: (s) => s.where('Scion of the Ur-Dragon') },
    ],
  },
  {
    id: 'S-CP-22', seam: 'copies × a land that is a creature until end of turn, attacking and damaged',
    setup: 'You: Shore Leave Planet (untapped) and Lab Dragon. Opp: no creatures, at 40. Cara: Lab Zap in hand.',
    steps: ["In You's first main phase You activate the last ability of Shore Leave Planet on Lab Dragon", 'You attack Opp with Shore Leave Planet alone; no blocks', "In You's second main phase Cara casts Lab Zap on Shore Leave Planet", "The game goes on to Opp's upkeep"],
    seats: [{ battlefield: ['Shore Leave Planet', 'Lab Dragon'] }, { battlefield: ['Island'] }, { hand: ['Lab Zap'] }],
    play: (s) => {
      s.activate('Shore Leave Planet', 0, 0, { at: 'Lab Dragon' }); s.all_(); s.mark('it is a copy');
      s.attacks(['Shore Leave Planet'], 1); s.blocks(); s.damage(); s.casts('Lab Zap', 2, { at: s.one('Shore Leave Planet') }); s.all_(); nextUpkeep(s); s.all_();
    },
    facts: [
      { ask: 'Is Shore Leave Planet a land once its ability has resolved?', be: false, rule: '707.2', at: 'it is a copy', see: (s) => s.types('Shore Leave Planet').includes('Land') },
      { ask: 'Is it an artifact then?', be: true, rule: '707.9b', at: 'it is a copy', see: (s) => s.types('Shore Leave Planet').includes('Artifact') },
      { ask: "Opp's life at the end", be: 35, rule: '510.1a', see: (s) => s.life(1) },
      { ask: "Where is Shore Leave Planet in Opp's upkeep?", be: 'You battlefield', rule: '514.2', see: (s) => s.where('Shore Leave Planet') },
      { ask: 'Is it a creature then?', be: false, rule: '514.2', see: (s) => s.types('Shore Leave Planet').includes('Creature') },
      { ask: 'Is it tapped then?', be: true, rule: '707.4', see: (s) => s.tapped('Shore Leave Planet') },
    ],
  },
  {
    id: 'S-CP-23', seam: 'copies × the legend rule and an exception copied on',
    setup: 'You: Miirym, Sentinel Wyrm; Kokusho, the Evening Star, Second Harvest and Rally the Galadhrim in hand. Opp and Cara: nothing that matters. Everybody at 40.',
    steps: ['You cast Kokusho; everything resolves', 'You cast Second Harvest; everything resolves', 'You cast Rally the Galadhrim (no conspire) on the Kokusho card (not a token); everything resolves; whichever permanents You must choose between, any choice'],
    seats: [{ battlefield: ['Miirym, Sentinel Wyrm'], hand: ['Kokusho, the Evening Star', 'Second Harvest', 'Rally the Galadhrim'] }, { battlefield: ['Island'] }, { battlefield: ['Island'] }],
    play: (s) => {
      s.casts('Kokusho, the Evening Star', 0); s.resolve(); keep(s, { k: s.one('Kokusho, the Evening Star') }); s.all_(); s.mark('Kokusho and Miirym');
      s.casts('Second Harvest', 0); s.all_(); s.mark('after Harvest');
      s.casts('Rally the Galadhrim', 0, { at: (s as any).k }); s.all_();
    },
    facts: [
      { ask: "How many Kokushos does You control after Miirym's trigger?", be: 2, rule: '707.9b', at: 'Kokusho and Miirym', see: (s) => s.count('Kokusho, the Evening Star', 0) },
      { ask: 'How many after Second Harvest?', be: 3, rule: '707.3', at: 'after Harvest', see: (s) => s.count('Kokusho, the Evening Star', 0) },
      { ask: "Opp's life after Second Harvest", be: 40, rule: '704.5j', at: 'after Harvest', see: (s) => s.life(1) },
      { ask: 'How many Kokushos does You control at the end?', be: 3, rule: '704.5j', see: (s) => s.count('Kokusho, the Evening Star', 0) },
      { ask: "Cara's life at the end", be: 35, rule: '603.10a', see: (s) => s.life(2) },
      { ask: "You's life at the end", be: 50, rule: '603.10a', see: (s) => s.life(0) },
    ],
  },
  {
    id: 'S-CP-24', seam: 'copies × being a commander',
    setup: "You: Yarus, Roar of the Old Gods, You's commander, on the battlefield, with Tempestra, Dame of Games, Thunderfoot Baloth and Lab Relic. Opp: nothing that matters. Cara: Lab Kill in hand.",
    steps: ["You activate Tempestra's ability on Yarus, sacrificing Lab Relic; it resolves", 'Cara casts Lab Kill on the Yarus card (not the token); You puts it into the command zone if asked'],
    seats: [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ['Tempestra, Dame of Games', 'Thunderfoot Baloth', 'Lab Relic'] }, { battlefield: ['Island'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.bring('Yarus, Roar of the Old Gods'); keep(s, { y: s.one('Yarus, Roar of the Old Gods') });
      s.activate('Tempestra, Dame of Games', 0, 0, { at: (s as any).y }); s.all_(); s.mark('two of them');
      s.yes(0); s.casts('Lab Kill', 2, { at: (s as any).y }); s.all_();
    },
    facts: [
      { ask: 'How many permanents named Yarus does You control after the ability resolved?', be: 2, rule: '707.9b', at: 'two of them', see: (s) => s.count('Yarus, Roar of the Old Gods', 0) },
      { ask: 'Power/toughness of Thunderfoot Baloth then', be: '7/7', rule: '903.3d', at: 'two of them', see: (s) => s.pt('Thunderfoot Baloth') },
      { ask: 'Zones where something named Yarus is at the end', be: ['You battlefield', 'You command'], rule: '903.9a', see: (s) => s.where('Yarus, Roar of the Old Gods') },
      { ask: 'Power/toughness of Thunderfoot Baloth at the end', be: '5/5', rule: '903.3', see: (s) => s.pt('Thunderfoot Baloth') },
      { ask: 'Power/toughness of the Yarus token at the end', be: '4/4', rule: '903.3', see: (s) => s.pt('Yarus, Roar of the Old Gods') },
    ],
  },
  {
    id: 'S-CP-25', seam: 'last known × power of a face-down creature with a counter, exiled',
    setup: "You: Valgavoth's Onslaught in hand; the top two cards of You's library are Lab Dragon and Lab Bolt. Opp: nothing that matters. Cara: Swords to Plowshares in hand. Everybody at 40.",
    steps: ["You cast Valgavoth's Onslaught with X = 1 and manifest Lab Dragon", 'Cara casts Swords to Plowshares on the face-down creature'],
    seats: [{ hand: ["Valgavoth's Onslaught"], library: ['Lab Dragon', 'Lab Bolt'] }, { battlefield: ['Island'] }, { hand: ['Swords to Plowshares'] }],
    play: (s) => { s.choose(0, 'Lab Dragon'); s.casts("Valgavoth's Onslaught", 0, { x: 1 }); s.all_(); s.mark('manifested'); s.casts('Swords to Plowshares', 2, { at: s.one('Lab Dragon') }); s.all_(); },
    facts: [
      { ask: 'Power/toughness of the manifested creature', be: '3/3', rule: '701.40a', at: 'manifested', see: (s) => s.pt('Lab Dragon') },
      { ask: 'Where is Lab Bolt?', be: 'You graveyard', rule: '701.62a', at: 'manifested', see: (s) => s.where('Lab Bolt') },
      { ask: "You's life at the end", be: 43, rule: '608.2h', see: (s) => s.life(0) },
      { ask: "Cara's life at the end", be: 40, rule: '608.2h', see: (s) => s.life(2) },
      { ask: 'Where is Lab Dragon at the end?', be: 'You exile', rule: '708.9', see: (s) => s.where('Lab Dragon') },
    ],
  },
  {
    id: 'S-CP-26', seam: 'last known × a creature that lost its abilities and gained one afterwards',
    setup: "You: Whisperwood Elemental, Solemn Simulacrum and Lab Bear; Lab Wrath is the only card in hand; the top two cards of You's library are Lab Ox and Lab Dragon. Opp: Unable to Scream attached to You's Solemn Simulacrum. Cara: Lab Elf.",
    steps: ["You activate Whisperwood Elemental's ability (sacrificing it); it resolves", 'You cast Lab Wrath; everything resolves'],
    seats: [{ battlefield: ['Whisperwood Elemental', 'Solemn Simulacrum', 'Lab Bear'], hand: ['Lab Wrath'], library: ['Lab Ox', 'Lab Dragon'] }, { battlefield: ['Unable to Scream'] }, { battlefield: ['Lab Elf'] }],
    play: (s) => { worn(s, 'Unable to Scream', 'Solemn Simulacrum', 1, 0); s.activate('Whisperwood Elemental', 0, 0); s.all_(); s.casts('Lab Wrath', 0); s.all_(); },
    facts: [
      { ask: 'Where is Lab Ox?', be: 'You battlefield', rule: '603.10a', see: (s) => s.where('Lab Ox') },
      { ask: 'Where is Lab Dragon?', be: 'You battlefield', rule: '613.7', see: (s) => s.where('Lab Dragon') },
      { ask: 'Power/toughness of Lab Dragon', be: '2/2', rule: '701.40a', see: (s) => s.pt('Lab Dragon') },
      { ask: "Cards in You's hand", be: 0, rule: '603.10a', see: (s) => s.handSize(0) },
      { ask: 'How many creatures does Cara control?', be: 0, rule: '611.2c', see: (s) => s.t.players[2].zones.battlefield.length },
    ],
  },
  {
    id: 'S-CP-27', seam: 'last known × a dies trigger that copies a creature that was itself a copy',
    setup: "You: Sakashima's Student is the only card in hand, at 40. Opp: Vaultborn Tyrant, at 40. Cara: two Lab Kills in hand.",
    steps: ["You cast Sakashima's Student for its mana cost; it enters as a copy of Vaultborn Tyrant", "Cara casts Lab Kill on Sakashima's Student; everything resolves", 'Cara casts the other Lab Kill on the token You got; everything resolves'],
    seats: [{ hand: ["Sakashima's Student"] }, { battlefield: ['Vaultborn Tyrant'] }, { hand: n(2, 'Lab Kill') }],
    play: (s) => {
      s.choose(0, 'Vaultborn Tyrant'); s.casts("Sakashima's Student", 0); s.all_();
      s.casts('Lab Kill', 2, { at: s.one("Sakashima's Student") }); s.all_(); s.mark('the Student died');
      s.casts('Lab Kill', 2, { at: s.one('Vaultborn Tyrant', 0) }); s.all_();
    },
    facts: [
      { ask: "Is You's token a Ninja?", be: true, rule: '608.2h', at: 'the Student died', see: (s) => s.types('Vaultborn Tyrant', 0).includes('Ninja') },
      { ask: "Is You's token an artifact?", be: true, rule: '707.9b', at: 'the Student died', see: (s) => s.types('Vaultborn Tyrant', 0).includes('Artifact') },
      { ask: "You's life at the end", be: 46, rule: '603.6a', see: (s) => s.life(0) },
      { ask: "Cards in You's hand at the end", be: 2, rule: '603.6a', see: (s) => s.handSize(0) },
      { ask: 'How many Vaultborn Tyrants does You control at the end?', be: 0, rule: '603.4', see: (s) => s.count('Vaultborn Tyrant', 0) },
      { ask: "Opp's life at the end", be: 40, rule: '603.6a', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-CP-28', seam: 'copies × a token with a set size, copied, and its mana value',
    setup: "You: Lazotep Quarry; Vaultborn Tyrant in the graveyard; Second Harvest is the only card in hand; at 40. Opp: Fatal Push in hand; no permanent of Opp has left the battlefield this turn.",
    steps: ['You activate the last ability of Lazotep Quarry with X = 7 on Vaultborn Tyrant, sacrificing Lazotep Quarry itself; everything resolves', 'You cast Second Harvest; everything resolves', "Opp casts Fatal Push on one of You's Vaultborn Tyrants"],
    seats: [{ battlefield: ['Lazotep Quarry'], graveyard: ['Vaultborn Tyrant'], hand: ['Second Harvest'] }, { hand: ['Fatal Push'] }],
    play: (s) => {
      s.activate('Lazotep Quarry', 0, 0, { x: 7, at: 'Vaultborn Tyrant' }); s.all_(); s.mark('one token'); s.casts('Second Harvest', 0); s.all_();
      s.casts('Fatal Push', 1, { at: s.one('Vaultborn Tyrant', 0) }); s.all_();
    },
    facts: [
      { ask: "You's life after the Quarry's ability and what it triggers", be: 43, rule: '603.6a', at: 'one token', see: (s) => s.life(0) },
      { ask: 'Is the token a Dinosaur?', be: false, rule: '707.9b', at: 'one token', see: (s) => s.types('Vaultborn Tyrant', 0).includes('Dinosaur') },
      { ask: 'Power/toughness of each Vaultborn Tyrant You controls at the end', be: ['4/4', '4/4'], rule: '202.3', see: (s) => pts(s, 'Vaultborn Tyrant') },
      { ask: "You's life at the end", be: 49, rule: '603.6a', see: (s) => s.life(0) },
      { ask: "Cards in You's hand at the end", be: 3, rule: '603.6a', see: (s) => s.handSize(0) },
    ],
  },
  {
    id: 'S-CP-29', seam: 'copies × an ability that defines the size, and the legend rule',
    setup: "You: God-Pharaoh's Gift and three Lab Elves; Abomination of Llanowar is the only card in the graveyard; Second Harvest in hand. Opp: nothing that matters.",
    steps: ["You goes to combat and exiles Abomination of Llanowar with God-Pharaoh's Gift", 'In the beginning of combat step You casts Second Harvest; everything resolves; whichever permanents You must choose between, any choice'],
    seats: [{ battlefield: ["God-Pharaoh's Gift", ...n(3, 'Lab Elf')], graveyard: ['Abomination of Llanowar'], hand: ['Second Harvest'] }, { battlefield: ['Island'] }],
    play: (s) => { s.yes(0); s.choose(0, 'Abomination of Llanowar'); s.go('beginning_of_combat'); s.all_(); s.mark('the token is in'); s.casts('Second Harvest', 0); s.all_(); },
    facts: [
      { ask: "Power/toughness of the token made by God-Pharaoh's Gift", be: '4/4', rule: '707.9d', at: 'the token is in', see: (s) => s.pt('Abomination of Llanowar') },
      { ask: 'Does it have menace?', be: true, rule: '707.2', at: 'the token is in', see: (s) => s.has('Abomination of Llanowar', 'menace') },
      { ask: 'Is it an Elf?', be: false, rule: '707.9b', at: 'the token is in', see: (s) => /\bElf\b/.test(s.types('Abomination of Llanowar')) },
      { ask: 'Power/toughness of each Abomination of Llanowar on the battlefield at the end', be: ['4/4'], rule: '704.5j', see: (s) => pts(s, 'Abomination of Llanowar') },
    ],
  },
  {
    id: 'S-CP-30', seam: 'copies × an Aura that makes its creature a copy, leaving while damage is marked',
    setup: 'You: Lab Bear with one +1/+1 counter; Secret Invasion in hand. Opp: Vaultborn Tyrant; Lab Zap in hand. Cara: Wear // Tear in hand. Everybody at 40.',
    steps: ["You cast Secret Invasion on Lab Bear; its trigger targets Opp's Vaultborn Tyrant; everything resolves", "Opp casts Lab Zap on You's enchanted creature and pays when asked to", 'Cara casts Tear (the right half only) on Secret Invasion; everything resolves'],
    seats: [{ battlefield: ['Lab Bear'], hand: ['Secret Invasion'] }, { battlefield: ['Vaultborn Tyrant'], hand: ['Lab Zap'] }, { hand: ['Wear'] }],
    play: (s) => {
      lands(s, 1); s.counters('Lab Bear', '+1/+1', 1); s.casts('Secret Invasion', 0, { at: ['Lab Bear', 'Vaultborn Tyrant'] }); s.all_(); s.mark('it is a copy');
      s.yes(1); s.casts('Lab Zap', 1, { at: s.one('Lab Bear') }); s.all_(); s.mark('damaged'); s.casts('Wear', 2, { half: 1, at: 'Secret Invasion' }); s.all_();
    },
    facts: [
      { ask: "Power/toughness of You's enchanted creature once Secret Invasion's trigger resolved", be: '7/7', rule: '707.2', at: 'it is a copy', see: (s) => s.pt('Lab Bear') },
      { ask: "You's life at the end", be: 40, rule: '707.4', see: (s) => s.life(0) },
      { ask: 'Where is Lab Bear after Lab Zap?', be: 'You battlefield', rule: '704.5g', at: 'damaged', see: (s) => s.where('Lab Bear') },
      { ask: 'Where is Lab Bear at the end?', be: 'You graveyard', rule: '704.5g', see: (s) => s.where('Lab Bear') },
      { ask: 'Where is Vaultborn Tyrant at the end?', be: 'Opp battlefield', rule: '610.3c', see: (s) => s.where('Vaultborn Tyrant') },
      { ask: "Opp's life at the end", be: 43, rule: '603.6a', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-CP-31', seam: 'copies × populate, a pump on the token copied, another player copying it too',
    setup: 'You: Arboreal Alliance, Giant Growth and Sundering Growth in hand. Opp: nothing that matters. Cara: Lab Relic. Dani: Kambal, Profiteering Mayor. Everybody at 40.',
    steps: ['You cast Arboreal Alliance with X = 4; everything resolves', "You cast Giant Growth on You's Treefolk", "You cast Sundering Growth on Cara's Lab Relic; everything resolves"],
    seats: [{ hand: ['Arboreal Alliance', 'Giant Growth', 'Sundering Growth'] }, { battlefield: ['Island'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Kambal, Profiteering Mayor'] }],
    play: (s) => {
      s.casts('Arboreal Alliance', 0, { x: 4 }); s.all_(); s.casts('Giant Growth', 0, { at: s.one('Treefolk', 0) }); s.all_();
      s.casts('Sundering Growth', 0, { at: 'Lab Relic' }); s.all_();
    },
    facts: [
      { ask: 'Power/toughness of each Treefolk You controls, smallest first', be: ['4/4', '7/7'], rule: '701.36a', see: (s) => pts(s, 'Treefolk') },
      { ask: 'Power/toughness of each Treefolk Dani controls', be: ['4/4'], rule: '707.2', see: (s) => pts(s, 'Treefolk', 3) },
      { ask: "Is Dani's Treefolk tapped?", be: true, rule: '603.2', see: (s) => s.tapped('Treefolk', 3) },
      { ask: "Dani's life", be: 41, rule: '603.2', see: (s) => s.life(3) },
      { ask: "Cara's life", be: 39, rule: '603.2', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-CP-32', seam: 'copies × a replacement for created tokens, and a spell copy that becomes a token',
    setup: 'You: Ojer Taq, Deepest Foundation and Orthion, Hero of Lavabrink; Lab Ox and Double Major in hand. Opp: nothing that matters.',
    steps: ['You cast Lab Ox and, with it on the stack, Double Major on it; everything resolves', "You activate Orthion's first ability on the Lab Ox card; it resolves", "The game goes on to Opp's upkeep"],
    seats: [{ battlefield: ['Ojer Taq, Deepest Foundation', 'Orthion, Hero of Lavabrink'], hand: ['Lab Ox', 'Double Major'] }, { battlefield: ['Island'] }],
    play: (s) => {
      s.casts('Lab Ox', 0); s.casts('Double Major', 0, { at: 'Lab Ox' }); s.all_(); s.mark('both in');
      s.activate('Orthion, Hero of Lavabrink', 0, 0, { at: s.one('Lab Ox') }); s.all_(); s.mark('after Orthion'); nextUpkeep(s); s.all_();
    },
    facts: [
      { ask: 'How many Lab Oxen does You control once both spells and the copy have resolved?', be: 2, rule: '111.13', at: 'both in', see: (s) => s.count('Lab Ox', 0) },
      { ask: "How many after Orthion's ability?", be: 5, rule: '614.1a', at: 'after Orthion', see: (s) => s.count('Lab Ox', 0) },
      { ask: 'How many of those have haste?', be: 3, rule: '614.1a', at: 'after Orthion', see: (s) => having(s, 'Lab Ox', 'haste') },
      { ask: "How many Lab Oxen does You control in Opp's upkeep?", be: 2, rule: '603.7c', see: (s) => s.count('Lab Ox', 0) },
    ],
  },
  {
    id: 'S-CP-33', seam: 'face-down × a spell on the stack: its mana value, colour and text',
    setup: "You: Ugin's Mastery; Akroma, Angel of Fury in hand; the top card of You's library is Lab Ox. Opp: Disdainful Stroke in hand. Cara: Lab No in hand.",
    steps: ['You cast Akroma, Angel of Fury face down (morph)', 'Opp tries to cast Disdainful Stroke on that spell', 'Cara casts Lab No on that spell; everything resolves'],
    seats: [{ battlefield: ["Ugin's Mastery"], hand: ['Akroma, Angel of Fury'], library: ['Lab Ox'] }, { hand: ['Disdainful Stroke'] }, { hand: ['Lab No'] }],
    play: (s) => { s.casts('Akroma, Angel of Fury', 0, { faceDown: 'morph' }); s.replies(); s.mark('Akroma is cast'); keep(s, { got: s.tries(() => s.casts('Disdainful Stroke', 1)) }); s.casts('Lab No', 2, { at: 'Face-down spell' }); s.all_(); },
    facts: [
      { ask: 'How many objects are on the stack once Akroma has been cast and triggers are put on it?', be: 2, rule: '708.4', at: 'Akroma is cast', see: (s) => s.stack().length },
      { ask: 'Could Opp cast Disdainful Stroke on the face-down spell?', be: false, rule: '702.37c', see: (s) => (s as any).got },
      { ask: 'Where is Akroma at the end?', be: 'You graveyard', rule: '708.4', see: (s) => s.where('Akroma, Angel of Fury') },
      { ask: 'Where is Lab Ox at the end?', be: 'You battlefield', rule: '701.40a', see: (s) => s.where('Lab Ox') },
      { ask: 'Power/toughness of Lab Ox at the end', be: '2/2', rule: '701.40a', see: (s) => s.pt('Lab Ox') },
    ],
  },
  {
    id: 'S-CP-34', seam: 'copies × a copy that ends at end of turn, copied by a token that lasts',
    setup: 'You: Cursed Mirror and Rally the Galadhrim are the only cards in hand. Opp: Mulldrifter. Cara: nothing that matters.',
    steps: ['You cast Cursed Mirror; it enters as a copy of Mulldrifter; everything resolves', 'You cast Rally the Galadhrim (no conspire) on Cursed Mirror; everything resolves', "The game goes on to Opp's upkeep"],
    seats: [{ hand: ['Cursed Mirror', 'Rally the Galadhrim'] }, { battlefield: ['Mulldrifter'] }, { battlefield: ['Island'] }],
    play: (s) => { s.choose(0, 'Mulldrifter'); s.casts('Cursed Mirror', 0); s.all_(); s.casts('Rally the Galadhrim', 0, { at: s.one('Cursed Mirror') }); s.all_(); s.mark('after Rally'); nextUpkeep(s); s.all_(); },
    facts: [
      { ask: "Cards in You's hand after Rally the Galadhrim", be: 4, rule: '707.5', at: 'after Rally', see: (s) => s.handSize(0) },
      { ask: 'How many Mulldrifters does You control then?', be: 2, rule: '707.3', at: 'after Rally', see: (s) => s.count('Mulldrifter', 0) },
      { ask: "Is Cursed Mirror a creature in Opp's upkeep?", be: false, rule: '514.2', see: (s) => s.types('Cursed Mirror').includes('Creature') },
      { ask: 'How many Mulldrifters does You control then?', be: 1, rule: '707.2b', see: (s) => s.count('Mulldrifter', 0) },
      { ask: "Does You's Mulldrifter have haste then?", be: true, rule: '707.9a', see: (s) => s.has('Mulldrifter', 'haste', 0) },
    ],
  },
  {
    id: 'S-CP-35', seam: 'copies × an enchantment entering as a copy of an Aura, shroud and timestamps',
    setup: "You: Lab Dragon; Mirrormade in hand. Opp: Unable to Scream attached to You's Lab Dragon; Lab Ox with Opp's Whispersilk Cloak attached to it since before Mirrormade is cast. Cara: Lab Kill in hand.",
    steps: ["You cast Mirrormade; it enters as a copy of Unable to Scream, enchanting Opp's Lab Ox if that is allowed", "Cara tries to cast Lab Kill on Lab Ox; if cast, it resolves"],
    seats: [{ battlefield: ['Lab Dragon'], hand: ['Mirrormade'] }, { battlefield: ['Lab Ox', 'Whispersilk Cloak', 'Unable to Scream'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      worn(s, 'Unable to Scream', 'Lab Dragon', 1, 0); worn(s, 'Whispersilk Cloak', 'Lab Ox', 1);
      s.choose(0, 'Unable to Scream'); s.choose(0, 'Lab Ox'); s.casts('Mirrormade', 0); s.all_(); s.mark('Mirrormade is in');
      keep(s, { got: s.tries(() => s.casts('Lab Kill', 2, { at: 'Lab Ox' })) }); s.all_();
    },
    facts: [
      { ask: 'What is Mirrormade attached to?', be: 'Lab Ox', rule: '303.4f', at: 'Mirrormade is in', see: (s) => s.onto('Mirrormade') },
      { ask: 'Power/toughness of Lab Ox then', be: '0/2', rule: '613.4b', at: 'Mirrormade is in', see: (s) => s.pt('Lab Ox') },
      { ask: 'Does Lab Ox have shroud then?', be: false, rule: '613.7d', at: 'Mirrormade is in', see: (s) => s.has('Lab Ox', 'shroud') },
      { ask: 'Could Cara cast Lab Kill on Lab Ox?', be: true, rule: '613.7', see: (s) => (s as any).got },
      { ask: 'Where is Mirrormade at the end?', be: 'You graveyard', rule: '704.5m', see: (s) => s.where('Mirrormade') },
    ],
  },
  {
    id: 'S-CP-36', seam: 'face-down × creatures turned face down on the battlefield, one of them double-faced',
    setup: 'You: Nantuko Vigilante (face up) with two +1/+1 counters; Ixidron in hand. Opp: Mayor of Avabruck and Lab Shrine. Cara: Kokusho, the Evening Star. Dani: Lab Kill in hand. Everybody at 40.',
    steps: ['You cast Ixidron; it resolves', "Dani casts Lab Kill on Cara's Kokusho, the Evening Star card", "You turn Nantuko Vigilante face up for its morph cost; its trigger targets Opp's Lab Shrine; everything resolves"],
    seats: [{ battlefield: ['Nantuko Vigilante'], hand: ['Ixidron'] }, { battlefield: ['Mayor of Avabruck', 'Lab Shrine'] }, { battlefield: ['Kokusho, the Evening Star'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.counters('Nantuko Vigilante', '+1/+1', 2); s.casts('Ixidron', 0); s.all_(); s.mark('Ixidron is in');
      s.casts('Lab Kill', 3, { at: s.one('Kokusho, the Evening Star') }); s.all_(); s.choose(0, 'Lab Shrine'); s.prio(0); up(s, 'Nantuko Vigilante'); s.all_();
    },
    facts: [
      { ask: 'Power/toughness of Ixidron just after it entered', be: '2/2', rule: '712.13', at: 'Ixidron is in', see: (s) => s.pt('Ixidron') },
      { ask: 'Power/toughness of Mayor of Avabruck then', be: '1/1', rule: '712.13', at: 'Ixidron is in', see: (s) => s.pt('Mayor of Avabruck') },
      { ask: 'Power/toughness of Nantuko Vigilante then', be: '4/4', rule: '708.2a', at: 'Ixidron is in', see: (s) => s.pt('Nantuko Vigilante') },
      { ask: "Opp's life at the end", be: 40, rule: '603.10a', see: (s) => s.life(1) },
      { ask: 'Power/toughness of Nantuko Vigilante at the end', be: '5/4', rule: '708.8', see: (s) => s.pt('Nantuko Vigilante') },
      { ask: 'Where is Lab Shrine at the end?', be: 'Opp graveyard', rule: '708.8', see: (s) => s.where('Lab Shrine') },
    ],
  },
  {
    id: 'S-CP-37', seam: 'face-down × a dead creature back as a face-down land, landfall, then morph',
    setup: 'You: Yedora, Grave Gardener, Iridescent Vinelasher and Thelonite Hermit (face up). Opp: Lab Kill in hand. Cara: nothing that matters. Everybody at 40.',
    steps: ["Opp casts Lab Kill on Thelonite Hermit; You say yes to Yedora's trigger; every trigger of Iridescent Vinelasher targets Cara", 'You turn Thelonite Hermit face up for its morph cost; everything resolves'],
    seats: [{ battlefield: ['Yedora, Grave Gardener', 'Iridescent Vinelasher', 'Thelonite Hermit'] }, { hand: ['Lab Kill'] }, { battlefield: ['Island'] }],
    play: (s) => { s.yes(0); s.choose(0, 'Cara'); s.casts('Lab Kill', 1, { at: 'Thelonite Hermit' }); s.all_(); s.mark('it is back'); s.prio(0); up(s, 'Thelonite Hermit'); s.all_(); },
    facts: [
      { ask: "Is it a creature after Yedora's trigger resolved?", be: false, rule: '708.2', at: 'it is back', see: (s) => s.types('Thelonite Hermit').includes('Creature') },
      { ask: 'Is it a Forest then?', be: true, rule: '708.2', at: 'it is back', see: (s) => s.types('Thelonite Hermit').includes('Forest') },
      { ask: "Cara's life at the end", be: 39, rule: '603.6a', see: (s) => s.life(2) },
      { ask: 'Power/toughness of Thelonite Hermit at the end', be: '1/1', rule: '702.37e', see: (s) => s.pt('Thelonite Hermit') },
      { ask: 'Power/toughness of each Saproling at the end', be: n(4, '2/2'), rule: '708.8', see: (s) => pts(s, 'Saproling') },
    ],
  },
  {
    id: 'S-CP-38', seam: 'face-down × an Aura that stops it being turned face up, and leaves',
    setup: "You: Reality Shift and Unable to Scream in hand. Opp: Lab Bear; the top card of Opp's library is Lab Dragon. Cara: Wear // Tear in hand.",
    steps: ["You cast Reality Shift on Opp's Lab Bear", "You cast Unable to Scream on Opp's face-down creature", 'Opp tries to turn it face up for its mana cost', 'Cara casts Tear (the right half only) on Unable to Scream; it resolves', 'Opp tries again'],
    seats: [{ hand: ['Reality Shift', 'Unable to Scream'] }, { battlefield: ['Lab Bear'], library: ['Lab Dragon'] }, { hand: ['Wear'] }],
    play: (s) => {
      s.casts('Reality Shift', 0, { at: 'Lab Bear' }); s.all_(); s.casts('Unable to Scream', 0, { at: s.one('Lab Dragon') }); s.all_(); s.mark('enchanted');
      s.prio(1); keep(s, { got: s.tries(() => up(s, 'Lab Dragon', 1)) }); s.casts('Wear', 2, { half: 1, at: 'Unable to Scream' }); s.all_();
      s.prio(1); keep(s, { got2: s.tries(() => up(s, 'Lab Dragon', 1)) }); s.all_();
    },
    facts: [
      { ask: 'Power/toughness of the face-down creature with Unable to Scream on it', be: '0/2', rule: '613.4b', at: 'enchanted', see: (s) => s.pt('Lab Dragon') },
      { ask: 'Could Opp turn it face up the first time?', be: false, rule: '101.2', see: (s) => (s as any).got },
      { ask: 'Could Opp turn it face up the second time?', be: true, rule: '701.40b', see: (s) => (s as any).got2 },
      { ask: 'Power/toughness of Lab Dragon at the end', be: '5/5', rule: '708.8', see: (s) => s.pt('Lab Dragon') },
      { ask: 'Is Lab Dragon an artifact at the end?', be: false, rule: '708.8', see: (s) => s.types('Lab Dragon').includes('Artifact') },
    ],
  },
]);
