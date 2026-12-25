/** Rules verdicts for a recap's debates: lookup, citations only from the excerpts, storage and scrubbing. */
import type { ComprehensiveRules, CrRule } from '@/rules/cr/parse';
import { buildVerdictMessage, checkDebates, checkRuling, parsePlan, verdictSystemPrompt } from '@/services/labs/rulesCheck';
import { buildRoastUserMessage } from '@/services/labs/roastPrompt';
import type { Narration } from '@/services/narration';
import { visibleParts } from '@/services/narration';
import { ANALYSIS_SCHEMA, systemPrompt } from '@/services/recording/analysis';
import { scrubNarration } from '@/services/recording/formerPlayer';
import { quotesForPublish } from '@/services/recording/publishQuotes';
import { parseRecapPayload } from '@/services/recordings';
import { buildRulesIndex, lookupRules, searchRules } from '@/services/rulesCheck/lookup';
import { newestRulesUrl } from '@/services/rulesCheck/source';
import { applyRulings, parseLookupItems, sanitizeRuling } from '@/services/rulesCheck/types';

jest.mock('@/services/db', () => ({ db: {} }));

// Made-up wording in the shape of the real rules (the official text is not kept in the repo).
const rule = (id: string, text: string, refs: string[] = []): CrRule => ({
  id, text, refs, examples: [], section: id.slice(0, 3), parent: /[a-z]$/.test(id) ? id.replace(/[a-z]+$/, '') : null,
});
const cr: ComprehensiveRules = {
  effectiveDate: '2026-11-06',
  chapters: [],
  sections: [{ id: '608', chapter: '6', title: 'Resolving' }, { id: '702', chapter: '7', title: 'Keywords' }, { id: '903', chapter: '9', title: 'Commander' }],
  rules: [
    rule('608.2', 'Steps for resolving a spell.'),
    rule('608.2b', 'A spell whose targets are all illegal does not resolve.'),
    rule('702.11', 'Hexproof'),
    rule('702.11b', 'Opponents cannot target this permanent.'),
    rule('903.9', 'Commanders changing zones.'),
    rule('903.9b', 'A commander going to a hand may go to the command zone instead.'),
  ],
  glossary: [{ term: 'Hexproof', text: 'A keyword.', refs: ['702.11'] }],
};
const idx = buildRulesIndex(cr);
const good = { verdict: 'table_wrong', should: 'Prossh stays.', explanation: 'Because.', rules: ['608.2b'], cards: [], confidence: 0.95 };
const found = { rules: [{ id: '608.2b', text: 'x' }], cards: [{ name: 'Path to Exile', type: '', oracle: '', rulings: [] }] };

describe('lookup', () => {
  it('finds rules by number, glossary term and words; a made-up number finds nothing', () => {
    const ids = (item: Partial<Parameters<typeof lookupRules>[1]>) => lookupRules(idx, { cards: [], terms: [], rules: [], ...item }, []).rules.map((r) => r.id);
    expect(ids({ rules: ['608.2b', '999.9z'] })).toEqual(['608.2b', '608.2']);
    expect(ids({ terms: ['hexproof'] })).toEqual(expect.arrayContaining(['702.11', '702.11b']));
    expect(searchRules(idx, 'commander to hand', 1)[0].id).toBe('903.9b');
    expect(ids({ terms: ['zzz'] })).toEqual([]);
  });

  it('takes the newest rules file from the page', () => {
    const u = (d: string) => `https://media.wizards.com/2026/downloads/MagicCompRules ${d}.txt`;
    expect(newestRulesUrl(`<a href="${u('20260901')}"><a href="${u('20261106')}"><a href="${u('20260301')}">`)).toMatch(/%2020261106\.txt$/);
    expect(newestRulesUrl('<p>new layout</p>')).toBeNull();
  });

  it('caps what a phone may ask for', () => {
    const [i] = parseLookupItems([{ cards: Array(40).fill('X'), terms: [3, ' hexproof '], rules: ['702.11.'] }]);
    expect(i).toEqual({ cards: Array(5).fill('X'), terms: ['hexproof'], rules: ['702.11'] });
    expect(parseLookupItems('no')).toEqual([]);
  });
});

describe('verdicts', () => {
  it('keeps only citations that were in the excerpts', () => {
    expect(checkRuling({ ...good, rules: ['608.2b', '702.99'], cards: ['path to exile', 'Shock'] }, found, '2026-11-06')).toMatchObject({
      verdict: 'table_wrong', rules: ['608.2b'], cards: ['Path to Exile'], edition: '2026-11-06',
    });
  });

  it.each([
    ['every rule number is invented', { ...good, rules: ['702.99'] }],
    ['a number from memory is in the text', { ...good, explanation: 'See 702.99b.' }],
    ['confidence is low', { ...good, confidence: 0.5 }],
    ['there is no "what should have happened"', { ...good, should: ' ' }],
    ['Claude skipped the debate', undefined],
  ])('could not confirm when %s', (_why, raw) => {
    expect(checkRuling(raw, found, null)).toMatchObject({ verdict: 'unconfirmed', rules: [], should: '' });
  });

  it('a card\'s own text may settle it without a rule number', () => {
    expect(checkRuling({ ...good, rules: [], cards: ['Path to Exile'] }, found, null).verdict).toBe('table_wrong');
  });

  it('plans, looks up, then decides from the excerpts, one ruling per debate', async () => {
    const asks: string[] = [];
    const answers = [
      { items: [{ debate: 2, cards: [], terms: ['hexproof'], rules: [] }, { debate: 1, cards: ['Path to Exile'], terms: [], rules: ['608.2b'] }] },
      { rulings: [{ ...good, debate: 1 }] },
    ];
    const lookup = jest.fn(async (items: any[]) => ({ edition: '2026-11-06', items: items.map(() => found) }));
    const out = await checkDebates(
      { debates: [{ question: 'Q1', argued: 'A1', outcome: 'O1' }, { question: 'Q2', outcome: 'O2' }], plays: ['Gabo cast X'], language: 'es' },
      { ask: async (r) => { asks.push(r.user); return JSON.stringify(answers[asks.length - 1]); }, lookup },
    );
    expect(lookup.mock.calls[0][0].map((i: any) => i.cards)).toEqual([['Path to Exile'], []]);
    expect(asks[1]).toMatch(/Q1[\s\S]*A1[\s\S]*O1[\s\S]*608\.2b x[\s\S]*Gabo cast X/);
    expect(out!.map((r) => r.verdict)).toEqual(['table_wrong', 'unconfirmed']);
  });

  it('unreadable answers give null, not a guess', async () => {
    expect(parsePlan('nope', 1)).toBeNull();
    const input = { debates: [{ question: 'Q', outcome: 'O' }], plays: [], language: 'en' as const };
    expect(await checkDebates(input, { ask: async () => 'nope', lookup: jest.fn() })).toBeNull();
    expect(buildVerdictMessage(input, { edition: null, items: [] })).toMatch(/nothing found/);
  });

  it('the prompt forbids answering from memory and copying the rules', () => {
    expect(verdictSystemPrompt('es')).toMatch(/Never fill the gap from memory[\s\S]*never copy more than ten words[\s\S]*Spanish \(Mexico\)/);
  });
});

describe('storage', () => {
  const debate = { question: 'Does "it was already on the stack" matter to Gabo?', argued: 'Gabo: no', outcome: 'Gabo lost it', ruling: sanitizeRuling({ ...good, should: 'Gabo keeps it.' })! };

  it('saves what was argued and the ruling; a broken ruling is dropped, an older phone still works', () => {
    const save = (d: unknown) => (parseRecapPayload({ headline: 'h', narrative: 'n', rules_debates: [d] }) as any).rules_debates[0];
    expect(save(debate)).toEqual(debate);
    expect(save({ question: 'q', outcome: 'o', ruling: { verdict: 'sure' } })).toEqual({ question: 'q', outcome: 'o' });
  });

  it('a ruling lands only on the debate it was written for, not on a newer draft', () => {
    const now = [{ question: 'a', outcome: 'x' }, { question: 'b', outcome: 'y' }];
    expect(applyRulings(now, [{ id: '1', question: 'b', ruling: good }])!.map((d) => d.ruling?.verdict)).toEqual([undefined, 'table_wrong']);
    expect(applyRulings(now, [{ id: '1', question: 'old b', ruling: good }, null])).toBeNull();
    expect(applyRulings(now, 'x')).toBeNull();
  });

  it('reads, publishing and account deletion keep the ruling and clean its text', () => {
    const base = { headline: '', narrative: '', keyMoments: [], rulesDebates: [debate], speakers: [] };
    expect(visibleParts(base, []).debates[0]).toMatchObject({ id: '0', argued: 'Gabo: no', ruling: { rules: ['608.2b'] } });
    const published = quotesForPublish({ ...base, approvedParticipationIds: new Set(), approvedNames: new Set(), annotations: [] }).rulesDebates[0];
    expect(published.question).toContain('[…]');
    expect(published.ruling).toEqual(debate.ruling);
    const gone = JSON.stringify(scrubNarration(base, 'Gabo').rulesDebates);
    expect(gone).not.toMatch(/Gabo/);
    expect(gone).toMatch(/Former player keeps it/);
  });
});

it('the analysis records what was argued and does not judge it', () => {
  expect(ANALYSIS_SCHEMA.properties.rules_debates.items.required).toContain('argued');
  expect(systemPrompt('en')).toMatch(/never say or hint there whether it was correct/);
});

it('the roast is told who was wrong, and not to pick a side when it could not be confirmed', () => {
  const msg = (ruling: unknown) =>
    buildRoastUserMessage({ headline: 'h', paragraphs: [], moments: [], debates: [{ id: '0', question: 'q', outcome: 'o', ruling }] } as unknown as Narration, [], 'short', 'en');
  expect(msg(good)).toMatch(/table was WRONG\. Prossh stays/);
  expect(msg({ ...good, verdict: 'unconfirmed' })).toMatch(/could not be confirmed/);
});
