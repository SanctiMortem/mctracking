/**
 * The structure of the game where its parts meet: state-based actions (704), the order of turns and phases (500, 614.10),
 * what replaces a move or a destruction (616.1), a player leaving (800.4a). Real cards by name, made-up ones as `Lab …`.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { attachmentsByHost, rootHost } from '../../../components/table/attachments';
import { Seam, type SeamScene } from '../../../rules/scripts/seams/kit';
import { STOCK } from '../../../rules/scripts/judge-sim/scene';
import type { CardBehaviour } from '../../../rules/behaviour/types';
import type { CardDef } from '../../../game/types';

jest.setTimeout(180000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });
const table = (seats: SeamScene['seats'], made: CardDef[] = [], behaviours?: Record<string, CardBehaviour>) => new Seam({ id: 't', seam: 't', setup: '', steps: [], seats, made, ...(behaviours ? { behaviours } : {}), play: () => {}, facts: [] });
/** A record for a made-up card whose words aren't read. */
const rec = (name: string, ...abilities: unknown[]): Record<string, CardBehaviour> => ({ [name]: { name, faces: [{ abilities }] } as unknown as CardBehaviour });
const card = (name: string, typeLine: string, oracleText: string, x: Partial<CardDef> = {}): CardDef => ({ ...STOCK['Lab Rite'], id: name, name, typeLine, oracleText, ...x });

describe('what is attached to an attachment (301.5, 303.4b)', () => {
  it('an Aura on an Equipment that is on a creature stays on the Equipment', () => {
    const s = table([{ battlefield: ['Swiftfoot Boots', 'Lab Bear'], hand: ['Bigger on the Inside'] }, {}, {}]).attached('Swiftfoot Boots', 'Lab Bear');
    s.casts('Bigger on the Inside', 0, { at: 'Swiftfoot Boots' }); s.all_();
    expect(s.onto('Bigger on the Inside')).toBe('Swiftfoot Boots');
    expect(s.onto('Swiftfoot Boots')).toBe('Lab Bear');
    // Drawn behind the creature, both of them.
    expect(rootHost(s.t, s.one('Bigger on the Inside'))).toBe(s.one('Lab Bear'));
    expect(attachmentsByHost(s.t, [s.one('Lab Bear')]).get(s.one('Lab Bear'))?.length).toBe(2);
  });
  it('an Aura that makes that Equipment a land leaves the creature alone; the land comes off it (704.5p)', () => {
    const s = table([{ battlefield: ['Swiftfoot Boots', 'Lab Bear'], hand: ['Song of the Dryads'] }, {}, {}]).attached('Swiftfoot Boots', 'Lab Bear');
    s.casts('Song of the Dryads', 0, { at: 'Swiftfoot Boots' }); s.all_();
    expect([s.types('Swiftfoot Boots'), s.onto('Swiftfoot Boots'), s.pt('Lab Bear'), s.onto('Song of the Dryads')]).toEqual(['Land — Forest', 'nothing', '2/2', 'Swiftfoot Boots']);
  });
  it('what is on an Equipment stays on it as it moves', () => {
    const s = table([{ battlefield: ['Swiftfoot Boots', 'Lab Bear'], hand: ['Bigger on the Inside'] }, {}, {}]);
    s.casts('Bigger on the Inside', 0, { at: 'Swiftfoot Boots' }); s.all_();
    s.activate('Swiftfoot Boots', 0, 0, { at: 'Lab Bear' }); s.all_();
    expect([s.onto('Swiftfoot Boots'), s.onto('Bigger on the Inside')]).toEqual(['Lab Bear', 'Swiftfoot Boots']);
  });
  it('what is on a creature that becomes an Equipment does not go over to its new host', () => {
    const s = table([{ battlefield: ['Rabbit Battery', 'Lab Bear', 'Shiny Impetus', 'Swiftfoot Boots'] }, {}, {}]).attached('Shiny Impetus', 'Rabbit Battery').attached('Swiftfoot Boots', 'Rabbit Battery');
    s.activate('Rabbit Battery', 0, 0, { at: 'Lab Bear' }); s.all_();
    expect([s.onto('Rabbit Battery'), s.onto('Swiftfoot Boots'), s.where('Shiny Impetus'), s.pt('Lab Bear')]).toEqual(['Lab Bear', 'nothing', 'You graveyard', '3/3']);
  });
});

describe('what a permanent is now decides the checks (704.5)', () => {
  const PURGE = card('Lab Purge', 'Instant', 'Destroy target enchantment.');
  it('an Aura on a player that stops being an Aura comes off them; an Aura again, it goes to the graveyard (704.5p, 704.5m)', () => {
    const s = table([{ hand: ['Curse of Opulence', 'Song of the Dryads', 'Lab Purge'] }, {}, {}], [PURGE]);
    s.casts('Curse of Opulence', 0, { at: 'Opp' }); s.all_();
    s.casts('Song of the Dryads', 0, { at: 'Curse of Opulence' }); s.all_();
    const c = s.one('Curse of Opulence');
    expect([s.types('Curse of Opulence'), s.t.cards[c].chosen?.player]).toEqual(['Land — Forest', undefined]);
    const asked = s.asks.length;
    s.casts('Lab Purge', 0, { at: 'Song of the Dryads' }); s.all_();
    expect(s.where('Curse of Opulence')).toBe('You graveyard');
    expect(s.asks.slice(asked).some((a) => /which player/.test(a.text))).toBe(false);
  });
  it('an Aura on a permanent that stops being an Aura stays, on nothing (704.5p)', () => {
    const s = table([{ battlefield: ['Lab Bear', 'Unable to Scream'], hand: ['Song of the Dryads'] }, {}, {}]).attached('Unable to Scream', 'Lab Bear');
    s.casts('Song of the Dryads', 0, { at: 'Unable to Scream' }); s.all_();
    expect([s.types('Unable to Scream'), s.onto('Unable to Scream'), s.pt('Lab Bear')]).toEqual(['Land — Forest', 'nothing', '2/2']);
  });
  for (const [what, play] of [
    ['everything (a spell)', (s: Seam) => { s.casts("Teferi's Protection", 1); }],
    ['everything (a permanent)', (s: Seam) => { s.turnOf(1); s.casts('The One Ring', 1); }],
    ['enchantments', (s: Seam) => { s.turnOf(1); s.choose(1, 'enchantment'); s.casts("Serra's Emissary", 1); }],
    ['nothing', () => {}],
  ] as const) it(`an Aura on a player with protection from ${what} (702.16c)`, () => {
    const s = table([{ hand: ['Curse of Opulence'] }, { hand: ["Teferi's Protection", 'The One Ring', "Serra's Emissary"] }, {}]);
    s.casts('Curse of Opulence', 0, { at: 'Opp' }); s.all_(); play(s); s.all_();
    expect(s.where('Curse of Opulence')).toBe(what === 'nothing' ? 'You battlefield' : 'You graveyard');
  });
  it('a bestowed Aura whose creature stops being one is a creature again (702.103f)', () => {
    const s = table([{ battlefield: ['Mutavault'], hand: ['Springheart Nantuko'] }, {}, {}]);
    s.activate('Mutavault'); s.all_(); s.casts('Springheart Nantuko', 0, { alt: 'bestow', at: 'Mutavault' } as never); s.all_();
    expect(s.onto('Springheart Nantuko')).toBe('Mutavault');
    s.turnOf(1, 'upkeep');
    expect([s.onto('Springheart Nantuko'), s.types('Springheart Nantuko')]).toEqual(['nothing', 'Enchantment Creature — Insect Monk']);
  });
  it('a planeswalker card that is a land has no loyalty to lose (704.5i)', () => {
    const s = table([{ battlefield: ['Dack Fayden'], hand: ['Song of the Dryads'] }, {}, {}]).counters('Dack Fayden', 'loyalty', 3);
    s.casts('Song of the Dryads', 0, { at: 'Dack Fayden' }); s.all_();
    s.counters('Dack Fayden', 'loyalty', -3); s.go('main2');
    expect(s.where('Dack Fayden')).toBe('You battlefield');
  });
});

describe('Sagas by the chapter abilities they have now (715)', () => {
  it('one that lost its abilities stays with its last counter on it (704.5s)', () => {
    const s = table([{ battlefield: ['Summon: Bahamut', 'Unable to Scream'], hand: ["Tezzeret's Gambit"] }, {}, {}]).counters('Summon: Bahamut', 'lore', 3).attached('Unable to Scream', 'Summon: Bahamut');
    s.casts("Tezzeret's Gambit"); s.choose(0, 'Summon: Bahamut'); s.all_();
    expect([s.where('Summon: Bahamut'), s.counter('Summon: Bahamut', 'lore')]).toEqual(['You battlefield', 4]);
  });
  it('one that is a land stays, and gets no counter in the main phase (715.3c)', () => {
    const s = table([{ battlefield: ["The Brothers' War"], hand: ['Song of the Dryads', "Tezzeret's Gambit"] }, {}, {}]).counters("The Brothers' War", 'lore', 2);
    s.casts('Song of the Dryads', 0, { at: "The Brothers' War" }); s.all_();
    s.casts("Tezzeret's Gambit"); s.choose(0, "The Brothers' War"); s.all_();
    expect([s.where("The Brothers' War"), s.counter("The Brothers' War", 'lore')]).toEqual(['You battlefield', 3]);
    s.turnOf(0);
    expect(s.counter("The Brothers' War", 'lore')).toBe(3);
  });
  it('a finished one still goes', () => {
    const s = table([{ battlefield: ["The Brothers' War"], hand: ["Tezzeret's Gambit"] }, {}, {}]).counters("The Brothers' War", 'lore', 2);
    s.casts("Tezzeret's Gambit"); s.choose(0, "The Brothers' War"); s.all_();
    expect(s.where("The Brothers' War")).toBe('You graveyard');
  });
  it('its counter of the main phase is no effect: only what doubles any counters doubles it (703.4f)', () => {
    for (const [doubler, n] of [['Doubling Season', 1], ['Vorinclex, Monstrous Raider', 2]] as const) {
      const s = table([{ battlefield: ['Lab Saga', doubler] }, {}, {}], [card('Lab Saga', 'Enchantment — Saga', 'I, II, III, IV, V, VI — You gain 1 life.')]);
      s.turnOf(0);
      expect(s.counter('Lab Saga', 'lore')).toBe(n);
    }
  });
});

describe('a player leaving the game (704.6c, 800.4a, 603.6c)', () => {
  /** Opp's blocker dies in the combat that kills Opp: by life or by commander damage, the same things happen. */
  const lose = (how: 'life' | 'commander damage') => {
    const s = table([{ command: ['Krenko, Mob Boss'], battlefield: ['Blood Artist', 'Lab Ox'] }, { battlefield: ['Lab Bear'] }, {}]).bring('Krenko, Mob Boss');
    if (how === 'life') s.setup({ type: 'life', seat: 1, delta: -38 });
    else s.setup({ type: 'commander_damage', seat: 0, to: 1, commander: `0:${s.t.cards[s.one('Krenko, Mob Boss')].defId}`, delta: 19 });
    s.choose(0, 'Cara'); s.attacks(['Krenko, Mob Boss', 'Lab Ox'], 1); s.blocks([['Lab Bear', 'Lab Ox']]); s.damage(); s.all_();
    return s;
  };
  for (const how of ['life', 'commander damage'] as const) it(`loses to ${how} in the same check as their creature dies`, () => {
    const s = lose(how);
    expect(s.lost(1)).toBe(true);
    expect([s.life(0), s.life(2)]).toEqual([41, 39]);
    expect(s.lines.filter((l) => /Opp lost the game/.test(l)).length).toBe(1);
    if (how === 'commander damage') expect(s.lines.join('\n')).toMatch(/Opp lost the game \(.*commander/i);
  });
  it('what leaves with its owner triggers "leaves the battlefield" for those who stay, with its counters', () => {
    const s = table([{ battlefield: ['The Ozolith'], hand: ['Reanimate'] }, { graveyard: ['Lab Ox'] }, {}]);
    s.casts('Reanimate', 0, { at: 'Lab Ox' }); s.all_();
    s.setup({ type: 'counter', seat: 1, iid: s.one('Lab Ox', 1), kind: '+1/+1', delta: 2 });
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' }] }, 'concedes'); s.replies();
    expect(s.stack()).toEqual(['The Ozolith']);
    s.all_();
    expect(s.counter('The Ozolith', '+1/+1')).toBe(2);
  });
  it('nothing dies, a phased-out one triggers nothing, and the leaver gets no trigger', () => {
    const MOURN = card('Lab Mourner', 'Creature — Human', 'Whenever a creature leaves the battlefield, you gain 1 life.', { power: '1', toughness: '1' });
    const s = table([{ battlefield: ['Lab Mourner', 'Blood Artist'] }, { battlefield: ['Lab Ox', 'Lab Bear', 'Lab Mourner'] }, {}], [MOURN]);
    s.setup({ type: 'phase', seat: 1, iids: [s.one('Lab Bear')], out: true });
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' }] }, 'concedes'); s.replies(); s.all_();
    // (Their Ox and their Mourner: two.)
    expect([s.life(0), s.life(2)]).toEqual([42, 40]);
  });
});

describe('the order of turns and phases (500.7, 500.8, 614.10)', () => {
  /** The phases of this turn that began after now, up to its end step. */
  const phases = (s: Seam) => { const from = s.lines.length; s.hands(false); s.to('end'); return s.lines.slice(from).flatMap((l) => { const m = / -- turn \d+, \w+: (\w+)/.exec(l); return m ? (m[1] === 'beginning_of_combat' ? ['combat'] : /^(main2|end)$/.test(m[1]) ? [m[1]] : []) : []; }).reduce<string[]>((all, p) => (all.at(-1) === 'end' ? all : [...all, p]), []); };
  it('additional phases made after the same phase: the newest first', () => {
    const s = table([{ hand: ['Full Throttle', 'Relentless Assault'], battlefield: ['Lab Ox'] }, {}, {}]);
    s.go('main2'); s.casts('Full Throttle'); s.all_(); s.casts('Relentless Assault'); s.all_();
    expect(s.snap?.overlay.extraCombats).toBe(3);
    expect(phases(s)).toEqual(['combat', 'main2', 'combat', 'combat', 'end']);
  });
  it('made in the first main phase, they come before the turn\'s own combat, and its second main phase last', () => {
    const s = table([{ hand: ['Full Throttle', 'Relentless Assault'], battlefield: ['Lab Ox'] }, {}, {}]);
    s.casts('Full Throttle'); s.all_(); s.casts('Relentless Assault'); s.all_();
    expect(phases(s)).toEqual(['combat', 'main2', 'combat', 'combat', 'combat', 'main2', 'end']);
  });
  it('a skipped combat phase is one of them, and the others still come before the second main phase', () => {
    const s = table([{ battlefield: ['Blinding Angel'] }, { hand: ['Full Throttle'] }, {}]);
    s.attacks(['Blinding Angel'], 1); s.blocks([]); s.damage(); s.turnOf(1); s.casts('Full Throttle', 1); s.all_();
    expect(phases(s)).toEqual(['combat', 'combat', 'main2', 'end']);
  });
  it('the main phase that follows a skipped combat phase comes all the same', () => {
    const s = table([{ battlefield: ['Blinding Angel'] }, { hand: ['Relentless Assault'] }, {}]);
    s.attacks(['Blinding Angel'], 1); s.blocks([]); s.damage(); s.turnOf(1);
    s.go('main2'); // (Its own combat phase was skipped.)
    s.casts('Relentless Assault', 1); s.all_();
    s.snap!.overlay = { ...s.snap!.overlay, skips: [{ seat: 1, what: 'combat' }] };
    expect(phases(s)).toEqual(['main2', 'end']);
  });
  it('"that turn\'s end step" is that of the extra turn the effect made, whatever turn was put before it (603.7)', () => {
    const s = table([{ hand: ['Final Fortune'], battlefield: ['Kang the Conqueror'] }, {}, {}]);
    s.casts('Final Fortune'); s.all_(); s.activate('Kang the Conqueror'); s.all_(); s.hands(false);
    s.to('next_turn'); expect([s.t.activeSeat, s.lost(0)]).toEqual([0, false]);
    s.to('next_turn'); expect([s.t.activeSeat, s.lost(0)]).toEqual([0, false]);
    s.to('next_turn'); expect(s.lost(0)).toBe(true);
  });
  it('an extra turn that is skipped goes to the next extra turn, and what waited for its end step never comes', () => {
    const s = table([{ hand: ['Final Fortune'], battlefield: ['Kang the Conqueror'] }, {}, {}]);
    s.activate('Kang the Conqueror'); s.all_(); s.casts('Final Fortune'); s.all_();
    s.snap!.overlay = { ...s.snap!.overlay, skips: [{ seat: 0, what: 'turn' }] };
    s.hands(false);
    s.to('next_turn'); expect(s.t.activeSeat).toBe(0);
    s.to('next_turn'); expect([s.t.activeSeat, s.lost(0)]).toEqual([1, false]);
    expect(s.snap?.overlay.delayed ?? []).toEqual([]);
  });
});

describe('what replaces a move or a destruction (614, 616.1)', () => {
  const ZAP = card('Lab Burn', 'Instant', 'Lab Burn deals 5 damage to target creature.');
  const SURE = card('Lab Sure Burn', 'Instant', "Damage can't be prevented this turn. Lab Sure Burn deals 5 damage to target creature.");
  const REGEN = card('Lab Regrowth', 'Instant', 'Regenerate target creature.');
  const WARD = card('Lab Ward', 'Enchantment — Aura', 'Enchant creature\nUmbra armor');
  const asked = (s: Seam, re: RegExp) => s.asks.filter((a) => re.test(a.text)).map((a) => a.text);

  describe('a shield counter (122.1c)', () => {
    it('is removed instead of the destruction by an effect, once', () => {
      const s = table([{ battlefield: ['Lab Ox'], hand: ['Lab Kill', 'Lab Kill'] }, {}, {}]).counters('Lab Ox', 'shield', 1);
      s.casts('Lab Kill', 0, { at: 'Lab Ox' }); s.all_();
      expect([s.where('Lab Ox'), s.counter('Lab Ox', 'shield')]).toEqual(['You battlefield', 0]);
      expect(s.lines.join('\n')).toMatch(/shield counter was removed instead of destroying it/);
      s.casts('Lab Kill', 0, { at: 'Lab Ox' }); s.all_();
      expect(s.where('Lab Ox')).toBe('You graveyard');
    });
    it('prevents the damage of a spell, all of it', () => {
      const s = table([{ battlefield: ['Lab Ox'], hand: ['Lab Burn', 'Lab Burn'] }, {}, {}], [ZAP]).counters('Lab Ox', 'shield', 1);
      s.casts('Lab Burn', 0, { at: 'Lab Ox' }); s.all_();
      expect([s.where('Lab Ox'), s.counter('Lab Ox', 'shield')]).toEqual(['You battlefield', 0]);
      s.casts('Lab Burn', 0, { at: 'Lab Ox' }); s.all_();
      expect(s.where('Lab Ox')).toBe('You graveyard');
    });
    it('costs one for the damage two attackers\' worth of blockers deal at the same time', () => {
      const s = table([{ battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear', 'Lab Wolf'] }, {}], [card('Lab Wolf', 'Creature — Wolf', '', { power: '3', toughness: '3' })]).counters('Lab Ox', 'shield', 2);
      s.attacks(['Lab Ox'], 1); s.blocks([['Lab Bear', 'Lab Ox'], ['Lab Wolf', 'Lab Ox']]); s.damage();
      expect([s.where('Lab Ox'), s.counter('Lab Ox', 'shield')]).toEqual(['You battlefield', 1]);
    });
    it('comes off though the damage can\'t be prevented (615.12)', () => {
      const s = table([{ battlefield: ['Lab Ox'], hand: ['Lab Sure Burn'] }, {}, {}], [SURE]).counters('Lab Ox', 'shield', 2);
      s.casts('Lab Sure Burn', 0, { at: 'Lab Ox' });
      const ox = s.one('Lab Ox'); s.all_();
      expect(s.where('Lab Ox')).toBe('You graveyard');
      expect(s.lines.join('\n')).toMatch(/shield counter was removed, but the damage/);
      expect(ox).toBeTruthy();
    });
    it('does nothing against lethal damage already there or toughness 0 (704.5f, 704.5g)', () => {
      const s = table([{ battlefield: ['Lab Ox'], hand: ['Lab Shrink'] }, {}, {}], [card('Lab Shrink', 'Instant', 'Target creature gets -9/-9 until end of turn.')]).counters('Lab Ox', 'shield', 1);
      s.casts('Lab Shrink', 0, { at: 'Lab Ox' }); s.all_();
      expect(s.where('Lab Ox')).toBe('You graveyard');
    });
  });

  it('several things replace a destruction: its controller says which, and only that one is used', () => {
    for (const [pick, left] of [['Regenerate', [1, true]], ['shield', [0, true]], ['Lab Ward', [1, false]]] as const) {
      const s = table([{ battlefield: ['Lab Ox', 'Lab Ward'], hand: ['Lab Regrowth', 'Lab Kill'] }, {}, {}], [REGEN, WARD]).attached('Lab Ward', 'Lab Ox').counters('Lab Ox', 'shield', 1);
      s.casts('Lab Regrowth', 0, { at: 'Lab Ox' }); s.all_();
      s.choose(0, pick); s.casts('Lab Kill', 0, { at: 'Lab Ox' }); s.all_();
      expect(asked(s, /would be destroyed/).length).toBe(1);
      expect([s.where('Lab Ox'), s.counter('Lab Ox', 'shield'), s.where('Lab Ward') === 'You battlefield']).toEqual(['You battlefield', ...left]);
    }
  });

  it('umbra armor saves its creature though the same effect destroys the Aura too (702.89a)', () => {
    const s = table([{ battlefield: ['Lab Ox', 'Lab Ward'], hand: ['Lab Sweep'] }, {}, {}], [WARD, card('Lab Sweep', 'Sorcery', 'Destroy all nonland permanents.')]).attached('Lab Ward', 'Lab Ox');
    s.casts('Lab Sweep'); s.all_();
    expect([s.where('Lab Ox'), s.where('Lab Ward')]).toEqual(['You battlefield', 'You graveyard']);
  });

  it('a finality counter and "if a card would be put into a graveyard, exile it": nothing to choose; with an effect that does more, its controller chooses', () => {
    const plain = table([{ battlefield: ['Lab Ox', 'Rest in Peace'], hand: ['Lab Kill'] }, {}, {}]).counters('Lab Ox', 'finality', 1);
    plain.casts('Lab Kill', 0, { at: 'Lab Ox' }); plain.all_();
    expect(plain.where('Lab Ox')).toBe('You exile');
    expect(asked(plain, /graveyard — several/)).toEqual([]);
    for (const [pick, counters] of [['Voidwalker', 1], ['inality', 0]] as const) {
      const s = table([{ battlefield: ['Lab Ox'], hand: ['Lab Kill'] }, { battlefield: ['Dauthi Voidwalker'] }, {}]).counters('Lab Ox', 'finality', 1);
      s.choose(0, pick); s.casts('Lab Kill', 0, { at: 'Lab Ox' }); s.all_();
      expect(asked(s, /graveyard — several/).length).toBe(1);
      expect([s.where('Lab Ox'), s.t.cards[s.t.players[0].zones.exile[0]].counters.void ?? 0]).toEqual(['You exile', counters]);
    }
  });

  it('a spell\'s own card is judged by the board its instructions leave (608.2n)', () => {
    const s = table([{ battlefield: ['Rest in Peace'], hand: ['Lab Sweep'] }, {}, {}], [card('Lab Sweep', 'Sorcery', 'Destroy all enchantments.')]);
    s.casts('Lab Sweep'); s.all_();
    expect(s.where('Rest in Peace')).toBe('You exile');
    expect(s.where('Lab Sweep')).toBe('You graveyard');
  });

  /** "… they mill twice that many cards instead." */
  const TIDE = card('Lab Tide', 'Enchantment', ''), TWICE = rec('Lab Tide', { kind: 'replacement', effect: { kind: 'instead', event: { on: 'mills', who: 'opponent' }, effects: [{ kind: 'mill', who: 'that_player', amount: { sum: [{ ref: 'that_much' }, { ref: 'that_much' }] } }] } });
  it('a larger mill: "from among" sees every card milled, in exile too (701.17c)', () => {
    for (const hate of [[], ['Leyline of the Void']]) {
      const s = table([{ battlefield: ['Six'], library: ['Lab Rite', 'Lab Rite', 'Lab Rite', 'Lab Rite', 'Demolition Field', 'Lab Rite', 'Lab Bear'] }, { battlefield: hate }, { battlefield: ['Lab Tide'] }], [TIDE], TWICE);
      s.choose(0, 'Demolition Field'); s.attacks(['Six'], 1); s.all_();
      expect([s.where('Demolition Field'), s.where('Lab Bear')]).toEqual(['You hand', 'You library']);
    }
  });
  it('the player milling orders what makes the mill larger (616.1)', () => {
    const s = table([{ battlefield: ['Psychic Corrosion', 'Lab Tide', 'The Water Crystal'], hand: ['Lab Rite'] }, {}, {}], [TIDE], TWICE);
    const had = [1, 2].map((x) => s.t.players[x].zones.library.length);
    s.choose(1, 'Lab Tide').choose(2, 'The Water Crystal'); s.casts('Lab Rite', 0); s.all_();
    expect([1, 2].map((x) => had[x - 1] - s.t.players[x].zones.library.length)).toEqual([8, 12]);
    expect([0, 1, 2].map((x) => s.askedOf(x, { offers: ['Lab Tide', 'The Water Crystal'] }).length)).toEqual([0, 1, 1]);
  });
});

describe('"can\'t cast" by mana value counts the X chosen (202.3e, 601.3a)', () => {
  it('with an even total refused, with an odd one cast', () => {
    for (const [x, ok] of [[1, false], [2, true]] as const) {
      const s = table([{ battlefield: ['Void Winnower'] }, { hand: ['Song of Totentanz'] }, {}]).turnOf(1);
      expect(s.tries(() => s.casts('Song of Totentanz', 1, { x }))).toBe(ok); s.all_();
      expect([s.count('Rat', 1), s.where('Song of Totentanz')]).toEqual(ok ? [2, 'Opp graveyard'] : [0, 'Opp hand']);
    }
  });
});

describe('checks that waited, and states looked at as a step begins (704.3, 603.8)', () => {
  it('a card drawn from an empty library by a mana ability while something resolves loses the game once it has resolved (704.5b)', () => {
    const s = table([{ battlefield: ['Lab Well'], hand: ['Lab Toll'] }, {}, {}], [card('Lab Well', 'Artifact', ''), card('Lab Toll', 'Sorcery', '')],
      { ...rec('Lab Well', { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }, { kind: 'draw', who: 'you', amount: 1 }], isManaAbility: true }),
        ...rec('Lab Toll', { kind: 'spell', effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'gain_life', who: 'you', amount: 3 }] }] }) });
    s.setup({ type: 'move', seat: 0, iids: [...s.t.players[0].zones.library], to: 'exile' });
    s.casts('Lab Toll'); for (let i = 0; i < 3 && !s.question; i++) s.act({ kind: 'pass', seat: s.snap!.stack.priority! }, 'pass');
    expect(s.question?.kind).toBe('may');
    s.act({ kind: 'activate', seat: 0, iid: s.one('Lab Well'), index: 0 } as never);
    expect([s.t.players[0].failedDraws, s.lost(0)]).toEqual([1, false]);
    s.yes(0); s.replies(); s.all_();
    expect(s.lost(0)).toBe(true);
  });
  it('a state that comes about in the cleanup step (an "until end of turn" effect ends) triggers in it', () => {
    const s = table([{ hand: ['Lab Watch', 'Lab Borrow'] }, { battlefield: ['Lab Ox'] }, {}], [card('Lab Watch', 'Enchantment', ''), card('Lab Borrow', 'Instant', 'Gain control of target creature until end of turn.')],
      rec('Lab Watch', { kind: 'triggered', event: { on: 'state', condition: { kind: 'controls', who: 'any_opponent', what: { quantifier: 'a', types: ['creature'] }, atLeast: 1 } }, effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'this' } }, { kind: 'gain_life', who: 'you', amount: 1 }] }));
    s.casts('Lab Borrow', 0, { at: 'Lab Ox' }); s.all_();
    s.setup({ type: 'move', seat: 0, iids: [s.t.players[0].zones.hand.find((x) => s.t.defs[s.t.cards[x].defId].name === 'Lab Watch')!], to: 'battlefield' });
    s.go('end'); expect(s.life(0)).toBe(40);
    s.go('next_turn');
    const at = (re: RegExp) => s.lines.findIndex((l) => re.test(l));
    expect([s.life(0), at(/Life \+1/) > 0 && at(/Life \+1/) < at(/Turn 9 begins/)]).toEqual([41, true]);
  });
});

describe('one place for each (read off the code)', () => {
  const code = (p: string) => readFileSync(join(__dirname, '../../..', p), 'utf8');
  it('the state-based actions read the type line a permanent has now, never the printed one (704.5)', () => {
    const body = code('rules/sba/commander.ts').split('const typeLine = options.typeLineOf')[1];
    expect(body.split('\n').slice(1).filter((l) => /\b(face|def|d)\??\.typeLine|ownTypeLine\(/.test(l))).toEqual([]);
  });
  it('what replaces a move to the graveyard is one of the candidates its controller chooses among (616.1)', () => {
    const src = code('rules/engine/replace.ts'), at = src.indexOf('  const exiles: {'), end = src.indexOf('if (!exiles.length) return to;');
    expect(at).toBeGreaterThan(0); expect(end).toBeGreaterThan(at);
    expect(src.slice(at, end)).not.toMatch(/return 'exile'/);
  });
  it('what replaces a destruction is in destruction.ts alone, asked for once (614.8)', () => {
    for (const f of ['run', 'live', 'replace', 'combat', 'shields']) expect(code(`rules/engine/${f}.ts`)).not.toMatch(/regen_used|umbra armor, 702/);
    expect(code('rules/engine/run.ts').split('replaceDestruction(').length).toBe(2);
  });
});
