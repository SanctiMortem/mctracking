/** R-D9: one person's lines, by label or by the player their labels were mapped to. */
jest.mock('@/services/db', () => ({ db: {} }));
import { labelsOf, withoutSpeakers } from '@/services/recording/supportDeletion';

describe('deletion on request', () => {
  const speakers = [
    { label: 'r1:0', player: 'Ana', confidence: 0.9, evidence: 'x' },
    { label: 'r1:1', player: 'ana ', confidence: 0.4, evidence: 'y' },
    { label: 'r1:2', player: null, confidence: 0.2, evidence: 'z' },
  ];
  it('finds every label mapped to the player, plus given labels', () => {
    expect([...labelsOf(speakers, { labels: ['r1:2'], playerName: 'Ana' })].sort()).toEqual(['r1:0', 'r1:1', 'r1:2']);
    expect([...labelsOf(speakers, { labels: [], playerName: null })]).toEqual([]);
  });
  it('removes only their utterances', () => {
    const u = [
      { start: 0, end: 1, speaker: 'r1:0', text: 'a' },
      { start: 1, end: 2, speaker: 'r1:3', text: 'b' },
    ];
    expect(withoutSpeakers(u, new Set(['r1:0']))).toEqual([u[1]]);
  });
});
