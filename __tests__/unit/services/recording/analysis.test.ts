import {
  ANALYSIS_MODEL,
  MIN_CONFIDENCE,
  analysisToRecap,
  buildAnalysisRequest,
  parseAnalysis,
  systemPrompt,
} from '@/services/recording/analysis';
import type { RecapInput } from '@/services/recordings';
import { parseRecapPayload } from '@/services/recordings';

const input: RecapInput = {
  match: { id: 'm', createdAt: '2026-12-01T20:00:00.000Z', endedAt: '2026-12-01T21:00:00.000Z', status: 'completed' },
  result: { winner: 'Gabo', winCondition: 'combat', isDraw: false },
  players: [
    { participationId: 'p1', player: 'Gabo', deck: 'Tokens', commanders: ['Kambal'], colors: ['W', 'B'], decklist: ['Sol Ring'] },
    { participationId: 'p2', player: 'Ana', deck: 'Amoeba', commanders: ['Atraxa'], colors: ['G', 'W', 'U', 'B'], decklist: [] },
  ],
  events: [
    { id: 'e1', at: '2026-12-01T20:05:00.000Z', type: 'life_change', player: 'Ana', delta: -3, sourceCommander: null },
    { id: 'e2', at: '2026-12-01T20:06:00.000Z', type: 'turn_passed', player: 'Ana', delta: 0, sourceCommander: null },
  ],
};

const good = {
  speakers: [{ label: 'rA:0', player: 'Gabo', confidence: 0.9, evidence: 'casts Sol Ring' }],
  events: [
    { event_id: 'e1', attributed: true, source_player: 'Gabo', source_card: 'Kambal', damage_type: 'ability', confidence: 0.8, evidence_quote: 'you lose one' },
  ],
  headline: 'Gabo wins',
  narrative: 'One.\n\nTwo.',
  key_moments: ['Kambal drains'],
  rules_debates: [],
};

describe('analysis prompt and request', () => {
  it('uses the current Opus model and strict JSON output, with no key in the body', () => {
    const req = buildAnalysisRequest(input, [{ start: Date.parse('2026-12-01T20:04:50Z'), end: 0, speaker: 'rA:0', text: 'drain' }], 'en');
    expect(req.model).toBe(ANALYSIS_MODEL);
    expect(ANALYSIS_MODEL).toBe('claude-opus-5-5');
    expect(req.output_config.format.type).toBe('json_schema');
    expect(JSON.stringify(req)).not.toMatch(/sk-ant|x-api-key/);
    expect(req.messages[0].content).toContain('4:50  rA:0: drain');
    expect(req.messages[0].content).toContain('e1  life_change  Ana −3 life');
  });

  it('asks for game facts only: no emotions or identity from voices, no off-topic talk', () => {
    const p = systemPrompt('es');
    expect(p).toMatch(/Never describe or guess anyone's emotions/);
    expect(p).toMatch(/Ignore everything that is not about the game/);
    expect(p).toContain('Spanish');
  });
});

describe('parseAnalysis', () => {
  it('accepts output that fits the schema', () => {
    expect(parseAnalysis(JSON.stringify(good))).not.toBeNull();
  });

  it('rejects broken or wrong-shaped output', () => {
    expect(parseAnalysis('not json')).toBeNull();
    expect(parseAnalysis(JSON.stringify({ ...good, events: [{ ...good.events[0], damage_type: 'magic' }] }))).toBeNull();
    expect(parseAnalysis(JSON.stringify({ ...good, headline: 3 }))).toBeNull();
  });
});

describe('analysisToRecap', () => {
  it('keeps confident causes for real log entries only', () => {
    const a = parseAnalysis(
      JSON.stringify({
        ...good,
        events: [
          good.events[0],
          { ...good.events[0], event_id: 'e1', confidence: MIN_CONFIDENCE - 0.01 },
          { ...good.events[0], event_id: 'invented' },
          { ...good.events[0], event_id: 'e2' },
          { ...good.events[0], attributed: false, damage_type: 'unknown' },
        ],
      }),
    )!;
    const recap = analysisToRecap(a, input, ANALYSIS_MODEL);
    expect(recap.annotations).toHaveLength(1);
    expect(recap.annotations[0]).toMatchObject({ event_id: 'e1', source_player: 'Gabo', evidence_quote: 'you lose one' });
  });

  it('drops player names that are not in the match', () => {
    const a = parseAnalysis(JSON.stringify({ ...good, speakers: [{ ...good.speakers[0], player: 'Stranger' }] }))!;
    expect(analysisToRecap(a, input, ANALYSIS_MODEL).speakers[0].player).toBeNull();
  });

  it('what the phone sends passes the server validation unchanged', () => {
    const recap = analysisToRecap(parseAnalysis(JSON.stringify(good))!, input, ANALYSIS_MODEL);
    const parsed = parseRecapPayload(JSON.parse(JSON.stringify(recap)));
    expect(parsed).toEqual(recap);
  });

  it('the server refuses a recap without headline or narrative', () => {
    expect(typeof parseRecapPayload({ headline: '', narrative: 'x' })).toBe('string');
  });
});

describe('prompt rules (R-A6, R-A7)', () => {
  const { systemPrompt } = require('@/services/recording/analysis');
  const { ROAST_SYSTEM_PROMPT } = require('@/services/labs/roastPrompt');
  it('the recap prompt forbids quotation outside evidence and profanity', () => {
    const p = systemPrompt('English');
    expect(p).toMatch(/never quote anyone/i);
    expect(p).toMatch(/No profanity/);
  });
  it('the roast prompt forbids profanity and quotes', () => {
    expect(ROAST_SYSTEM_PROMPT).toMatch(/no profanity/i);
    expect(ROAST_SYSTEM_PROMPT).toMatch(/Never quote anyone/);
  });
});
