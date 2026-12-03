import { readCard } from '@/rules/behaviour/read';
import { canSetOff, compileMatch, eventsCausedBy, type MatchCard } from '@/rules/match/compile';
import { keywordMatcher } from '@/rules/oracle/analyze';

const ctx = { keywords: keywordMatcher(['Flying', 'Trample']), keywordRules: new Map([['flying', '702.9']]) };
function mc(seat: number, name: string, typeLine: string, text: string, rulings: string[] = []): MatchCard {
  return { seat, typeLine, rulings, behaviour: readCard({ oracle_id: name, name, oracle_text: text, type_line: typeLine }, ctx) };
}

const zulaport = mc(0, 'Zulaport Cutthroat', 'Creature — Human Rogue', 'Whenever a creature you control dies, each opponent loses 1 life and you gain 1 life.', ['A ruling.']);
const altar = mc(0, "Ashnod's Altar", 'Artifact', 'Sacrifice a creature: Add {C}{C}.');
const wrath = mc(1, 'Wrath of God', 'Sorcery', "Destroy all creatures. They can't be regenerated.");
const treasureMaker = mc(1, 'Big Score', 'Instant', 'Draw two cards and create two Treasure tokens.');
const ring = mc(1, 'Sol Ring', 'Artifact', '{T}: Add {C}{C}.');
const anthem = mc(0, 'Glorious Anthem', 'Enchantment', 'Creatures you control get +1/+1.');
const bird = mc(0, 'Birds', 'Creature — Bird', 'Flying\n{T}: Add {G}.');
const enemyBird = mc(1, 'Enemy Birds', 'Creature — Bird', 'Flying');
const lands = [1, 2, 3].map(() => mc(0, 'Forest', 'Basic Land — Forest', '({T}: Add {G}.)'));
const weird = mc(1, 'Weird Card', 'Enchantment', 'Players can\'t search libraries.');

describe('compileMatch', () => {
  const index = compileMatch([zulaport, altar, wrath, treasureMaker, ring, anthem, bird, enemyBird, weird, ...lands]);

  it('derives interactions from per-card behaviour, across seats', () => {
    const why = index.interactions.filter((i) => i.via !== 'static').map((i) => `${i.source.name} → ${i.listener.name}`);
    expect(why).toEqual(expect.arrayContaining(["Ashnod's Altar → Zulaport Cutthroat", 'Wrath of God → Zulaport Cutthroat']));
    // Treasure tokens are artifacts, mana rocks kill nothing.
    expect(why.join()).not.toMatch(/Big Score|Sol Ring/);
  });

  it('finds which creatures an anthem changes, only on its controller\'s side', () => {
    const changed = index.interactions.filter((i) => i.via === 'static').map((i) => i.listener.name);
    expect(changed).toEqual(expect.arrayContaining(['Zulaport Cutthroat', 'Birds']));
    expect(changed).not.toContain('Enemy Birds');
    expect(changed).not.toContain("Ashnod's Altar");
    expect(index.statics['7c']).toHaveLength(1);
  });

  it('indexes listeners and producers by event', () => {
    expect(index.listeners.dies?.map((r) => r.name)).toEqual(['Zulaport Cutthroat']);
    expect(index.producers.dies?.map((r) => r.name)).toEqual(expect.arrayContaining(["Ashnod's Altar", 'Wrath of God']));
    expect(index.producers.draws?.map((r) => r.name)).toEqual(['Big Score']);
  });

  it('keywords, rulings, the confirm queue and coverage', () => {
    expect(index.keywords.flying).toEqual({ rule: '702.9', cards: ['Birds', 'Enemy Birds'] });
    expect(index.rulings['Zulaport Cutthroat']).toEqual(['A ruling.']);
    expect(index.toConfirm).toEqual([expect.objectContaining({ name: 'Weird Card', seat: 1, text: "Players can't search libraries." })]);
    // 3 Forests count once: 10 distinct per seat, 9 understood.
    expect(index.cards).toBe(12);
    expect(index.uniqueCards).toBe(10);
    expect(index.complete).toBe(0.9);
  });
});

describe('canSetOff', () => {
  it('self-triggers only fire for the card itself', () => {
    const enters = { on: 'enters' as const, what: { quantifier: 'this' as const } };
    expect(canSetOff(enters, 'Creature — Elf', { kind: 'enters', types: ['creature'] })).toBe(false);
    const dies = { on: 'dies' as const, what: { quantifier: 'this' as const } };
    expect(canSetOff(dies, 'Legendary Creature — Dragon', { kind: 'dies', types: ['creature'] })).toBe(true);
    expect(canSetOff(dies, 'Artifact', { kind: 'dies', types: ['creature'] })).toBe(false);
  });

  it('damage to players kills nothing; a sacrifice of "this" uses the card\'s own types', () => {
    expect(eventsCausedBy({ kind: 'damage', to: 'each_opponent', amount: 2 })).toEqual([]);
    expect(eventsCausedBy({ kind: 'sacrifice', who: 'you', what: { quantifier: 'this' } }, ['land'])).toEqual([
      { kind: 'leaves', types: ['land'] },
      { kind: 'sacrifices', types: ['land'] },
    ]);
  });
});
