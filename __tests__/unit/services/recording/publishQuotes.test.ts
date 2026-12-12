/** R-A6: at publish, quotes stay only for account players who approved. */
import { dropLongQuotes, quotesForPublish } from '@/services/recording/publishQuotes';

describe('quotesForPublish', () => {
  const base = {
    approvedParticipationIds: new Set(['pAna']),
    approvedNames: new Set(['Ana']),
    annotations: [
      { id: 'a1', sourceParticipationId: 'pAna', evidenceQuote: 'I swing at Bo' },
      { id: 'a2', sourceParticipationId: 'pBo', evidenceQuote: 'Shock your face' }, // did not approve
      { id: 'a3', sourceParticipationId: 'pGuest', evidenceQuote: 'Wrath!' }, // guest
      { id: 'a4', sourceParticipationId: null, evidenceQuote: 'something' }, // unattributed
      { id: 'a5', sourceParticipationId: 'pBo', evidenceQuote: null },
    ],
    headline: 'Ana wins',
    narrative: 'Bo shouted "you will never get through this wall" and lost.',
    keyMoments: ['Ana cast "Wrath of God"'],
    rulesDebates: [{ question: 'Can "this" block?', outcome: 'Yes' }],
    speakers: [
      { label: 'r1:0', player: 'ana', confidence: 0.9, evidence: 'says "my Slivers"' },
      { label: 'r1:1', player: 'Bo', confidence: 0.8, evidence: 'says "Shock"' },
      { label: 'r1:2', player: null, confidence: 0.3, evidence: 'mixed' },
    ],
  };

  it('keeps only approving account players’ quotes', () => {
    const out = quotesForPublish(base);
    expect(out.clearQuoteIds.sort()).toEqual(['a2', 'a3', 'a4']);
    expect(out.speakers.map((s) => s.evidence)).toEqual(['says "my Slivers"', '', '']);
  });

  it('removes long quoted spans from the story, keeps short names', () => {
    const out = quotesForPublish(base);
    expect(out.narrative).toBe('Bo shouted […] and lost.');
    expect(out.keyMoments[0]).toBe('Ana cast "Wrath of God"');
    expect(dropLongQuotes('“one two three four”')).toBe('[…]');
  });

  it('with no approvals (10-day cap) every quote goes', () => {
    const out = quotesForPublish({ ...base, approvedParticipationIds: new Set(), approvedNames: new Set() });
    expect(out.clearQuoteIds.sort()).toEqual(['a1', 'a2', 'a3', 'a4']);
    expect(out.speakers.every((s) => s.evidence === '')).toBe(true);
  });

  it('is idempotent', () => {
    const once = quotesForPublish(base);
    const twice = quotesForPublish({ ...base, ...once, annotations: base.annotations.map((a) => (once.clearQuoteIds.includes(a.id) ? { ...a, evidenceQuote: null } : a)) });
    expect(twice.clearQuoteIds).toEqual([]);
    expect(twice.narrative).toBe(once.narrative);
  });
});
