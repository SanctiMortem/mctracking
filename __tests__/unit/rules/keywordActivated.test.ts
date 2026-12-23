/**
 * Keywords that are activated abilities (crew, station, transmute, reconfigure, eternalize, unearth,
 * commander ninjutsu) or triggers with their own resolution (myriad, champion, cumulative upkeep),
 * and ascend: played from the phone.
 */
import { LiveTable, type CardSpec } from './liveTable';
import { ability, attack, chars, names, passUntil, pt, resolveStack } from './keywordHelpers';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Bears': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Elf': ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  'Big Beast': ['Creature — Beast', '', ['5', '5'], 5, '{4}{G}'],
  'Sky Skiff': ['Artifact — Vehicle', 'Flying\nCrew 3', ['3', '3'], 2, '{2}'],
  'Star Dock': ['Artifact — Spacecraft', 'Station', undefined, 3, '{3}'],
  'Shifting Mist': ['Creature — Illusion', 'Transmute {1}{U}{U}', ['0', '5'], 3, '{2}{U}'],
  'Odd Relic': ['Artifact', '', undefined, 3, '{3}'],
  'Pack Leader': ['Creature — Elf Warrior', 'Champion an Elf', ['5', '5'], 4, '{3}{G}'],
  'Old Stairs': ['Enchantment', 'Cumulative upkeep {1}{B}'],
  'Blood Pact': ['Enchantment', 'Cumulative upkeep—Pay 2 life.'],
  'Battery Bunny': ['Artifact Creature — Equipment Rabbit', 'Haste\nEquipped creature gets +1/+1.\nReconfigure {R}', ['1', '1'], 1, '{R}'],
  'Zealot': ['Creature — Human Druid', 'Eternalize {2}{G}{G}', ['1', '4'], 4, '{3}{G}'],
  'Grave Hound': ['Creature — Hound', 'Unearth {1}{B}', ['3', '1'], 2, '{1}{B}'],
  'Copy Triad': ['Creature — Human Rogue', 'Myriad', ['2', '2'], 4, '{3}{R}'],
  'Shadow Ninja': ['Legendary Creature — Human Ninja', 'Commander ninjutsu {U}{B}', ['1', '3'], 2, '{U}{B}'],
  'City Dryad': ['Creature — Dryad', 'Ascend', ['2', '2'], 5, '{4}{G}'],
  'Blessed Banner': ['Enchantment', ''],
};

describe('keywords with activated abilities', () => {
  it('crew 3 (702.122a): tapping creatures with total power 3 makes the Vehicle an artifact creature until end of turn', () => {
    const g = new LiveTable(CARDS, [['Sky Skiff', 'Bears', 'Elf']]).put(0, 'Sky Skiff', 'Bears', 'Elf').act({ kind: 'start' });
    const skiff = g.field('Sky Skiff')[0];
    expect(chars(g, skiff)?.typeLine).not.toMatch(/Creature/);
    g.act({ kind: 'activate', seat: 0, iid: skiff, index: ability(g, 'Sky Skiff', 'crew') });
    expect(g.question).toMatchObject({ kind: 'choose_objects' });
    // One 2/2 isn't enough.
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [g.field('Bears')[0]] })).toMatch(/total power 2, crew needs 3/);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bears')[0], g.field('Elf')[0]] });
    expect(g.t.cards[g.field('Bears')[0]].tapped).toBe(true);
    expect(g.t.cards[g.field('Elf')[0]].tapped).toBe(true);
    resolveStack(g);
    expect(chars(g, skiff)?.typeLine).toMatch(/Artifact Creature/);
    expect(pt(g, skiff)).toBe('3/3');
    // It can attack this turn and stops being a creature at end of turn.
    attack(g, [skiff]);
    passUntil(g, 'main2');
    expect(g.snap.overlay.goldfish?.life).toBe(37);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(chars(g, skiff)?.typeLine).not.toMatch(/Creature/);
  });

  it('crew is refused without enough power', () => {
    const g = new LiveTable(CARDS, [['Sky Skiff', 'Elf']]).put(0, 'Sky Skiff', 'Elf').act({ kind: 'start' });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Sky Skiff')[0], index: ability(g, 'Sky Skiff', 'crew') })).toMatch(/total power 3 or more/);
  });

  it('station (702.184a): tap another creature, charge counters equal to its power, sorcery speed', () => {
    const g = new LiveTable(CARDS, [['Star Dock', 'Big Beast', 'Elf']]).put(0, 'Star Dock', 'Big Beast', 'Elf').act({ kind: 'start' });
    const dock = g.field('Star Dock')[0];
    g.act({ kind: 'activate', seat: 0, iid: dock, index: ability(g, 'Star Dock', 'station') });
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Big Beast')[0]] });
    expect(g.t.cards[g.field('Big Beast')[0]].tapped).toBe(true);
    resolveStack(g);
    expect(g.t.cards[dock].counters.charge).toBe(5);
    // Not at instant speed: with something on the stack it is refused.
    g.act({ kind: 'activate', seat: 0, iid: dock, index: ability(g, 'Star Dock', 'station') });
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Elf')[0]] });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: dock, index: ability(g, 'Star Dock', 'station') })).toMatch(/stack is empty/);
    resolveStack(g);
    expect(g.t.cards[dock].counters.charge).toBe(6);
  });

  it('transmute (702.53a): discard it and search for a card with the same mana value', () => {
    const g = new LiveTable(CARDS, [['Shifting Mist', 'Odd Relic', 'Bears']]).act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Odd Relic'), g.hand('Bears')], to: 'library', where: 'top' }] });
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Shifting Mist'), index: ability(g, 'Shifting Mist', 'transmute'), pay: { self: true } });
    expect(names(g, 'graveyard')).toEqual(['Shifting Mist']);
    resolveStack(g);
    const q = g.question!;
    if (q.kind !== 'search') throw new Error('no search');
    // The mana value 3 card fits; the 2-drop doesn't.
    const found = q.among.map((i) => g.t.defs[g.t.cards[i].defId].name);
    expect(found).toContain('Odd Relic');
    expect(found).not.toContain('Bears');
    g.act({ kind: 'answer', seat: 0, answer: [q.among[found.indexOf('Odd Relic')]] });
    expect(names(g, 'hand')).toContain('Odd Relic');
  });

  it('champion an Elf (702.72a): exile another Elf, which returns when the champion leaves; with none, it is sacrificed', () => {
    const g = new LiveTable(CARDS, [['Pack Leader', 'Elf', 'Bears']]).put(0, 'Elf', 'Bears').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Pack Leader'), pay: { self: true } });
    resolveStack(g);
    resolveStack(g);
    const q = g.question!;
    if (q.kind !== 'choose_objects') throw new Error('not asked');
    // The Bear isn't an Elf.
    expect(q.among).toEqual([g.field('Elf')[0]]);
    g.act({ kind: 'answer', seat: 0, answer: q.among });
    expect(names(g, 'exile')).toEqual(['Elf']);
    expect(g.field('Pack Leader')).toHaveLength(1);
    // The champion leaves: the Elf comes back.
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: g.field('Pack Leader'), to: 'graveyard' }] });
    resolveStack(g);
    expect(g.field('Elf')).toHaveLength(1);
    expect(names(g, 'exile')).toEqual([]);

    const h = new LiveTable(CARDS, [['Pack Leader', 'Bears']]).put(0, 'Bears').act({ kind: 'start' });
    h.act({ kind: 'cast', seat: 0, iid: h.hand('Pack Leader'), pay: { self: true } });
    resolveStack(h);
    resolveStack(h);
    expect(h.field('Pack Leader')).toHaveLength(0);
    expect(names(h, 'graveyard')).toEqual(['Pack Leader']);
  });

  it('cumulative upkeep (702.24a): an age counter each upkeep, pay for each or sacrifice', () => {
    const g = new LiveTable(CARDS, [['Old Stairs', 'Blood Pact']]).put(0, 'Old Stairs', 'Blood Pact').act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    // Both triggers at upkeep: order them, then each asks.
    if (g.question?.kind === 'order_items') g.act({ kind: 'answer', seat: 0, answer: g.question.items.map((x) => x.id) });
    const answers: Record<string, boolean> = { 'Old Stairs': false, 'Blood Pact': true };
    for (let i = 0; i < 12 && (g.snap.stack.items.length || g.snap.pending); i++) {
      const q = g.question;
      if (q?.kind === 'pay') g.act({ kind: 'answer', seat: 0, answer: answers[Object.keys(answers).find((n) => q.text.includes(n))!] });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    // The one not paid for is sacrificed; the other took 2 life and keeps its age counter.
    expect(g.field('Old Stairs')).toHaveLength(0);
    expect(names(g, 'graveyard')).toContain('Old Stairs');
    const pact = g.field('Blood Pact')[0];
    expect(g.t.cards[pact].counters.age).toBe(1);
    expect(g.t.players[0].life).toBe(38);
  });

  it('reconfigure (702.151): attached it is not a creature; unattached it is one again', () => {
    const g = new LiveTable(CARDS, [['Battery Bunny', 'Bears']]).put(0, 'Battery Bunny', 'Bears').act({ kind: 'start' });
    const bunny = g.field('Battery Bunny')[0], bears = g.field('Bears')[0];
    const abilities = g.behaviours['Battery Bunny']!.faces[0].abilities;
    const attach = abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'reconfigure' && a.effects[0].kind === 'attach');
    const unattach = abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'reconfigure' && a.effects[0].kind === 'keyword_action');
    // Not attached: unattaching is refused.
    expect(g.refusal({ kind: 'activate', seat: 0, iid: bunny, index: unattach, pay: { self: true } })).toMatch(/activate only if|can't be activated now/);
    g.act({ kind: 'activate', seat: 0, iid: bunny, index: attach, pay: { self: true } });
    if (g.question?.kind === 'choose_objects') g.act({ kind: 'answer', seat: 0, answer: [bears] });
    resolveStack(g);
    expect(g.t.cards[bunny].attachedTo).toBe(bears);
    expect(chars(g, bunny)?.typeLine).not.toMatch(/Creature/);
    expect(pt(g, bears)).toBe('3/3');
    g.act({ kind: 'activate', seat: 0, iid: bunny, index: unattach, pay: { self: true } });
    resolveStack(g);
    expect(g.t.cards[bunny].attachedTo).toBeNull();
    expect(chars(g, bunny)?.typeLine).toMatch(/Creature/);
    expect(pt(g, bears)).toBe('2/2');
  });

  it('eternalize (702.129a): exile it from the graveyard for a 4/4 Zombie token copy', () => {
    const g = new LiveTable(CARDS, [['Zealot']]).act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Zealot')], to: 'graveyard' }] });
    const card = g.find(0, 'Zealot', 'graveyard');
    g.act({ kind: 'activate', seat: 0, iid: card, index: ability(g, 'Zealot', 'eternalize'), pay: { self: true } });
    expect(names(g, 'exile')).toEqual(['Zealot']);
    resolveStack(g);
    const token = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
    expect(g.t.defs[g.t.cards[token].defId].name).toBe('Zealot');
    expect(pt(g, token)).toBe('4/4');
    expect(chars(g, token)?.typeLine).toMatch(/Zombie/);
  });

  it('unearth (702.84a): back from the graveyard with haste, exiled at the next end step', () => {
    const g = new LiveTable(CARDS, [['Grave Hound']]).act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Grave Hound')], to: 'graveyard' }] });
    g.act({ kind: 'activate', seat: 0, iid: g.find(0, 'Grave Hound', 'graveyard'), index: ability(g, 'Grave Hound', 'unearth'), pay: { self: true } });
    resolveStack(g);
    const hound = g.field('Grave Hound')[0];
    expect(chars(g, hound)?.keywords).toContain('haste');
    attack(g, [hound]);
    passUntil(g, 'main2');
    expect(g.snap.overlay.goldfish?.life).toBe(37);
    passUntil(g, 'end');
    resolveStack(g);
    expect(g.field('Grave Hound')).toHaveLength(0);
    expect(names(g, 'exile')).toEqual(['Grave Hound']);
  });

  it('myriad (702.116a): a tapped, attacking token copy for each other opponent, exiled at end of combat', () => {
    const g = new LiveTable(CARDS, [['Copy Triad'], ['Forest'], ['Forest'], ['Forest']]).put(0, 'Copy Triad').act({ kind: 'start' });
    attack(g, [g.field('Copy Triad')[0]], 1);
    expect(g.stackNames()).toEqual(['Copy Triad']);
    for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    // Asked for each other opponent (seats 2 and 3): yes to the first, no to the second.
    expect(g.question).toMatchObject({ kind: 'choose_option', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    const copies = g.field('Copy Triad').filter((i) => g.t.cards[i].isToken);
    expect(copies).toHaveLength(1);
    expect(g.t.cards[copies[0]].tapped).toBe(true);
    // Nobody can block: the original hit the player it attacked, the copy hit the one it was made for.
    expect(g.t.step).toBe('end_of_combat');
    expect(g.t.players[1].life).toBe(38);
    expect(g.t.players[2].life).toBe(38);
    expect(g.t.players[3].life).toBe(40);
    // "Exile the tokens at end of combat": the delayed trigger (a token that leaves is gone).
    expect(g.stackNames()).toEqual(['Copy Triad (delayed)']);
    resolveStack(g);
    expect(g.field('Copy Triad').filter((i) => g.t.cards[i].isToken)).toHaveLength(0);
  });

  it('commander ninjutsu (702.49d): from the command zone, swapping with an unblocked attacker', () => {
    const g = new LiveTable(CARDS, [['Shadow Ninja', 'Elf'], ['Forest']]).put(0, 'Elf').act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Shadow Ninja')], to: 'command' }] });
    const ninja = g.t.players[0].zones.command[0];
    const idx = g.behaviours['Shadow Ninja']!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'ninjutsu' && a.zone === 'command');
    attack(g, [g.field('Elf')[0]]);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: ninja, index: idx, pay: { self: true } })).toMatch(/after blockers/);
    for (let i = 0; i < 8 && g.t.step !== 'declare_blockers'; i++) { const q = g.question; if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] }); else g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
    g.act({ kind: 'activate', seat: 0, iid: ninja, index: idx, pay: { self: true } });
    // The ability uses the stack (702.49a): the Elf went back as a cost; the Ninja enters as it resolves.
    expect(names(g, 'hand')).toContain('Elf');
    expect(g.field('Shadow Ninja')).toHaveLength(0);
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.field('Shadow Ninja')).toHaveLength(1);
    expect(g.t.cards[g.field('Shadow Ninja')[0]].tapped).toBe(true);
    expect(names(g, 'hand')).toContain('Elf');
    for (let i = 0; i < 10 && g.t.step !== 'main2'; i++) { const q = g.question; if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_objects' ? [] : 0 }); else g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
    expect(g.t.players[1].life).toBe(39);
  });

  it('ascend (702.131b): the tenth permanent gives the city\'s blessing, kept after the count drops', () => {
    const g = new LiveTable(CARDS, [['City Dryad', 'Bears', 'Elf', 'Big Beast', 'Odd Relic', 'Old Stairs', 'Forest', 'Forest', 'Forest', 'Forest']]).act({ kind: 'start' });
    for (const n of ['City Dryad', 'Bears', 'Elf', 'Big Beast', 'Odd Relic', 'Forest', 'Forest', 'Forest', 'Forest']) {
      g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand(n)], to: 'battlefield' }] });
    }
    expect(g.snap.overlay.cityBlessing).toBeUndefined();
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Old Stairs')], to: 'battlefield' }] });
    expect(g.snap.overlay.cityBlessing).toEqual({ 0: true });
    expect(g.snap.notes.join(' ')).toMatch(/city's blessing/);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: g.field('Forest'), to: 'graveyard' }] });
    expect(g.snap.overlay.cityBlessing).toEqual({ 0: true });
  });
});
