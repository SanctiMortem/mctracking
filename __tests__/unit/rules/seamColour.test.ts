/** The colour of mana is chosen as it is made (106.1b, 605.4a, 608.2d), and a question names what the table doesn't show yet. */
import { rec } from './liveRound3Kit';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Tower: ['Land', '{T}: Add one mana of any color.'],
  Growth: ['Enchantment — Aura', 'Enchant land', undefined, 1, '{G}'],
  Hero: ['Legendary Creature — Human', '', ['2', '2'], 2, '{1}{G}'],
  'Hero Call': ['Sorcery', 'Create a token that\'s a copy of target creature you control.', undefined, 1, '{G}'],
};
const RECORDS = { Growth: rec('Growth', [{ kind: 'keyword', name: 'enchant', param: 'land', rule: '702.5' }, { kind: 'triggered', event: { on: 'tapped_for_mana', what: { quantifier: 'enchanted', types: ['land'] } }, effects: [{ kind: 'add_mana', produces: [], amount: 1, choice: 'any_color', who: 'its_controller' }] }]) };
const pool = (g: LiveTable) => g.snap.pool?.['0'] ?? {};

describe('the colour of any-colour mana', () => {
  it('tapped with no colour named: asked, never left without one', () => {
    const g = new LiveTable(CARDS, [['Tower']]).put(0, 'Tower').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Tower')[0], index: 0 });
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['{W}', '{U}', '{B}', '{R}', '{G}'] });
    g.act({ kind: 'answer', seat: 0, answer: 3 });
    expect(pool(g)).toEqual({ R: 1 });
  });
  it('a colour named with the source is not asked again', () => {
    const g = new LiveTable(CARDS, [['Tower']]).put(0, 'Tower').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Tower')[0], index: 0, color: 'B' });
    expect(g.question).toBeFalsy();
    expect(pool(g)).toEqual({ B: 1 });
  });
  it('naming the green a Forest makes anyway says nothing of what its Aura adds', () => {
    const g = new LiveTable(CARDS, [['Growth', 'Forest']], RECORDS).put(0, 'Forest').act({ kind: 'start' });
    const f = g.field('Forest')[0];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Growth'), pay: { self: true } });
    if (g.question) g.act({ kind: 'answer', seat: 0, answer: [f] });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.field('Growth')).toHaveLength(1);
    g.act({ kind: 'activate', seat: 0, iid: f, index: 0, color: 'G' });
    expect(g.question).toMatchObject({ kind: 'choose_option' });
    g.act({ kind: 'answer', seat: 0, answer: 3 });
    expect(pool(g)).toEqual({ G: 1, R: 1 });
  });
});

it('704.5j: the legend rule names the one made a moment ago, which the table shows only afterwards', () => {
  const g = new LiveTable(CARDS, [['Hero Call', 'Hero']]).put(0, 'Hero').act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Hero Call'), targets: { t0: [{ iid: g.field('Hero')[0] }] }, pay: { self: true } }).act({ kind: 'pass', seat: 0 });
  const q = g.question as { among: string[]; calls?: Record<string, string> };
  expect(q.among).toHaveLength(2);
  const fresh = q.among.filter((x) => !g.t.cards[x]);
  expect(fresh.map((x) => q.calls?.[x])).toEqual(['Hero']);
});
