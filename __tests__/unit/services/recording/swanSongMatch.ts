/**
 * The owner's second example (Dec 24): the recap says the table argued about who gets the Bird; they
 * argued about whether the removal had already resolved. A draft under review, with its transcript
 * as speech-to-text spells it. Everything here is made up but the shape of the debate.
 */
import type { RecapInput } from '@/services/recordings';

const START = '2026-12-20T02:00:00.000Z';
const at = (min: number, sec: number) => new Date(START).getTime() + (min * 60 + sec) * 1000;
const iso = (min: number) => new Date(at(min, 0)).toISOString();
const player = (name: string, commander: string, decklist: string[]) => ({
  participationId: `pa-${name}`, player: name, deck: `${name} deck`, commanders: [commander], colors: [], decklist,
});

export const SEATS = ['Gabo', 'Faisan', 'Salomon', 'Rulo'];

export const swanInput: RecapInput = {
  match: { id: 'm1', createdAt: START, endedAt: iso(80), status: 'completed' },
  result: { winner: 'Faisan', winCondition: 'combat_damage', isDraw: false },
  players: [
    player('Gabo', 'Beorn the Fierce', ['Heroic Intervention', 'Sol Ring', 'Forest']),
    player('Faisan', "Raff Capashen, Ship's Mage", ['Swan Song', 'Counterspell', 'Sol Ring', 'Island']),
    player('Salomon', 'Teysa Karlov', ['Fatal Push', 'Blood Artist', 'Sol Ring', 'Swamp']),
    player('Rulo', "Yuriko, the Tiger's Shadow", ['Cyclonic Rift', 'Sol Ring', 'Island']),
  ],
  events: [
    { id: 'e1', at: iso(48), type: 'commander_damage', player: 'Rulo', delta: 5, sourceCommander: "Raff Capashen, Ship's Mage" },
    { id: 'e2', at: iso(50), type: 'player_died', player: 'Salomon', delta: 0, sourceCommander: null },
  ],
};

const say = (min: number, sec: number, speaker: string, text: string) => ({ start: at(min, sec), end: at(min, sec + 4), speaker, text });
export const swanTalk = [
  say(41, 10, 'v1', 'bueno le tiro fatal push a tu comandante'),
  say(41, 16, 'v2', 'ah no espérate respondo con suan song'),
  say(41, 21, 'v1', 'no pero ya se había resuelto, no puedes, ya lo iba a poner en el cementerio'),
  say(41, 30, 'v2', 'nadie pasó prioridad güey sigue en el stack, te lo contrarresto y te quedas el pájaro'),
  say(55, 0, 'v1', 'bueno y ahora qué con el blood artist'),
];

export const swanPlays = [
  { id: 'p1', at: at(41, 10), actor: 'Salomon', action: 'cast', card: 'Fatal Push', target_card: 'Beorn the Fierce', target_players: ['Gabo'], confidence: 0.9, quote: 'le tiro fatal push a tu comandante', speaker: 'v1', actor_is_speaker: true },
  { id: 'p2', at: at(41, 16), actor: 'Faisan', action: 'counter', card: 'Swan Song', target_card: null, responds_to: 'p1', confidence: 0.9, quote: 'respondo con swan song', speaker: 'v2', actor_is_speaker: true },
  { id: 'p3', at: at(41, 30), actor: 'Faisan', action: 'token', card: 'Swan Song', result_owner: 'Salomon', responds_to: 'p2', confidence: 0.8, quote: null, speaker: null },
];

const old = { verdict: 'table_right', should: 'Salomon gets the Bird.', explanation: 'Swan Song says so.', rules: ['701.5a'], cards: ['Swan Song'], confidence: 0.9, edition: '2026-11-06' } as const;

export const swanNarrationRow = (status: string) => ({
  id: 'n', matchId: 'm1', status, model: null, headline: 'Faisan holds on', keyMoments: ['Swan Song counters Fatal Push.'], speakers: [],
  narrative: 'Salomon went for Beorn with Fatal Push and Faisan had Swan Song.\n\nFaisan won in combat.',
  rulesDebates: [
    { question: 'The stack had no result: who gets the Bird when Swan Song counters Fatal Push?', argued: 'Gabo: Salomon.', outcome: 'Swan Song countered Fatal Push and Salomon got a 2/2 Bird.', ruling: { ...old, rules: ['701.5a'], cards: ['Swan Song'] } },
    { question: 'Does commander damage from Raff reset?', outcome: 'It does not.', ruling: { ...old, rules: ['903.10a'], cards: [] } },
  ],
  createdBy: 'u-gabo', createdAt: new Date('2026-12-20T04:00:00Z'), updatedAt: new Date(),
});
