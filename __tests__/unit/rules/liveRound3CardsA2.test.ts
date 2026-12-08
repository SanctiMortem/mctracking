/**
 * Round 3, cards A (second file): more of the pod's deck cards the card lab left "by hand".
 * Made-up cards with the same wording or the same record shape (never a printed card's text).
 */

import { LiveTable, type CardSpec } from './liveTable';
import { BASE, cast, chars, names, notes, rec, settle, setup, spell, toQuestion } from './liveRound3Kit';

void spell; void names; void notes; void chars; void setup; void cast; void toQuestion; void rec;

describe('"Earthbend N. When you do, … fights …" read from the text', () => {
  const CARDS = { ...BASE, Tremor: ['Sorcery', 'Earthbend 2. When you do, up to one target creature you control fights target creature an opponent controls.'] as CardSpec };

  it('the land becomes a 0/0 haste creature with two counters; then the fight has its own targets', () => {
    const g = new LiveTable(CARDS, [['Tremor', 'Forest', 'Ogre'], ['Bear']]);
    g.put(0, 'Forest', 'Ogre').put(1, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Tremor');
    const forest = g.field('Forest')[0], ogre = g.field('Ogre')[0], bear = g.field('Bear', 1)[0];
    settle(g, (q) => (q.kind === 'choose_objects' ? (q.among.includes(ogre) ? [ogre] : q.among.includes(bear) ? [bear] : [q.among[0]]) : true));
    expect(notes(g)).not.toMatch(/by hand/);
    expect(chars(g, forest)).toMatchObject({ power: 2, toughness: 2 });
    expect(chars(g, forest).typeLine).toMatch(/Creature/);
    expect(chars(g, forest).keywords).toContain('haste');
    // The Ogre (4/4) fought the Bear (2/2).
    expect(names(g, 'graveyard', 1)).toEqual(['Bear']);
    expect(g.snap.overlay.damage[ogre]).toBe(2);
  });
});
