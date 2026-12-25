/**
 * The owner's own example (Dec 24), as a recap from before the app kept lines: published, no plays,
 * no transcript, and the wrong claim only in the prose. The cards nobody named stay unnamed.
 */
import type { Narration } from '@/services/narration';
import type { RecapInput } from '@/services/recordings';

const player = (name: string, commander: string, decklist: string[]) => ({
  participationId: `pa-${name}`, player: name, deck: `${name} deck`, commanders: [commander], colors: [], decklist,
});

export const beornInput: RecapInput = {
  match: { id: 'm1', createdAt: '2026-12-10T02:00:00.000Z', endedAt: '2026-12-10T04:00:00.000Z', status: 'completed' },
  result: { winner: 'Rulo', winCondition: 'combat_damage', isDraw: false },
  players: [
    // Two hexproof spells: "a hexproof spell" alone does not say which.
    player('Gabo', 'Beorn the Fierce', ['Heroic Intervention', "Tamiyo's Safekeeping", 'Forest', 'Sol Ring']),
    player('Faisan', "Raff Capashen, Ship's Mage", ['Swan Song', 'Counterspell', 'Island', 'Sol Ring']),
    player('Salomon', 'Teysa Karlov', ['Path to Exile', 'Blood Artist', 'Plains', 'Sol Ring']),
    player('Rulo', "Yuriko, the Tiger's Shadow", ['Cyclonic Rift', 'Counterspell', 'Swamp']),
  ],
  events: [{ id: 'e1', at: '2026-12-10T03:00:00.000Z', type: 'life_change', player: 'Rulo', delta: -2, sourceCommander: null }],
};

export const PARAGRAPHS = [
  'The table built up slowly, and Gabo got Beorn the Fierce out early.',
  'Salomon answered with Path to Exile, countered the reply with Swan Song and ended up with a 2/2 Bird. Rulo rebuilt in the meantime.',
  'Rulo closed the game with ninjas on turn eleven.',
];
export const MOMENTS = ['Gabo casts Beorn the Fierce.', 'Salomon makes a 2/2 Bird with Swan Song.'];

export const beornNarration = (over: Partial<Narration> = {}): Narration => ({
  status: 'published', model: 'claude-opus-5-5', headline: 'Rulo outlasts the Bears',
  narrative: PARAGRAPHS.join('\n\n'), key_moments: MOMENTS, rules_debates: [], speakers: [], created_at: '2026-12-10T05:00:00.000Z',
  annotations: [{ event_id: 'e1', source_player: 'Salomon', source_card: 'Swan Song', damage_type: 'combat', confidence: 0.7, evidence_quote: null }],
  paragraphs: PARAGRAPHS.map((text, i) => ({ id: String(i), text })),
  moments: MOMENTS.map((text, i) => ({ id: String(i), text })),
  debates: [], hidden_count: 0, my_flags: [], can_review: true, approvals: [], i_approved: false, publish_from: null, can_publish: false,
  roast: null, plays: [], corrections_available: true, corrections_count: 0, transcript_gone: true, me: 'Gabo', ...over,
});
export const beornLog = [{ event_id: 'e1', description: 'Rulo −2', cause: 'Salomon · Swan Song · combat' }];

/** What he wrote (translated names only where he wrote them). */
export const OWNER_WORDS =
  "Salomon was not the one doing the 2/2 Bird. Initially Salomon cast Path to Exile on Gabo's Beorn, then Gabo responded with a hexproof spell, and Faisan responded with a counterspell to Gabo's hexproof on the stack, which made Gabo create a 2/2 and fetch a basic for Path to Exile.";

interface AnswerLine {
  id: string;
  actor: string | null;
  action: string;
  card: string | null;
  replaces: string | null;
  target_card: string | null;
  target_players: string[];
  result_owner: string | null;
  responds_to: string | null;
  confidence?: number;
  part?: string;
}
const line = (l: Pick<AnswerLine, 'id' | 'actor' | 'action' | 'card'> & Partial<AnswerLine>): AnswerLine => ({ replaces: null, target_card: null, target_players: [], result_owner: null, responds_to: null, ...l });
/** The answer the prompt asks for. A stand-in model's real answer is checked in scripts/roast-eval/fixes.ts. */
export const tellAnswer = {
  lines: [
    line({ id: 'n1', actor: 'Salomon', action: 'cast', card: 'Path to Exile', target_card: 'Beorn the Fierce', target_players: ['Gabo'] }),
    line({ id: 'n2', actor: 'Gabo', action: 'cast', card: 'a hexproof spell', target_card: 'Beorn the Fierce', responds_to: 'n1' }),
    line({ id: 'n3', actor: 'Faisan', action: 'counter', card: 'Swan Song', target_card: 'a hexproof spell', target_players: ['Gabo'], responds_to: 'n2' }),
    line({ id: 'n4', actor: 'Faisan', action: 'token', card: 'Swan Song', result_owner: 'Gabo', responds_to: 'n3' }),
    line({ id: 'n5', actor: 'Salomon', action: 'resolve', card: 'Path to Exile', target_card: 'Beorn the Fierce', target_players: ['Gabo'], responds_to: 'n1' }),
    line({ id: 'n6', actor: 'Gabo', action: 'tutor', card: 'Path to Exile', target_card: 'a basic land', responds_to: 'n5' }),
  ],
  remove: [],
  causes: [{ event_id: 'e1', source_player: 'Gabo', source_card: null }],
};
/** The same stack as an older recap's prose tells it. */
export const deriveAnswer = {
  lines: [
    line({ id: 'n1', actor: 'Gabo', action: 'cast', card: 'Beorn the Fierce', confidence: 0.95, part: 'paragraph:0' }),
    line({ id: 'n2', actor: 'Salomon', action: 'cast', card: 'Path to Exile', confidence: 0.8, part: 'paragraph:1' }),
    line({ id: 'n3', actor: 'Salomon', action: 'counter', card: 'Swan Song', confidence: 0.8, part: 'paragraph:1' }),
    line({ id: 'n4', actor: 'Salomon', action: 'token', card: 'Swan Song', result_owner: 'Salomon', responds_to: 'n3', confidence: 0.5, part: 'paragraph:1' }),
  ],
};
