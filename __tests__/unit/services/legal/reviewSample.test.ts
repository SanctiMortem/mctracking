/** R-P4 fallback: only allowlisted review accounts; fixed sample with no real people. */
import { isReviewAccount, reviewUserIds, sampleNarration } from '@/services/legal/reviewSample';

describe('review sample', () => {
  it('allows only listed ids', () => {
    expect([...reviewUserIds(' user_a, ,user_b ')]).toEqual(['user_a', 'user_b']);
    expect(isReviewAccount('user_a', 'user_a,user_b')).toBe(true);
    expect(isReviewAccount('user_c', 'user_a,user_b')).toBe(false);
    expect(isReviewAccount('user_a', '')).toBe(false);
    expect(isReviewAccount(null, 'user_a')).toBe(false);
  });
  it('is read-only, with no quotes or speakers', () => {
    for (const lang of ['en', 'es'] as const) {
      const n = sampleNarration(lang);
      expect(n.can_review).toBe(false);
      expect(n.can_publish).toBe(false);
      expect(n.speakers).toEqual([]);
      expect(n.annotations).toEqual([]);
      expect(n.paragraphs.length).toBeGreaterThan(0);
    }
  });
});
