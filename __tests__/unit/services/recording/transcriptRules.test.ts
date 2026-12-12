import {
  isReviewFinished,
  isTranscriptExpired,
  mergeUtterances,
  namespaceSpeaker,
  transcriptDeleteAfter,
  validateUtterances,
} from '@/services/recording/transcriptRules';

const DAY = 24 * 60 * 60 * 1000;
const ended = new Date('2026-12-01T20:00:00Z');

describe('transcript lifecycle (D1)', () => {
  it('hard cap is 10 days after the match ended', () => {
    expect(transcriptDeleteAfter(ended, new Date()).getTime()).toBe(ended.getTime() + 10 * DAY);
  });

  it('a match still running counts from now', () => {
    const now = new Date('2026-12-05T00:00:00Z');
    expect(transcriptDeleteAfter(null, now).getTime()).toBe(now.getTime() + 10 * DAY);
  });

  it('expires exactly at the cap, not before', () => {
    const cap = transcriptDeleteAfter(ended, new Date());
    expect(isTranscriptExpired(cap, new Date(cap.getTime() - 1))).toBe(false);
    expect(isTranscriptExpired(cap, cap)).toBe(true);
  });

  it('the review is finished when every seated account player approved', () => {
    const r = isReviewFinished({ seatedUserIds: ['a', 'b'], approvedUserIds: ['b', 'a'], matchEndedAt: ended, now: ended });
    expect(r).toEqual({ finished: true, reason: 'approved' });
  });

  it('is not finished while one player has not approved and the cap has not passed', () => {
    const r = isReviewFinished({
      seatedUserIds: ['a', 'b'],
      approvedUserIds: ['a'],
      matchEndedAt: ended,
      now: new Date(ended.getTime() + 9 * DAY),
    });
    expect(r.finished).toBe(false);
  });

  it('is finished at day 10 even if nobody reviewed', () => {
    const r = isReviewFinished({ seatedUserIds: ['a'], approvedUserIds: [], matchEndedAt: ended, now: new Date(ended.getTime() + 10 * DAY) });
    expect(r).toEqual({ finished: true, reason: 'deadline' });
  });

  it('a match with no account players is only finished by the deadline', () => {
    expect(isReviewFinished({ seatedUserIds: [], approvedUserIds: [], matchEndedAt: ended, now: ended }).finished).toBe(false);
  });
});

describe('transcript shape', () => {
  it('namespaces speakers per recording', () => {
    expect(namespaceSpeaker('1a2b3c4d-0000-0000-0000-000000000000', 2)).toBe('r1a2b3c4d:2');
  });

  it('accepts well-formed utterances', () => {
    const ok = validateUtterances([{ start: 1, end: 2, speaker: 'r1:0', text: 'I cast Sol Ring' }]);
    expect(Array.isArray(ok)).toBe(true);
  });

  it('rejects anything that is not text utterances', () => {
    expect(typeof validateUtterances('audio-bytes')).toBe('string');
    expect(typeof validateUtterances([{ start: 2, end: 1, speaker: 'x', text: '' }])).toBe('string');
    expect(typeof validateUtterances([{ start: 1, end: 2, speaker: 'x', text: 'y'.repeat(5000) }])).toBe('string');
  });

  it('merges recordings in time order', () => {
    const merged = mergeUtterances([
      { utterances: [{ start: 30, end: 31, speaker: 'rB:0', text: 'b' }] },
      { utterances: [{ start: 10, end: 11, speaker: 'rA:0', text: 'a' }] },
    ]);
    expect(merged.map((u) => u.text)).toEqual(['a', 'b']);
  });
});

describe('publish early (recording player, 24 h)', () => {
  const { canPublishEarly, publishEarlyFrom } = require('@/services/recording/transcriptRules');
  const since = new Date('2026-12-01T10:00:00Z');
  it('opens 24 h after the draft was shared, for the recorder only', () => {
    expect(publishEarlyFrom(since).toISOString()).toBe('2026-12-02T10:00:00.000Z');
    expect(canPublishEarly({ isRecorder: true, draftSince: since, now: new Date('2026-12-02T09:59:59Z') })).toBe(false);
    expect(canPublishEarly({ isRecorder: true, draftSince: since, now: new Date('2026-12-02T10:00:00Z') })).toBe(true);
    expect(canPublishEarly({ isRecorder: false, draftSince: since, now: new Date('2026-12-09T10:00:00Z') })).toBe(false);
  });
});
