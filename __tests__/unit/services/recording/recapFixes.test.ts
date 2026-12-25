/** Fixing a recap without its recording: told in words, broken into lines, why it says so, published recaps. */
const mockRows = new Map<unknown, unknown[]>();
const mockDeleted: unknown[] = [];
jest.mock('@/services/db', () => {
  const chain = (rows: () => unknown[]) => {
    const q: any = { then: (ok: any, no: any) => Promise.resolve(rows()).then(ok, no) };
    for (const m of ['where', 'limit', 'innerJoin', 'leftJoin', 'orderBy', 'set', 'values', 'onConflictDoNothing']) q[m] = () => q;
    return q;
  };
  return {
    db: {
      select: () => ({ from: (t: unknown) => chain(() => mockRows.get(t) ?? []) }),
      delete: (t: unknown) => { mockDeleted.push(t); return chain(() => []); },
      update: () => chain(() => []),
      insert: () => chain(() => []),
      execute: async () => ({ rows: [{ id: 'e1' }] }),
    },
  };
});
jest.mock('@/services/matches', () => ({ canViewMatch: async () => true }));
jest.mock('@/services/recordings', () => ({ hasMatchTranscript: async () => false, transcriptForCheck: async () => [], getRecapInput: async () => ({ data: require('./beornMatch').beornInput }), deleteMatchTranscripts: jest.fn(), purgeExpiredTranscripts: jest.fn() }));
let stored: any = { available: true, plays: [], corrections: [] };
const mockStore = {
  loadPlays: jest.fn(async () => stored),
  insertCorrections: jest.fn(async (_m: string, by: string, fixes: any[]) => {
    const at = new Date(Date.UTC(2026, 11, 24, 0, 0, stored.corrections.length)).toISOString();
    stored = { ...stored, corrections: [...stored.corrections, ...fixes.map((f, i) => ({ ...f, id: `c${String(stored.corrections.length + i).padStart(3, '0')}`, created_by: by, created_at: at }))] };
    return true;
  }),
  deleteCorrections: jest.fn(async (_m: string, ids: string[]) => { stored = { ...stored, corrections: stored.corrections.filter((c: any) => !ids.includes(c.id)) }; }),
  saveDerivedPlays: jest.fn(async (_m: string, plays: any[]): Promise<'saved' | 'exists' | 'off'> => {
    if (stored.plays.length) return 'exists';
    stored = { ...stored, plays };
    return 'saved';
  }),
  rawPlays: async () => [], setRawPlays: jest.fn(), deleteTextEdits: jest.fn(),
};
jest.mock('@/services/recording/playsStore', () => new Proxy({}, { get: (_t, k) => (mockStore as any)[k] }));

import { matches, matchNarrations, matchRoasts, narrationApprovals, participations } from '@/db/schema';
import { REWRITE_SYSTEM_PROMPT, buildRewriteMessage, parseRewrite } from '@/services/labs/recapRewrite';
import {
  DERIVE_SYSTEM_PROMPT, TELL_SCHEMA, TELL_SYSTEM_PROMPT, buildDeriveMessage, buildTellMessage, isEmptyProposal, parseDerive, parseTell, proposalFixes, withFixes,
} from '@/services/labs/recapFixes';
import { correctNarration, getNarration, saveLinesFromRecap, undoNarrationCorrection, visibleParts } from '@/services/narration';
import { scrubPatch } from '@/services/recording/formerPlayer';
import { type Correction, type Play, applyCorrections, parseCorrections, playLine, sanitizePlays } from '@/services/recording/plays';
import { behindPart, groupStacks, stackOf, whyLine } from '@/services/recording/why';

import { MOMENTS, OWNER_WORDS, PARAGRAPHS, beornInput, beornLog, beornNarration, deriveAnswer, tellAnswer } from './beornMatch';

const label = (a: any) => [a.source_player, a.source_card].filter(Boolean).join(' · ');
const tell = (answer: unknown = tellAnswer, n = beornNarration()) => parseTell(JSON.stringify(answer), n, beornLog, beornInput, 'x')!;
const PLAYERS = ['Gabo', 'Faisan', 'Salomon', 'Rulo'];
const say = (plays: any[]) => plays.map((p) => playLine(p).replace(/ \[.*\]$/, ''));

describe('tell it what really happened', () => {
  it('the prompt has the words, who "I" is, the recap with part ids, the log and every deck', () => {
    const msg = buildTellMessage(beornNarration(), beornLog, beornInput, OWNER_WORDS, { talk: [], state: 'gone' }, 'en');
    for (const s of [OWNER_WORDS, '"yo" is Gabo', '[paragraph:1] Salomon answered', '[moment:1]', '[e1] Rulo −2', 'commander Beorn the Fierce', '# Current lines\nnone']) expect(msg).toContain(s);
    expect(TELL_SYSTEM_PROMPT).toMatch(/as they say it/);
    expect(TELL_SCHEMA.properties.lines.items.required).toEqual(expect.arrayContaining(['replaces', 'result_owner', 'responds_to']));
  });

  it('the owner\'s stack becomes six lines, three players, each answer under what it answers', () => {
    const fixes = proposalFixes(tell(), []);
    const known = { playIds: new Set<string>(), eventIds: new Set(['e1']) };
    const clean = parseCorrections(JSON.parse(JSON.stringify(fixes)), PLAYERS, known);
    expect(typeof clean).not.toBe('string');
    const { plays, annotations } = applyCorrections(
      { plays: [], speakers: [], annotations: beornNarration().annotations },
      (clean as any[]).map((c, i) => ({ ...c, id: `c${(i * 5 + 3) % 7}`, created_by: 'Gabo', created_at: 't' })), // database ids are random
    );
    expect(say(plays)).toEqual([
      'Salomon casts Path to Exile → Beorn the Fierce aimed at Gabo',
      'Gabo casts a hexproof spell → Beorn the Fierce',
      'Faisan counters with Swan Song → a hexproof spell aimed at Gabo',
      'Faisan makes a token with Swan Song; the result goes to Gabo',
      'Salomon resolves Path to Exile → Beorn the Fierce aimed at Gabo',
      'Gabo tutors with Path to Exile → a basic land',
    ]);
    expect(groupStacks(plays).map((g) => g.map((l) => l.depth))).toEqual([[0, 1, 2, 3, 1, 2]]);
    expect(plays.every((p) => p.corrected && !p.needs_review && p.fixed_by === 'Gabo')).toBe(true);
    expect(annotations[0]).toMatchObject({ source_player: 'Gabo', source_card: 'Swan Song' });
  });

  it('the player wins over the decks, but is warned; a blank is filled from the decks', () => {
    const [cast, blank] = tell({
      ...tellAnswer,
      lines: [{ ...tellAnswer.lines[0], actor: 'Rulo' }, { ...tellAnswer.lines[2], actor: null, responds_to: null }],
    }).lines;
    expect(cast).toMatchObject({ actor: 'Rulo', deck_says: ['Salomon'] });
    expect(blank).toMatchObject({ actor: 'Faisan' });
    expect(tell().lines.some((l) => l.deck_says)).toBe(false);
  });

  it('replaces and removes current lines, keeps the rest, and puts new lines where they belong', () => {
    const current = applyCorrections({ plays: parseDerive(JSON.stringify(deriveAnswer), beornInput)!, speakers: [], annotations: [] }, []).plays;
    const n = beornNarration({ plays: current });
    const answer = {
      ...tellAnswer,
      lines: tellAnswer.lines.map((l) => (l.id === 'n1' ? { ...l, replaces: 'r-n2' } : l.id === 'n3' ? { ...l, replaces: 'r-n3' } : l.id === 'n5' ? { ...l, replaces: 'r-n3' } : l)),
      remove: ['r-n4', 'r-n3', 'nope'],
    };
    const p = tell(answer, n);
    expect(p.lines.map((l) => l.replaces)).toEqual(['r-n2', null, 'r-n3', null, null, null]);
    expect(p.remove).toEqual(['r-n4']);
    const next = withFixes(n, beornLog, proposalFixes(p, current), label);
    expect(say(next.narration.plays)[0]).toBe('Gabo casts Beorn the Fierce');
    expect(next.narration.plays.map((x) => x.actor)).toEqual(['Gabo', 'Salomon', 'Gabo', 'Faisan', 'Faisan', 'Salomon', 'Gabo']);
    expect(next.narration.plays[3].was).toMatchObject({ card: 'Swan Song', actor: 'Faisan' });
    expect(next.log[0].cause).toBe('Gabo · Swan Song');
  });

  it('unreadable or empty answers save nothing; a dropped line takes its links with it', () => {
    expect(parseTell('nope', beornNarration(), [], beornInput, 'x')).toBeNull();
    expect(isEmptyProposal(tell({ lines: [], remove: [], causes: [{ event_id: 'other', source_player: 'Gabo', source_card: null }] }))).toBe(true);
    const p = tell();
    const fixes = proposalFixes({ ...p, lines: p.lines.filter((l) => l.id !== 'tx1') }, []);
    expect(fixes.find((f) => f.target === 'tx2')!.patch).toMatchObject({ responds_to: null, after: 'tx0' });
    expect(typeof parseCorrections(fixes, PLAYERS, { playIds: new Set(), eventIds: new Set(['e1']) })).not.toBe('string');
  });
});

describe('only the parts that contradict the fix change', () => {
  const next = withFixes(beornNarration(), beornLog, proposalFixes(tell(), []), label);

  it('the rewrite sees part ids and the confirmed lines, and only changed, known, visible parts come back', () => {
    const msg = buildRewriteMessage(next.narration, next.log, 'en');
    expect(msg).toContain('[moment:1] Salomon makes a 2/2 Bird');
    expect(msg).toContain('the result goes to Gabo [fixed by a player]');
    expect(REWRITE_SYSTEM_PROMPT).toMatch(/only the parts that contradict/);
    const fixes = parseRewrite(
      JSON.stringify({ changes: [
        { part: 'paragraph:0', text: PARAGRAPHS[0] },
        { part: '[paragraph:1]', text: 'New\n\ntext.' },
        { part: 'moment:1', text: '' },
        { part: 'paragraph:2', text: ' ' },
        { part: 'moment:9', text: 'x' },
      ] }),
      next.narration,
    );
    expect(fixes).toEqual([
      { kind: 'text', target: 'paragraph:1', patch: { text: 'New text.' } },
      { kind: 'text', target: 'moment:1', patch: { text: '' } },
    ]);
    const argued = { ...next.narration, debates: [{ id: '0', question: 'Q', outcome: 'O' }, { id: '1', question: 'Q1', outcome: 'O1' }] };
    expect(buildRewriteMessage(argued, [], 'en', 'debates')).toMatch(/\[0\] Question: Q The table agreed: O/);
    const debate = (id: string, over = {}) => ({ id, happened: true, question: 'Q', argued: '', outcome: 'O', ...over });
    expect(parseRewrite(JSON.stringify({ changes: [], debates: [debate('0'), debate('1', { happened: false }), debate('7', { question: 'x' })] }), argued)).toEqual([
      { kind: 'debate_delete', target: '1', patch: { follows: true } },
    ]);
    expect(parseRewrite('{"headline":"old shape"}', next.narration)).toBeNull();
  });

  it('validates text fixes: known parts, no emptied paragraph, no long quotes', () => {
    const known = { playIds: new Set<string>(), eventIds: new Set<string>(), partIds: new Set(['headline', 'paragraph:1', 'moment:0']) };
    const one = (target: string, text: unknown) => parseCorrections([{ kind: 'text', target, patch: { text } }], PLAYERS, known);
    expect(one('paragraph:7', 'x')).toMatch(/unknown part/);
    expect(one('paragraph:1', '')).toMatch(/required/);
    expect(one('moment:0', '')).toEqual([{ kind: 'text', target: 'moment:0', patch: { text: '' } }]);
    expect((one('headline', 'He said "I attack you with everything" and won') as any)[0].patch.text).toBe('He said […] and won');
    expect(parseCorrections([{ kind: 'add', target: 'tx1', patch: { actor: 'Gabo', responds_to: 'ghost' } }], PLAYERS, known)).toMatch(/another line/);
    expect(parseCorrections(Array(61).fill({}), PLAYERS, known)).toMatch(/at most/);
  });

  it('hiding still works by position on an edited recap, and the original is kept', () => {
    const base = { narrative: PARAGRAPHS.join('\n\n'), keyMoments: MOMENTS, rulesDebates: [] };
    const edits = new Map([['paragraph:1', { text: 'Fixed.', by: 'Gabo' }], ['moment:1', { text: '', by: 'Gabo' }]]);
    const v = visibleParts(base, [{ kind: 'paragraph', key: '0' }], edits);
    expect(v.paragraphs).toEqual([{ id: '1', text: 'Fixed.', original: PARAGRAPHS[1], edited_by: 'Gabo' }, { id: '2', text: PARAGRAPHS[2] }]);
    expect(v.moments.map((m) => m.id)).toEqual(['0']);
  });

  it('a deleted account\'s name leaves the edited text too', () => {
    expect(scrubPatch({ text: 'Gabo got the Bird.', card: 'Gabo\'s Bear' }, 'Gabo')).toEqual({ text: 'Former player got the Bird.', card: "Former player's Bear" });
  });
});

describe('break an older recap into lines', () => {
  const sure = { lines: deriveAnswer.lines.map((l) => ({ ...l, confidence: 0.9 })) };
  const plays = parseDerive(JSON.stringify(sure), beornInput)!;

  it('lines are marked as taken from the text, never surer than 80 %, and the decks overrule the prose', () => {
    expect(buildDeriveMessage(beornNarration(), beornLog, beornInput)).toContain('[paragraph:1]');
    expect(DERIVE_SYSTEM_PROMPT).toMatch(/Only what the text says/);
    expect(plays.every((p) => p.source === 'recap' && p.quote === null && p.confidence <= 0.8)).toBe(true);
    expect(plays[2]).toMatchObject({ action: 'counter', actor: 'Faisan', deck_fixed: true, part: 'paragraph:1' });
    // Who got the Bird is not in any deck: it asks.
    const bird = applyCorrections({ plays, speakers: [], annotations: [] }, []).plays[3];
    expect(bird).toMatchObject({ actor: 'Faisan', result_owner: 'Salomon', needs_review: true });
    expect(sanitizePlays(plays, PLAYERS, null)).toMatchObject([{ source: 'recap', part: 'paragraph:0' }, {}, {}, {}]);
    expect(parseDerive('{}', beornInput)).toBeNull();
  });
});

describe('why does it say this', () => {
  const line = (over: Partial<Play>): any => ({
    ...applyCorrections({ plays: sanitizePlays([{ id: 'p1', action: 'counter', actor: 'Salomon', card: 'Swan Song', confidence: 0.55, ...over }], PLAYERS, null), speakers: [], annotations: [] }, []).plays[0],
  });
  const n = beornNarration({ speakers: [{ label: 'v2', player: 'Salomon', confidence: 0.6, evidence: '' }] });
  const keys = (p: any, x = n) => whyLine(p, x).map((r) => r.key);

  it('says the quote and the voice, or that the recording is gone, or that it came from the text', () => {
    expect(whyLine(line({ quote: 'swan song a eso', speaker: 'v2', actor_is_speaker: true }), n)).toEqual([
      { key: 'heard', params: { quote: 'swan song a eso' } },
      { key: 'voiceOwn', params: { player: 'Salomon' } },
      { key: 'notSure', params: { percent: 55 } },
    ]);
    expect(keys(line({}))).toEqual(['gone', 'notSure']);
    expect(keys(line({}), { ...n, transcript_gone: false })[0]).toBe('noQuote');
    expect(keys(line({ source: 'recap' }))[0]).toBe('fromRecap');
  });

  it('says when the deck list decided it, and who fixed it', () => {
    const decided = whyLine(line({ actor: 'Faisan', deck_fixed: true, holders: ['Faisan'] }), n);
    expect(decided).toContainEqual({ key: 'deckDecided', params: { player: 'Faisan', card: 'Swan Song' } });
    const fixed = applyCorrections(
      { plays: [line({ holders: ['Faisan'] })], speakers: [], annotations: [] },
      [{ id: 'c1', kind: 'play', target: 'p1', patch: { actor: 'Faisan' }, created_by: 'Gabo', created_at: 't' }],
    ).plays[0];
    expect(keys(fixed)).toEqual(['fixedBy', 'gone', 'deckOnly']);
    expect(fixed.was).toMatchObject({ actor: 'Salomon' });
  });

  it('draws the stack from the links, or from the card a result came from; a loop does not hang it', () => {
    const p = (id: string, action: string, card: string, responds_to: string | null = null) => ({ id, action, card, responds_to });
    const plays = sanitizePlays([p('a', 'cast', 'Path to Exile'), p('b', 'cast', 'Heroic Intervention', 'a'), p('c', 'counter', 'Swan Song', 'b'), p('d', 'token', 'Swan Song'), p('e', 'resolve', 'Path to Exile'), p('f', 'cast', 'Sol Ring')], PLAYERS, null);
    expect(stackOf(plays, 'd').map((l) => [l.play.id, l.depth])).toEqual([['a', 0], ['b', 1], ['c', 2], ['d', 3], ['e', 1]]);
    expect(stackOf(plays, 'f')).toHaveLength(1);
    const loop = sanitizePlays([p('a', 'cast', 'X', 'b'), p('b', 'cast', 'Y', 'a')], PLAYERS, null);
    expect(groupStacks(loop).map((g) => g.length)).toEqual([1, 1]);
  });

  it('a paragraph shows the lines read from it or whose card it names, and the log causes', () => {
    const plays = applyCorrections({ plays: parseDerive(JSON.stringify(deriveAnswer), beornInput)!, speakers: [], annotations: [] }, []).plays;
    const why = behindPart('paragraph:1', PARAGRAPHS[1], beornNarration({ plays }));
    expect(why.groups.flat().map((l) => l.play.id)).toEqual(['r-n2', 'r-n3', 'r-n4']);
    expect(why.causes.map((c) => c.event_id)).toEqual(['e1']);
    expect(behindPart('paragraph:2', PARAGRAPHS[2], beornNarration({ plays })).groups).toEqual([]);
  });
});

describe('on the server, on a published recap and on a draft', () => {
  const row = (status: string) => ({
    id: 'n', matchId: 'm1', status, model: null, headline: 'Rulo outlasts the Bears', narrative: PARAGRAPHS.join('\n\n'), keyMoments: MOMENTS,
    rulesDebates: [], speakers: [], createdBy: 'u-gabo', createdAt: new Date('2026-12-10'), updatedAt: new Date('2026-12-10'),
  });
  const open = (status: string) => {
    stored = { available: true, plays: [], corrections: [] };
    mockDeleted.length = 0;
    mockRows.clear();
    mockRows.set(matches, [{ id: 'm1', createdBy: 'u-rulo', endedAt: new Date() }]);
    mockRows.set(matchNarrations, [row(status)]);
    mockRows.set(participations, [{ userId: 'u-gabo', name: 'Gabo' }, { userId: 'u-faisan', name: 'Faisan' }, { userId: null, name: 'Salomon' }, { userId: null, name: 'Rulo' }]);
    mockRows.set(matchRoasts, [{ length: 'short', content: 'old roast', model: null, createdAt: new Date('2026-12-11') }]);
  };
  const fixes = () => [
    ...proposalFixes(tell(), []),
    { kind: 'text', target: 'paragraph:1', patch: { text: 'Faisan countered it and Gabo got the Bird.' } },
    { kind: 'text', target: 'moment:1', patch: { text: '' } },
  ];

  it('published: the lines and the text change together, it stays published, says who edited it, and one undo restores it', async () => {
    open('published');
    const res: any = await correctNarration('u-gabo', 'm1', fixes());
    expect(res.data).toMatchObject({ status: 'published', me: 'Gabo', transcript_gone: true, edited: { by: 'Gabo' } });
    expect(res.data.plays).toHaveLength(6);
    expect(JSON.stringify(res.data)).not.toContain('u-gabo');
    expect(res.data.paragraphs[1]).toMatchObject({ text: 'Faisan countered it and Gabo got the Bird.', original: PARAGRAPHS[1] });
    expect(res.data.moments).toHaveLength(1);
    // Nothing dropped: the roast stays, marked older than the fix; the approvals are a record.
    expect(res.data.roast.content).toBe('old roast');
    expect(res.data.corrected_at > res.data.roast.created_at).toBe(true);
    expect(mockDeleted).toEqual([]);

    const back: any = await undoNarrationCorrection('u-gabo', 'm1');
    expect(back.data).toMatchObject({ edited: null, plays: [], narrative: PARAGRAPHS.join('\n\n'), key_moments: MOMENTS });
  });

  it('draft: new text starts the approvals again; a line fix takes back only the approval of the others it is about', async () => {
    open('draft');
    await correctNarration('u-gabo', 'm1', { kind: 'add', target: 'tx9', patch: { actor: 'Gabo', card: 'Sol Ring', action: 'cast' } });
    expect(mockDeleted).not.toContain(narrationApprovals);
    await correctNarration('u-gabo', 'm1', proposalFixes(tell(), [])); // Faisan countered it.
    expect(mockDeleted).toContain(narrationApprovals);
    mockDeleted.length = 0;
    await correctNarration('u-gabo', 'm1', { kind: 'text', target: 'headline', patch: { text: 'New' } });
    expect(mockDeleted).toContain(narrationApprovals);
    mockDeleted.length = 0;
    await undoNarrationCorrection('u-gabo', 'm1');
    expect(mockDeleted).toContain(narrationApprovals);
  });

  it('someone who did not play sees it but cannot change it; a bad fix stores nothing of the tap', async () => {
    open('published');
    expect(await correctNarration('u-stranger', 'm1', fixes())).toEqual({ forbidden: true });
    expect(await saveLinesFromRecap('u-stranger', 'm1', [{}])).toEqual({ forbidden: true });
    expect((await getNarration('u-stranger', 'm1')) as any).toMatchObject({ data: { can_review: false, me: null } });
    expect(await correctNarration('u-gabo', 'm1', [...fixes(), { kind: 'text', target: 'paragraph:9', patch: { text: 'x' } }])).toMatchObject({ invalid: expect.any(String) });
    expect(stored.corrections).toEqual([]);
  });

  it('lines from the recap are stored once, next to what players already told', async () => {
    open('published');
    await correctNarration('u-gabo', 'm1', proposalFixes(tell(), []));
    const plays = parseDerive(JSON.stringify(deriveAnswer), beornInput)!;
    const res: any = await saveLinesFromRecap('u-faisan', 'm1', plays);
    expect(res.data.plays).toHaveLength(10);
    const again: any = await saveLinesFromRecap('u-gabo', 'm1', plays.slice(0, 1));
    expect(again.data.plays).toHaveLength(10);
    stored = { ...stored, available: false };
    mockStore.saveDerivedPlays.mockResolvedValueOnce('off');
    expect(await saveLinesFromRecap('u-gabo', 'm1', plays)).toEqual({ unavailable: true });
  });
});
