/**
 * Timing at the table with the engine on (CR 117, 305, 307, 502.4, 702.8): sorcery speed needs
 * your main phase, an empty stack and your priority; instants and flash any time you have
 * priority; one land a turn. Moves by hand are never refused.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Divination: ['Sorcery', 'Draw two cards.'],
  Opt: ['Instant', 'You gain 2 life.'],
  Heal: ['Instant', 'You gain 5 life.'],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2']],
  'Ambush Viper': ['Creature — Snake', 'Flash\nDeathtouch', ['2', '1']],
  'Vedalken Orrery': ['Artifact', 'You may cast spells as though they had flash.'],
  'Explore Ground': ['Sorcery', 'You may play an additional land this turn.\nDraw a card.'],
  'Azusa Lite': ['Legendary Creature — Human Monk', 'You may play two additional lands on each of your turns.', ['0', '3']],
};

describe('timing with the rules engine on', () => {
  it('a sorcery is refused outside your main phase and while the stack is not empty; an instant is not', () => {
    const g = new LiveTable(CARDS, [['Divination', 'Opt', 'Grizzly Bears', 'Forest', 'Heal']]).act({ kind: 'start' });
    expect(g.t.step).toBe('main1');
    // Stack not empty: Opt on the stack, Divination waits.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Opt') });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Divination') })).toMatch(/stack is empty \(307\.1\)/);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Grizzly Bears') })).toMatch(/stack is empty/);
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'pass', seat: 0 }); // main1 → beginning of combat
    expect(g.t.step).toBe('beginning_of_combat');
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Divination') })).toMatch(/main phase \(307\.1\)/);
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Forest') })).toMatch(/main phase \(305\.1\)/);
  });

  it('the untap step gives nobody priority: the turn goes straight to upkeep', () => {
    const g = new LiveTable(CARDS, [['Opt']]).act({ kind: 'start' }).act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(g.t.turn).toBe(2);
    // Walk the next turn from cleanup: the table never rests in untap.
    const steps: (string | undefined)[] = [];
    const h = new LiveTable(CARDS, [['Opt']]).act({ kind: 'start' });
    for (let i = 0; i < 12 && h.t.turn === 1; i++) { h.act({ kind: 'pass', seat: 0 }); steps.push(h.t.step); }
    expect(steps).not.toContain('untap');
    expect(steps).not.toContain('cleanup');
    // Your own upkeep and draw don't stop you without a trigger (AUTO_PASS_DESIGN §2.1): main 1.
    expect(h.t.turn).toBe(2);
    expect(h.t.step).toBe('main1');
  });

  it('flash, and flash given by Vedalken Orrery (702.8a)', () => {
    const g = new LiveTable(CARDS, [['Ambush Viper', 'Grizzly Bears', 'Vedalken Orrery']]).act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.step).toBe('beginning_of_combat');
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Ambush Viper') })).toBeNull();
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Grizzly Bears') })).toMatch(/main phase/);
    const h = new LiveTable(CARDS, [['Grizzly Bears', 'Vedalken Orrery']]).put(0, 'Vedalken Orrery').act({ kind: 'start' }).act({ kind: 'pass', seat: 0 });
    expect(h.refusal({ kind: 'cast', seat: 0, iid: h.hand('Grizzly Bears') })).toBeNull();
  });

  it('one land a turn (305.2), more with "play additional lands"', () => {
    const g = new LiveTable(CARDS, [['Forest', 'Forest', 'Forest']]).act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Forest') })).toMatch(/already played your land/);
    // By hand it still goes onto the battlefield.
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Forest')], to: 'battlefield', played: true }] });
    expect(g.field('Forest')).toHaveLength(2);
    const h = new LiveTable(CARDS, [['Azusa Lite', 'Forest', 'Forest', 'Forest', 'Forest']]).put(0, 'Azusa Lite').act({ kind: 'start' });
    for (let i = 0; i < 3; i++) h.act({ kind: 'play_land', seat: 0, iid: h.hand('Forest') });
    expect(h.refusal({ kind: 'play_land', seat: 0, iid: h.hand('Forest') })).toMatch(/already played/);
  });
});
