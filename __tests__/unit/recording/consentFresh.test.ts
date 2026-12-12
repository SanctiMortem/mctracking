/** A tick in match setup starts the recording only while the server would still accept it. */
import { CONSENT_MAX_AGE_MS, consentStillFresh } from '@/services/recording/rules';

describe('consentStillFresh', () => {
  const now = 1_000_000_000;
  it('accepts a recent tick, refuses old, future or missing ones', () => {
    expect(consentStillFresh(now - 1000, now)).toBe(true);
    expect(consentStillFresh(now - CONSENT_MAX_AGE_MS - 1, now)).toBe(false);
    expect(consentStillFresh(now + 5 * 60_000, now)).toBe(false);
    expect(consentStillFresh(null, now)).toBe(false);
    expect(consentStillFresh(Number.NaN, now)).toBe(false);
  });
  it('stays under the server’s 10-minute window', () => {
    expect(CONSENT_MAX_AGE_MS).toBeLessThan(10 * 60_000);
  });
});
