import type { ComprehensiveRules, CrRule } from '@/rules/cr/parse';
import { buildKeywordCatalogue, countKeywords, keywordRuleIndex } from '@/rules/keywords/catalogue';
import committed from '@/rules/data/keywords.json';

const rule = (id: string, text: string, parent: string | null = null): CrRule => ({
  id, section: id.slice(0, 3), parent, text, examples: [], refs: [],
});

const cr: ComprehensiveRules = {
  effectiveDate: '2026-11-06',
  chapters: [],
  sections: [],
  rules: [
    rule('701.1', 'Most actions described in a card’s rules text use the standard English definitions of the verbs within.'),
    rule('701.26', 'Tap and Untap'),
    rule('702.1', 'Most abilities describe exactly what they do in the card’s rules text.'),
    rule('702.14', 'Landwalk'),
    rule('702.19', 'Trample'),
    rule('702.19a', 'Trample is a static ability.', '702.19'),
    rule('702.29', 'Cycling'),
    rule('702.124', 'Partner'),
    rule('702.145', 'Daybound and Nightbound'),
  ],
  glossary: [],
};

describe('keyword catalogue', () => {
  it('indexes keyword rule titles, not introductions or sub-rules', () => {
    expect([...keywordRuleIndex(cr).entries()]).toEqual([
      ['tap and untap', '701.26'],
      ['landwalk', '702.14'],
      ['trample', '702.19'],
      ['cycling', '702.29'],
      ['partner', '702.124'],
      ['daybound and nightbound', '702.145'],
    ]);
  });

  it('maps Scryfall names to rules, including families and aliases', () => {
    const counts = countKeywords([
      { keywords: ['Trample', 'Forestwalk'], legalities: { commander: 'legal' } },
      { keywords: ['Trample'], legalities: { commander: 'legal' } },
      { keywords: ['Trample'], legalities: { commander: 'banned' } },
    ]);
    const cat = buildKeywordCatalogue(
      {
        abilities: ['Forestwalk', 'Trample', 'Partner with', 'Friends forever', 'Nightbound', 'Typecycling', 'Specialize'],
        actions: ['Untap'],
        abilityWords: ['Landfall'],
      },
      cr,
      counts,
    );
    const byName = Object.fromEntries(cat.map((k) => [k.name, k]));
    expect(byName.Trample).toEqual({ name: 'Trample', kind: 'ability', rule: '702.19', commanderCards: 2 });
    expect(byName.Forestwalk.rule).toBe('702.14');
    expect(byName['Partner with'].rule).toBe('702.124');
    expect(byName['Friends forever'].rule).toBe('702.124');
    expect(byName.Nightbound.rule).toBe('702.145');
    expect(byName.Typecycling.rule).toBe('702.29');
    expect(byName.Specialize.rule).toBeNull(); // digital-only: no rule
    expect(byName.Untap).toEqual(expect.objectContaining({ kind: 'action', rule: '701.26' }));
    expect(byName.Landfall).toEqual(expect.objectContaining({ kind: 'ability_word', rule: null }));
    // Abilities first, most-used first.
    expect(cat[0].name).toBe('Trample');
    expect(cat.at(-1)!.name).toBe('Landfall');
  });

  it('the committed catalogue covers the evergreen keywords with rule numbers', () => {
    const byName = new Map(committed.keywords.map((k) => [k.name, k]));
    for (const [name, id] of [['Flying', '702.9'], ['Trample', '702.19'], ['Deathtouch', '702.2'], ['Partner', '702.124'], ['Scry', null]] as const) {
      expect(byName.has(name)).toBe(true);
      if (id) expect(byName.get(name)!.rule).toBe(id);
    }
    expect(committed.keywords.filter((k) => k.kind === 'ability' && !k.rule).length).toBeLessThan(15);
  });
});
