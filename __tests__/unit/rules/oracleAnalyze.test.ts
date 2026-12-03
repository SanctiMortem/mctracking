import { abilityLines, cardShape, classifyLine, coverage, keywordMatcher, template } from '@/rules/oracle/analyze';

const kw = keywordMatcher(['Flying', 'First strike', 'Ward', 'Equip', 'Protection', 'Vigilance']);

describe('oracle text analysis', () => {
  it('splits abilities per line and drops reminder text', () => {
    expect(abilityLines('Flying (This creature can’t be blocked except by creatures with flying or reach.)\n\nWard {2}')).toEqual([
      'Flying',
      'Ward {2}',
    ]);
    expect(abilityLines(null)).toEqual([]);
  });

  it('classifies ability shapes', () => {
    expect(classifyLine('Flying, first strike', kw, false)).toBe('keyword');
    expect(classifyLine('Ward {2}', kw, false)).toBe('keyword');
    expect(classifyLine('Protection from red', kw, false)).toBe('keyword');
    expect(classifyLine('Equip {1}', kw, false)).toBe('keyword');
    expect(classifyLine('Whenever a creature you control dies, draw a card.', kw, false)).toBe('triggered');
    expect(classifyLine('Landfall — Whenever a land you control enters, you gain 1 life.', kw, false)).toBe('triggered');
    expect(classifyLine('{T}: Add {C}{C}.', kw, false)).toBe('activated');
    expect(classifyLine('If a card would be put into a graveyard from anywhere, exile it instead.', kw, false)).toBe('replacement');
    expect(classifyLine('This land enters tapped.', kw, false)).toBe('replacement');
    expect(classifyLine('Creatures you control get +1/+1.', kw, false)).toBe('static');
    expect(classifyLine('Exile target creature. Its controller gains life equal to its power.', kw, true)).toBe('spell');
    expect(classifyLine('Choose one —', kw, true)).toBe('spell');
  });

  it('turns lines into templates: card name, numbers and mana symbols replaced', () => {
    expect(template('Lightning Bolt deals 3 damage to any target.', 'Lightning Bolt')).toBe('~ deals N damage to any target.');
    expect(template('When Atraxa enters, draw 2 cards.', 'Atraxa, Grand Unifier')).toBe('When ~ enters, draw N cards.');
    expect(template('{2}{G}, {T}: Add {G}{G}.', 'X')).toBe('{M}, {M}: Add {M}.');
  });

  it('measures coverage across cards', () => {
    const shapes = [
      cardShape({ name: 'Bear', oracle_text: '' }, kw),
      cardShape({ name: 'Bird', oracle_text: 'Flying' }, kw),
      cardShape({ name: 'Sol Ring', oracle_text: '{T}: Add {C}{C}.' }, kw),
      cardShape({ name: 'Rock', oracle_text: '{T}: Add {G}.' }, kw),
      cardShape(
        { name: 'Split', card_faces: [{ name: 'Fire', oracle_text: 'Fire deals 2 damage to any target.', type_line: 'Instant' }, { name: 'Ice', oracle_text: 'Draw a card.', type_line: 'Instant' }] },
        kw,
      ),
    ];
    const r = coverage(shapes);
    expect(r.cards).toBe(5);
    expect(r.vanilla).toBe(1);
    expect(r.keywordsOnly).toBe(1);
    expect(r.lines).toBe(5);
    expect(r.lineKinds).toEqual({ keyword: 1, triggered: 0, activated: 2, replacement: 0, static: 0, spell: 2 });
    expect(r.distinctTemplates).toBe(3); // the two mana rocks share "{M}: Add {M}."
    expect(r.topTemplates[0]).toEqual({ template: '{M}: Add {M}.', lines: 2 });
    expect(r.cardCoverageByTopTemplates['100']).toBe(1);
  });
});
