import { buildRewriteMessage } from '@/services/labs/recapRewrite';
import {
  DEFAULT_ROAST_INTENSITY,
  ROAST_SCHEMA,
  buildRoastUserMessage,
  formatRoast,
  parseRoast,
  roastSystemPrompt,
} from '@/services/labs/roastPrompt';
import type { Narration } from '@/services/narration';
import { ANALYSIS_SCHEMA, analysisToRecap, parseAnalysis, systemPrompt } from '@/services/recording/analysis';
import {
  type Correction,
  type Play,
  actorFix,
  applyCorrections,
  cardOwners,
  checkPlays,
  deckIndex,
  normalizeCard,
  parseClock,
  parseCorrection,
  playLine,
  sameVoiceLines,
  sanitizePlays,
} from '@/services/recording/plays';
import { playQuotesForPublish } from '@/services/recording/publishQuotes';
import type { RecapInput } from '@/services/recordings';
import { parseRecapPayload } from '@/services/recordings';

const START = Date.parse('2026-12-18T20:00:00.000Z');
const PLAYERS = ['Gabo', 'Faisan', 'Salomon', 'Rulo'];

const input: RecapInput = {
  match: { id: 'm', createdAt: new Date(START).toISOString(), endedAt: null, status: 'completed' },
  result: { winner: 'Rulo', winCondition: 'combat', isDraw: false },
  players: [
    { participationId: 'p1', player: 'Gabo', deck: 'Kobolds', commanders: ['Prossh, Skyraider of Kher'], colors: ['B', 'R', 'G'], decklist: ['Heroic Intervention', 'Sol Ring', 'Kobolds of Kher Keep'] },
    { participationId: 'p2', player: 'Faisan', deck: 'Raff', commanders: ["Raff Capashen, Ship's Mage"], colors: ['W', 'U'], decklist: ['Swan Song', 'Rhystic Study', 'Sol Ring'] },
    { participationId: 'p3', player: 'Salomon', deck: 'Teysa', commanders: ['Teysa Karlov'], colors: ['W', 'B'], decklist: ['Path to Exile', 'Blood Artist', 'Sol Ring'] },
    { participationId: 'p4', player: 'Rulo', deck: 'Yuriko', commanders: ["Yuriko, the Tiger's Shadow"], colors: ['U', 'B'], decklist: ['Cyclonic Rift', 'Hostage Taker'] },
  ],
  events: [
    { id: 't1', at: new Date(START + 10_000).toISOString(), type: 'turn_passed', player: 'Gabo', delta: 0, sourceCommander: null },
    { id: 't2', at: new Date(START + 60_000).toISOString(), type: 'turn_passed', player: 'Faisan', delta: 0, sourceCommander: null },
    { id: 'e1', at: new Date(START + 300_000).toISOString(), type: 'life_change', player: 'Salomon', delta: -2, sourceCommander: null },
  ],
};

const play = (over: Partial<Play> & Pick<Play, 'id' | 'action'>): Play => ({
  at: null,
  actor: null,
  card: null,
  target_card: null,
  target_players: [],
  result_owner: null,
  responds_to: null,
  confidence: 0.9,
  quote: null,
  speaker: null,
  actor_is_speaker: false,
  ...over,
});

/** The owner's example as the model should return it — and as it often came back (Bird on Salomon). */
const swanSongRaw = [
  { id: 'p1', time: '4:00', actor: 'Salomon', action: 'cast', card: 'Path to Exile', target_card: 'Prossh, Skyraider of Kher', target_players: ['Gabo'], result_owner: null, responds_to: null, confidence: 0.9, quote: 'path a tu prossh', speaker: 'rA:2', actor_is_speaker: true },
  { id: 'p2', time: '4:05', actor: 'Gabo', action: 'cast', card: 'Heroic Intervention', target_card: null, target_players: [], result_owner: null, responds_to: 'p1', confidence: 0.9, quote: 'respondo con heroic intervention', speaker: 'rA:0', actor_is_speaker: true },
  // Mistake the diarizer invites: Faisan's line sits on Salomon's label → the model says Salomon.
  { id: 'p3', time: '4:10', actor: 'Salomon', action: 'counter', card: 'Swan Song', target_card: 'Heroic Intervention', target_players: ['Gabo'], result_owner: null, responds_to: 'p2', confidence: 0.7, quote: 'swan song a eso', speaker: 'rA:2', actor_is_speaker: true },
  { id: 'p4', time: '4:12', actor: 'Faisan', action: 'token', card: 'Swan Song', target_card: null, target_players: [], result_owner: 'Salomon', responds_to: 'p3', confidence: 0.5, quote: 'tengo que crear un pájaro', speaker: 'rA:2', actor_is_speaker: false },
];

describe('event schema', () => {
  it('asks the model for plays with their own actor, result owner, stack link, confidence and quote', () => {
    expect(ANALYSIS_SCHEMA.required).toContain('plays');
    const item = ANALYSIS_SCHEMA.properties.plays.items;
    for (const f of ['actor', 'action', 'card', 'target_card', 'result_owner', 'responds_to', 'confidence', 'quote', 'speaker', 'actor_is_speaker']) {
      expect(item.required).toContain(f);
    }
    expect(item.properties.action.enum).toEqual(expect.arrayContaining(['cast', 'counter', 'resolve', 'token']));
  });

  it('tells the model to keep the stack apart and that who said it is not who did it', () => {
    const p = systemPrompt('es');
    expect(p).toMatch(/Keep the stack apart/);
    expect(p).toMatch(/Swan Song the Bird goes to the controller of the countered spell/);
    expect(p).toMatch(/Who said it is not who did it/);
    expect(p).toMatch(/actor = null/);
  });

  it('parses the match clock and cleans what the model or a phone sends', () => {
    expect(parseClock('4:05')).toBe(245);
    expect(parseClock('1:02:03')).toBe(3723);
    expect(parseClock('nope')).toBeNull();
    const plays = sanitizePlays(
      [
        { id: 'p1', time: '0:10', actor: 'gabo', action: 'cast', card: 'Sol Ring', target_players: ['Nobody', 'Rulo'], confidence: 2, responds_to: 'p9' },
        { id: 'p1', action: 'dance', actor: 'Gabo' },
        { id: 'p1', action: 'counter', actor: 'Someone Else', at: 123 },
      ],
      PLAYERS,
      START,
    );
    expect(plays).toHaveLength(2);
    expect(plays[0]).toMatchObject({ actor: 'Gabo', at: START + 10_000, target_players: ['Rulo'], confidence: 1, responds_to: null });
    expect(plays[1]).toMatchObject({ id: 'p1_', actor: null, at: 123 });
  });

  it('older analysis output without plays still parses', () => {
    const old = { speakers: [], events: [], headline: 'h', narrative: 'n', key_moments: [], rules_debates: [] };
    const a = parseAnalysis(JSON.stringify(old));
    expect(a).not.toBeNull();
    expect(analysisToRecap(a!, input, 'm').plays).toEqual([]);
    expect(parseAnalysis(JSON.stringify({ ...old, plays: 'x' }))).toBeNull();
  });

  it('the recap payload carries the plays to the server', () => {
    const body = { headline: 'h', narrative: 'n', plays: swanSongRaw };
    const parsed = parseRecapPayload(body);
    expect(typeof parsed).not.toBe('string');
    expect((parsed as { plays: unknown[] }).plays).toHaveLength(4);
  });
});

describe('deck-ownership constraint', () => {
  const idx = deckIndex(input.players);

  it('indexes decklists and commanders, accent- and case-insensitive', () => {
    expect(normalizeCard('Jötun  Grunt!')).toBe('jotun grunt');
    expect(cardOwners(idx, 'swan song')).toEqual(['Faisan']);
    expect(cardOwners(idx, 'Teysa Karlov')).toEqual(['Salomon']);
    expect(cardOwners(idx, 'Sol Ring').sort()).toEqual(['Faisan', 'Gabo', 'Salomon']);
    expect(cardOwners(idx, 'Not A Card')).toEqual([]);
  });

  it('gives a card only one deck holds to that player, whatever the voice said', () => {
    const [p] = checkPlays([play({ id: 'p1', action: 'counter', actor: 'Salomon', card: 'Swan Song' })], idx);
    expect(p).toMatchObject({ actor: 'Faisan', deck_fixed: true });
    expect(p.confidence).toBeLessThanOrEqual(0.8);
  });

  it('fills a blank actor from the only deck that holds the card', () => {
    const [p] = checkPlays([play({ id: 'p1', action: 'cast', card: 'Cyclonic Rift' })], idx);
    expect(p.actor).toBe('Rulo');
  });

  it('a card in several decks, none the actor\'s, becomes "Who did this?" with the candidates', () => {
    const [p] = checkPlays([play({ id: 'p1', action: 'cast', actor: 'Rulo', card: 'Sol Ring' })], idx);
    expect(p.actor).toBeNull();
    expect(p.candidates?.sort()).toEqual(['Faisan', 'Gabo', 'Salomon']);
    expect(p.confidence).toBeLessThan(0.6);
  });

  it('keeps a card shared with the actor\'s own deck, and unknown cards, as they are', () => {
    const out = checkPlays(
      [play({ id: 'p1', action: 'cast', actor: 'Gabo', card: 'Sol Ring' }), play({ id: 'p2', action: 'cast', actor: 'Rulo', card: 'Misheard Thing' })],
      idx,
    );
    expect(out.map((p) => p.actor)).toEqual(['Gabo', 'Rulo']);
    expect(out.every((p) => !p.deck_fixed)).toBe(true);
  });

  it('a stolen card may be used by the thief (steal/copy is the exception)', () => {
    const out = checkPlays(
      [
        play({ id: 'p1', action: 'steal', actor: 'Rulo', card: 'Hostage Taker', target_card: 'Blood Artist', result_owner: 'Rulo' }),
        play({ id: 'p2', action: 'cast', actor: 'Rulo', card: 'Blood Artist' }),
      ],
      idx,
    );
    expect(out[1].actor).toBe('Rulo');
  });

  it('what a card left behind is used by whoever got it: the Bird attacks for Gabo, Path\'s target searches', () => {
    const out = checkPlays(
      [
        play({ id: 'p1', action: 'cast', actor: 'Salomon', card: 'Path to Exile', target_players: ['Gabo'] }),
        play({ id: 'p2', action: 'token', actor: 'Faisan', card: 'Swan Song', result_owner: 'Gabo' }),
        play({ id: 'p3', action: 'tutor', actor: 'Gabo', card: 'Path to Exile' }),
        play({ id: 'p4', action: 'attack', actor: 'Gabo', card: 'Swan Song' }),
        // Getting the Bird does not let Gabo cast Swan Song, nor anyone else attack with it.
        play({ id: 'p5', action: 'cast', actor: 'Gabo', card: 'Swan Song' }),
        play({ id: 'p6', action: 'attack', actor: 'Rulo', card: 'Swan Song' }),
      ],
      idx,
    );
    expect(out.slice(2, 4).map((p) => [p.actor, p.confidence])).toEqual([['Gabo', 0.9], ['Gabo', 0.9]]);
    expect(out[4]).toMatchObject({ actor: 'Faisan', deck_fixed: true });
    expect(out[5]).toMatchObject({ actor: null, candidates: ['Faisan', 'Gabo'] });
  });

  it('does not touch destroy / exile lines (their card may be someone else\'s)', () => {
    const [p] = checkPlays([play({ id: 'p1', action: 'exile', actor: 'Salomon', card: 'Prossh, Skyraider of Kher' })], idx);
    expect(p.actor).toBe('Salomon');
  });

  it('a counter by the same player as the spell it counters is marked for review', () => {
    const out = checkPlays(
      [play({ id: 'p1', action: 'cast', actor: 'Faisan', card: 'Rhystic Study' }), play({ id: 'p2', action: 'counter', actor: 'Faisan', card: 'Swan Song', responds_to: 'p1' })],
      idx,
    );
    expect(out[1].confidence).toBeLessThan(0.6);
  });

  it('the owner\'s example: Swan Song is Faisan\'s, and analysisToRecap fixes the counter but keeps the token\'s result owner for the players to see', () => {
    const recap = analysisToRecap(
      { speakers: [], events: [], plays: swanSongRaw, headline: 'h', narrative: 'n', key_moments: [], rules_debates: [] },
      input,
      'm',
    );
    const byId = Object.fromEntries(recap.plays!.map((p) => [(p as Play).id, p as Play]));
    expect(byId.p1).toMatchObject({ actor: 'Salomon', card: 'Path to Exile', at: START + 240_000 });
    expect(byId.p2).toMatchObject({ actor: 'Gabo', responds_to: 'p1' });
    expect(byId.p3).toMatchObject({ actor: 'Faisan', deck_fixed: true, responds_to: 'p2' });
    // The result owner is not settled by decks: the low confidence puts "Who did this?" on the line.
    expect(byId.p4).toMatchObject({ actor: 'Faisan', result_owner: 'Salomon' });
  });

  it('log causes follow the same rule', () => {
    const recap = analysisToRecap(
      {
        speakers: [],
        events: [{ event_id: 'e1', attributed: true, source_player: 'Salomon', source_card: 'Cyclonic Rift', damage_type: 'spell', confidence: 0.8, evidence_quote: '' }],
        headline: 'h',
        narrative: 'n',
        key_moments: [],
        rules_debates: [],
      },
      input,
      'm',
    );
    expect(recap.annotations[0].source_player).toBe('Rulo');
  });
});

describe('corrections overlay', () => {
  const original = {
    plays: checkPlays(sanitizePlays(swanSongRaw, PLAYERS, START), deckIndex(input.players)),
    speakers: [{ label: 'rA:2', player: 'Salomon', confidence: 0.6, evidence: 'casts Path' }],
    annotations: [{ event_id: 'e1', source_player: 'Salomon', source_card: 'Bird', damage_type: 'combat', confidence: 0.7, evidence_quote: null }],
  };
  let n = 0;
  const fix = (c: Omit<Correction, 'id' | 'created_by' | 'created_at'>): Correction => ({
    ...c,
    id: `c${++n}`,
    created_by: 'user_1',
    created_at: new Date(START + 3_600_000 + n * 1000).toISOString(),
  });

  it('with no fixes it shows the original and highlights the unsure lines', () => {
    const o = applyCorrections(original, []);
    expect(o.plays.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(o.plays.find((p) => p.id === 'p4')!.needs_review).toBe(true);
    expect(o.plays.find((p) => p.id === 'p1')!.needs_review).toBe(false);
  });

  it('changes the result owner of the Bird to Gabo without touching the original', () => {
    const before = JSON.stringify(original);
    const o = applyCorrections(original, [fix({ kind: 'play', target: 'p4', patch: { result_owner: 'Gabo' } })]);
    const bird = o.plays.find((p) => p.id === 'p4')!;
    expect(bird).toMatchObject({ result_owner: 'Gabo', actor: 'Faisan', corrected: true, needs_review: false });
    expect(JSON.stringify(original)).toBe(before);
  });

  it('deletes and adds lines; added lines take their place in time', () => {
    const o = applyCorrections(original, [
      fix({ kind: 'delete', target: 'p2', patch: {} }),
      fix({ kind: 'add', target: '', patch: { actor: 'Salomon', action: 'exile', card: 'Path to Exile', at: START + 245_000 } }),
      fix({ kind: 'add', target: '', patch: { actor: 'Rulo', action: 'cast', card: 'Cyclonic Rift' } }),
    ]);
    const ids = o.plays.map((p) => p.id);
    expect(ids).not.toContain('p2');
    expect(ids.indexOf(`uc${n - 1}`)).toBeGreaterThan(ids.indexOf('p1'));
    expect(ids.indexOf(`uc${n - 1}`)).toBeLessThan(ids.indexOf('p3'));
    expect(ids.at(-1)).toBe(`uc${n}`);
    expect(o.plays.find((p) => p.id === `uc${n}`)).toMatchObject({ added: true, corrected: true, actor: 'Rulo' });
  });

  it('learns a voice: "that voice is Faisan" moves every other first-person line from it', () => {
    const plays = [
      play({ id: 'q1', action: 'cast', actor: 'Salomon', card: 'Rhystic Study', speaker: 'rA:2', actor_is_speaker: true, confidence: 0.7 }),
      play({ id: 'q2', action: 'cast', actor: 'Salomon', card: 'Raff Capashen', speaker: 'rA:2', actor_is_speaker: true, confidence: 0.7 }),
      // Same voice, but talking about someone else's play: must not move.
      play({ id: 'q3', action: 'cast', actor: 'Rulo', card: 'Cyclonic Rift', speaker: 'rA:2', actor_is_speaker: false }),
      // Same voice, first person, but a person already fixed this line: their fix wins.
      play({ id: 'q4', action: 'cast', actor: 'Salomon', card: 'Path to Exile', speaker: 'rA:2', actor_is_speaker: true }),
    ];
    const tap = actorFix(plays[0], 'Faisan');
    expect(tap.map((c) => c.kind)).toEqual(['play', 'speaker']);
    const shown = applyCorrections({ plays, speakers: [], annotations: [] }, []).plays;
    expect(sameVoiceLines(shown, shown[0], 'Faisan')).toBe(2);
    const o = applyCorrections({ plays, speakers: original.speakers, annotations: [] }, [
      fix({ kind: 'play', target: 'q4', patch: { actor: 'Salomon' } }),
      ...tap.map((c) => fix(c)),
    ]);
    const by = Object.fromEntries(o.plays.map((p) => [p.id, p]));
    expect(by.q1).toMatchObject({ actor: 'Faisan', corrected: true });
    expect(by.q2).toMatchObject({ actor: 'Faisan', learned: true, corrected: false, needs_review: false });
    expect(by.q3.actor).toBe('Rulo');
    expect(by.q4.actor).toBe('Salomon');
    expect(o.speakerMap.get('rA:2')).toBe('Faisan');
  });

  it('one label holding two people: the decks keep Salomon\'s own cards with Salomon', () => {
    const plays = checkPlays(
      [
        play({ id: 'q1', action: 'cast', actor: 'Salomon', card: 'Misheard Thing', speaker: 'rA:2', actor_is_speaker: true }),
        play({ id: 'q2', action: 'cast', actor: 'Salomon', card: 'Path to Exile', speaker: 'rA:2', actor_is_speaker: true }),
        play({ id: 'q3', action: 'cast', actor: 'Salomon', card: 'Sol Ring', speaker: 'rA:2', actor_is_speaker: true }),
      ],
      deckIndex(input.players),
    );
    const shown = applyCorrections({ plays, speakers: [], annotations: [] }, []).plays;
    expect(sameVoiceLines(shown, shown[0], 'Faisan')).toBe(1);
    const o = applyCorrections({ plays, speakers: [], annotations: [] }, actorFix(plays[0], 'Faisan').map((c) => fix(c)));
    expect(o.plays.map((p) => p.actor)).toEqual(['Faisan', 'Salomon', 'Faisan']);
    // The holders survive the trip through the server.
    expect(sanitizePlays(plays, PLAYERS, null)[1].holders).toEqual(['Salomon']);
  });

  it('a fix of a line about someone else does not teach the voice', () => {
    expect(actorFix(play({ id: 'x', action: 'cast', speaker: 'rA:1', actor_is_speaker: false }), 'Rulo')).toHaveLength(1);
  });

  it('later fixes win per field; a cause fix changes who caused a log entry', () => {
    const o = applyCorrections(original, [
      fix({ kind: 'play', target: 'p4', patch: { result_owner: 'Rulo' } }),
      fix({ kind: 'play', target: 'p4', patch: { result_owner: 'Gabo' } }),
      fix({ kind: 'cause', target: 'e1', patch: { source_player: 'Gabo' } }),
    ]);
    expect(o.plays.find((p) => p.id === 'p4')!.result_owner).toBe('Gabo');
    expect(o.annotations[0]).toMatchObject({ source_player: 'Gabo', source_card: 'Bird', confidence: 1 });
  });

  it('validates what a phone sends: only players at the table, only lines and entries that exist', () => {
    const known = { playIds: new Set(['p1']), eventIds: new Set(['e1']) };
    expect(parseCorrection({ kind: 'play', target: 'p1', patch: { actor: 'faisan' } }, PLAYERS, known)).toEqual({
      kind: 'play',
      target: 'p1',
      patch: { actor: 'Faisan' },
    });
    expect(parseCorrection({ kind: 'play', target: 'p1', patch: { actor: 'Mallory' } }, PLAYERS, known)).toMatch(/table/);
    expect(parseCorrection({ kind: 'play', target: 'p9', patch: { actor: 'Gabo' } }, PLAYERS, known)).toMatch(/unknown line/);
    expect(parseCorrection({ kind: 'play', target: 'p1', patch: {} }, PLAYERS, known)).toMatch(/nothing/);
    expect(parseCorrection({ kind: 'add', patch: { action: 'cast' } }, PLAYERS, known)).toMatch(/needs a player or a card/);
    expect(parseCorrection({ kind: 'cause', target: 'e2', patch: { source_player: 'Gabo' } }, PLAYERS, known)).toMatch(/unknown log/);
    expect(parseCorrection({ kind: 'speaker', target: 'rA:2', patch: { player: 'Faisan' } }, PLAYERS, known)).toMatchObject({ patch: { player: 'Faisan' } });
    expect(parseCorrection({ kind: 'wipe' }, PLAYERS, known)).toMatch(/kind/);
  });

  it('publishes only quotes whose voice belongs to a player who approved', () => {
    const map = new Map<string, string | null>([['rA:0', 'Gabo'], ['rA:2', 'Faisan']]);
    const out = playQuotesForPublish(swanSongRaw, map, new Set(['Gabo']));
    expect(out.cleared).toBe(3);
    expect((out.plays[1] as Play).quote).toBe('respondo con heroic intervention');
    expect((out.plays[0] as Play).quote).toBeNull();
    expect((out.plays[0] as Play).actor).toBe('Salomon');
  });
});

describe('regeneration from the corrected version', () => {
  const corrected = applyCorrections(
    { plays: checkPlays(sanitizePlays(swanSongRaw, PLAYERS, START), deckIndex(input.players)), speakers: [], annotations: [] },
    [{ id: 'c1', kind: 'play', target: 'p4', patch: { result_owner: 'Gabo' }, created_by: 'u', created_at: '2026-12-19T00:00:00.000Z' }],
  ).plays;
  const narration = {
    headline: 'Rulo gana',
    paragraphs: [{ id: '0', text: 'Salomon se quedó con un pájaro.' }],
    moments: [{ id: '0', text: 'Swan Song' }],
    debates: [],
    plays: corrected,
  } as unknown as Narration;

  it('the roast is told the corrected lines, marked as fixed by a player, and that they win over the recap', () => {
    const msg = buildRoastUserMessage(narration, [], 'long', 'es', [{ player: 'Gabo', longestTurnSeconds: 610 }], 'savage');
    expect(msg).toContain('Faisan makes a token with Swan Song; the result goes to Gabo [fixed by a player]');
    expect(msg).toContain('Faisan counters with Swan Song → Heroic Intervention');
    expect(msg).toContain('longest turn 10 min 10 s');
    expect(roastSystemPrompt()).toMatch(/When the lines in "What happened" disagree with the recap or the key moments, the lines win/);
  });

  it('the recap rewrite is given the corrected lines too', () => {
    const msg = buildRewriteMessage(narration, [], 'es');
    expect(msg).toContain('the result goes to Gabo [fixed by a player]');
  });

  it('playLine says when the subject is unknown instead of guessing', () => {
    expect(playLine({ ...corrected[0], actor: null, corrected: false, needs_review: true })).toMatch(/^someone \(not sure who\) casts Path to Exile .*\[uncertain\]$/);
  });
});

describe('roast prompt', () => {
  it('three intensities, the top one is the default and clearly harsher', () => {
    expect(DEFAULT_ROAST_INTENSITY).toBe('savage');
    expect(roastSystemPrompt('savage')).toMatch(/harshest setting/);
    expect(roastSystemPrompt('savage')).toMatch(/Nobody gets a compliment/);
    expect(roastSystemPrompt('mild')).not.toMatch(/harshest/);
    expect(roastSystemPrompt('savage')).not.toBe(roastSystemPrompt('spicy'));
  });

  it('is built on comparison jokes, with the sarcastic retelling banned, at every intensity', () => {
    for (const level of ['mild', 'spicy', 'savage'] as const) {
      const p = roastSystemPrompt(level);
      expect(p).toMatch(/The unit of this roast is the comparison/);
      expect(p).toMatch(/polite houseguest/);
      expect(p).toMatch(/Bad: "a masterful board wipe/);
      expect(p).toMatch(/Never reuse their pictures/);
      expect(p).toMatch(/The comparison is your invention; the event never is/);
    }
    // The example must not name a real player: it could leak into somebody's match.
    expect(roastSystemPrompt('savage')).not.toMatch(/\bAri\b/);
  });

  it('keeps the hard limits at every intensity', () => {
    for (const level of ['mild', 'spicy', 'savage'] as const) {
      const p = roastSystemPrompt(level);
      expect(p).toMatch(/No profanity/);
      expect(p).toMatch(/Never quote anyone/);
      expect(p).toMatch(/No slurs/);
      expect(p).toMatch(/Never invent a play/);
    }
  });

  it('asks for verdicts and awards, and formats them as plain paragraphs', () => {
    expect(ROAST_SCHEMA.required).toEqual(['title', 'roast', 'verdicts', 'awards']);
    const r = parseRoast(
      JSON.stringify({
        title: 'Noche de pájaros',
        roast: ['Uno.', 'Dos.'],
        verdicts: [{ player: 'Faisan', verdict: 'Contrarrestó lo único que no era amenaza.' }],
        awards: [{ award: 'El Glaciar', player: 'Rulo', reason: 'Dos minutos para revelar un Sol Ring.' }],
      }),
    );
    expect(r).not.toBeNull();
    const text = formatRoast(r!, 'es');
    expect(text.split(/\n\s*\n/)).toEqual([
      'Noche de pájaros',
      'Uno.',
      'Dos.',
      'VEREDICTOS\nFaisan: Contrarrestó lo único que no era amenaza.',
      'PREMIOS DE LA NOCHE\nEl Glaciar — Rulo. Dos minutos para revelar un Sol Ring.',
    ]);
    expect(parseRoast('{"roast":"old shape"}')).toEqual({ title: '', roast: ['old shape'], verdicts: [], awards: [] });
    expect(parseRoast('{"roast":[]}')).toBeNull();
  });
});

describe('account deletion (R-D6) on the lines and the fixes', () => {
  const { FORMER_PLAYER, scrubPatch, scrubPlays } = require('@/services/recording/formerPlayer');
  it('names the deleted player "Former player" and drops the quotes in their voice', () => {
    const out = scrubPlays(swanSongRaw, 'Gabo', new Set(['rA:0'])) as Play[];
    expect(out[1]).toMatchObject({ actor: FORMER_PLAYER, quote: null });
    expect(out[0].target_players).toEqual([FORMER_PLAYER]);
    expect(out[2].quote).toBe('swan song a eso');
    expect(scrubPlays(swanSongRaw, 'Nobody', new Set())).toBe(swanSongRaw);
    expect(scrubPatch({ actor: 'gabo', card: 'X', player: 'Rulo' }, 'Gabo')).toEqual({ actor: FORMER_PLAYER, card: 'X', player: 'Rulo' });
  });
});
