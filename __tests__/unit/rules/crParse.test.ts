import { CrParseError, indexRules, parseComprehensiveRules, ruleRefs } from '@/rules/cr/parse';

/**
 * A short excerpt shaped like the published TXT (2026-11-06 edition): BOM,
 * CRLF line ends, a table of contents that repeats the headings, rules,
 * sub-rules, examples, a continuation line, the glossary and credits.
 * Quoted rules are trimmed; the real file is never committed (see rules/README.md).
 */
const SAMPLE = [
  '﻿Magic: The Gathering Comprehensive Rules',
  '',
  'These rules are effective as of November 6, 2026.',
  '',
  'Contents',
  '',
  '1. Game Concepts',
  '100. General',
  '7. Additional Rules',
  '704. State-Based Actions',
  '',
  'Glossary',
  '',
  'Credits',
  '',
  '1. Game Concepts',
  '',
  '100. General',
  '',
  '100.1. These Magic rules apply to any Magic game with two or more players.',
  '',
  '100.1a A two-player game is a game that begins with only two players.',
  '',
  '7. Additional Rules',
  '',
  '704. State-Based Actions',
  '',
  '704.5. The state-based actions are as follows:',
  '',
  '704.5a If a player has 0 or less life, that player loses the game.',
  '',
  '704.5j If two or more legendary permanents with the same name are controlled by the same player, that player chooses one of them. This is called the “legend rule.”',
  'Example: A player controls two copies of a legend. See rules 704.3 and 704.5a.',
  '',
  '704.5aa If a player controls a permanent with start your engines! and that player has no speed, that player’s speed becomes 1.',
  '',
  '704.6 Some variant games include additional state-based actions.',
  '',
  '704.6c. In a Commander game, a player who’s been dealt 21 or more combat damage by the same commander loses the game. See rule 903, “Commander.”',
  '     Cards printed long ago may say otherwise.',
  '',
  'Glossary',
  '',
  'Legend Rule',
  'A state-based action. See rule 704.5j.',
  '',
  'Ability',
  '1. Text on an object.',
  '2. An ability on the stack.',
  'See rule 113, “Abilities.”',
  '',
  'Credits',
  '',
  'Thanks to everyone.',
].join('\r\n');

describe('parseComprehensiveRules', () => {
  const cr = parseComprehensiveRules(SAMPLE);

  it('reads the effective date', () => {
    expect(cr.effectiveDate).toBe('2026-11-06');
  });

  it('skips the table of contents and reads chapters and sections', () => {
    expect(cr.chapters).toEqual([
      { id: '1', title: 'Game Concepts' },
      { id: '7', title: 'Additional Rules' },
    ]);
    expect(cr.sections).toEqual([
      { id: '100', chapter: '1', title: 'General' },
      { id: '704', chapter: '7', title: 'State-Based Actions' },
    ]);
  });

  it('reads rules and sub-rules, including double-letter ones and stray dots', () => {
    expect(cr.rules.map((r) => r.id)).toEqual([
      '100.1', '100.1a', '704.5', '704.5a', '704.5j', '704.5aa', '704.6', '704.6c',
    ]);
    const r = cr.rules.find((x) => x.id === '704.5a')!;
    expect(r).toEqual({
      id: '704.5a',
      section: '704',
      parent: '704.5',
      text: 'If a player has 0 or less life, that player loses the game.',
      examples: [],
      refs: [],
    });
    expect(cr.rules.find((x) => x.id === '704.6')!.parent).toBeNull();
  });

  it('attaches examples and their references to the rule above', () => {
    const r = cr.rules.find((x) => x.id === '704.5j')!;
    expect(r.examples).toEqual(['A player controls two copies of a legend. See rules 704.3 and 704.5a.']);
    expect(r.refs).toEqual(['704.3', '704.5a']);
  });

  it('joins continuation lines onto the rule', () => {
    const r = cr.rules.find((x) => x.id === '704.6c')!;
    expect(r.text.split('\n')).toHaveLength(2);
    expect(r.refs).toEqual(['903']);
  });

  it('reads glossary entries with multi-line definitions and stops at the credits', () => {
    expect(cr.glossary).toEqual([
      { term: 'Legend Rule', text: 'A state-based action. See rule 704.5j.', refs: ['704.5j'] },
      { term: 'Ability', text: '1. Text on an object.\n2. An ability on the stack.\nSee rule 113, “Abilities.”', refs: ['113'] },
    ]);
  });

  it('indexes sub-rules under their parent', () => {
    const { byId, children } = indexRules(cr);
    expect(byId.get('704.5aa')?.parent).toBe('704.5');
    expect(children.get('704.5')!.map((r) => r.id)).toEqual(['704.5a', '704.5j', '704.5aa']);
    expect(children.get('704')!.map((r) => r.id)).toEqual(['704.5', '704.6']);
  });

  it('fails loudly on text it does not understand', () => {
    expect(() => parseComprehensiveRules('Not the rules')).toThrow(CrParseError);
    const dup = SAMPLE.replace('704.5j If', '704.5a If');
    expect(() => parseComprehensiveRules(dup)).toThrow(/704.5a appears twice/);
  });
});

describe('ruleRefs', () => {
  it('finds single rules, lists after "rules", and ignores other numbers', () => {
    expect(ruleRefs('See rule 702.19, “Trample.”')).toEqual(['702.19']);
    expect(ruleRefs('See rules 614.1a, 614.1c, and 903.9b.')).toEqual(['614.1a', '614.1c', '903.9b']);
    expect(ruleRefs('Each player starts with 40 life and 100 cards.')).toEqual([]);
  });
});
