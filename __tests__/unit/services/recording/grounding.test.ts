/** Fixes held against the recording, the log and the decks; debates players fix (docs/ROAST_ACCURACY_DEC24.md §12). */
const mockRows = new Map<unknown, unknown[]>();
const mockDeleted: unknown[] = [];
const mockSet: any[] = [];
jest.mock('@/services/db', () => {
  const chain = (rows: () => unknown[], table?: unknown) => {
    const q: any = { then: (ok: any, no: any) => Promise.resolve(rows()).then(ok, no) };
    for (const m of ['where', 'limit', 'innerJoin', 'leftJoin', 'orderBy', 'values', 'onConflictDoNothing']) q[m] = () => q;
    q.set = (v: any) => {
      mockSet.push(v);
      const old = mockRows.get(table)?.[0];
      if (old) mockRows.set(table, [{ ...(old as object), ...v }]);
      return q;
    };
    return q;
  };
  return {
    db: {
      select: () => ({ from: (t: unknown) => chain(() => mockRows.get(t) ?? []) }),
      delete: (t: unknown) => { mockDeleted.push(t); return chain(() => []); },
      update: (t: unknown) => chain(() => [], t),
      insert: () => chain(() => []),
      execute: async () => ({ rows: [{ id: 'e1' }, { id: 'e2' }] }),
    },
  };
});
jest.mock('@/services/matches', () => ({ canViewMatch: async () => true }));
let mockTalk: any[] = [];
let mockInput: any;
jest.mock('@/services/recordings', () => ({
  hasMatchTranscript: async () => mockTalk.length > 0, transcriptForCheck: async () => mockTalk, getRecapInput: async () => ({ data: mockInput }),
  deleteMatchTranscripts: jest.fn(), purgeExpiredTranscripts: jest.fn(),
}));
let stored: any;
let clock = 0;
const mockStore: any = {
  loadPlays: async () => stored,
  insertCorrections: async (_m: string, by: string, fixes: any[]) => {
    const at = new Date(Date.now() - 60_000 + clock++).toISOString();
    stored = { ...stored, corrections: [...stored.corrections, ...fixes.map((f, i) => ({ ...f, id: `c${clock}-${i}`, created_by: by, created_at: at }))] };
    return true;
  },
  deleteCorrections: async (_m: string, ids: string[]) => { stored = { ...stored, corrections: stored.corrections.filter((c: any) => !ids.includes(c.id)) }; },
  setCorrectionPatch: async (_m: string, id: string, patch: any) => { stored = { ...stored, corrections: stored.corrections.map((c: any) => (c.id === id ? { ...c, patch } : c)) }; },
  rawPlays: async () => [], setRawPlays: jest.fn(), deleteTextEdits: jest.fn(),
};
jest.mock('@/services/recording/playsStore', () => new Proxy({}, { get: (_t, k) => mockStore[k] }));

import { matches, matchNarrations, narrationApprovals, participations } from '@/db/schema';
import { DEBATE_SYSTEM_PROMPT, buildDebateMessage, debateFix, parseDebate } from '@/services/labs/debateFix';
import { type Recording, readCheck } from '@/services/labs/evidence';
import { buildTellMessage, parseTell, proposalFixes } from '@/services/labs/recapFixes';
import { checkFixes, correctNarration, getNarration, saveRulings, undoNarrationCorrection } from '@/services/narration';
import { scrubPatch } from '@/services/recording/formerPlayer';
import { clockAt, findMention, findQuote } from '@/services/recording/grounding';
import { sanitizePlays } from '@/services/recording/plays';
import { conceptsIn } from '@/services/rulesCheck/concepts';

import { SEATS, swanInput, swanNarrationRow, swanPlays, swanTalk } from './swanSongMatch';

const heard: Recording = { talk: swanTalk, state: 'read' };
const gone: Recording = { talk: [], state: 'gone' };
const open = (status = 'draft', talk: any[] = swanTalk) => {
  mockTalk = talk;
  mockInput = swanInput;
  mockSet.length = mockDeleted.length = 0;
  stored = { available: true, plays: sanitizePlays(swanPlays, SEATS, null), corrections: [] };
  mockRows.clear();
  mockRows.set(matches, [{ id: 'm1', createdBy: 'u-gabo', endedAt: new Date() }]);
  mockRows.set(matchNarrations, [swanNarrationRow(status)]);
  mockRows.set(participations, SEATS.map((name) => ({ userId: name === 'Rulo' ? null : `u-${name.toLowerCase()}`, name })));
};
const send = (fixes: any, opts: object = { asks: true }, by = 'u-gabo') => correctNarration(by, 'm1', fixes, opts) as Promise<any>;
const play = (target: string, patch: object, check?: object) => ({ kind: 'play', target, patch, ...(check ? { check } : {}) });
const add = (patch: object, check?: object) => ({ kind: 'add', target: 'tx1', patch: { action: 'cast', ...patch }, ...(check ? { check } : {}) });

describe('finding it in the transcript', () => {
  it('finds a copied quote, over two lines too, and a card spelled as it sounded; nothing for made-up words', () => {
    expect(findQuote('ya se había resuelto, no puedes', swanTalk)?.start).toBe(swanTalk[2].start);
    expect(findQuote('le tiro fatal push a tu comandante respondo con suan song', swanTalk)).toBeTruthy();
    expect(findQuote('I cast Cyclonic Rift overloaded', swanTalk)).toBeNull();
    expect(findQuote('no', swanTalk)).toBeNull();
    expect(findMention('Swan Song', swanTalk)?.text).toMatch(/suan song/);
    expect(findMention('Cyclonic Rift', swanTalk)).toBeNull();
    expect(clockAt(swanTalk[0].start, swanInput.match.createdAt)).toBe('41:10');
  });

  it('without the transcript nothing can claim to have been heard; the log still contradicts', () => {
    expect(readCheck({ status: 'supported', quote: 'x y', why: '' }, gone)).toEqual({ status: 'memory' });
    expect(readCheck({ status: 'contradicted', quote: null, why: 'The log has 12.' }, gone)).toEqual({ status: 'contradicted', why: 'The log has 12.' });
    expect(readCheck({ status: 'memory', quote: null, why: '' }, heard)).toMatchObject({ status: 'compatible' });
    expect(readCheck('yes', heard)).toBeNull();
  });
});

describe('a fix while the recording is there', () => {
  it('supported: stored as heard, with the time of the transcript and not one of its words', async () => {
    open();
    const fix = play('p2', { target_card: 'Fatal Push' }, { status: 'supported', quote: 'respondo con suan song', why: '' });
    expect(((await checkFixes('u-gabo', 'm1', [fix])) as any).checks[0]).toMatchObject({ status: 'supported', time: '41:16', quote: expect.stringContaining('suan song') });
    expect(stored.corrections).toEqual([]);
    const res = await send([fix]);
    expect(stored.corrections[0].patch).toEqual({ target_card: 'Fatal Push', basis: 'heard', heard_at: swanTalk[1].start });
    expect(JSON.stringify(stored.corrections)).not.toMatch(/suan/);
    expect(res.data.plays.find((p: any) => p.id === 'p2')).toMatchObject({ basis: 'heard', fixed_by: 'Gabo' });
  });

  it('a quote that is not in the transcript does not count as heard', async () => {
    open();
    await send([play('p2', { target_card: 'Fatal Push' }, { status: 'supported', quote: 'we all agreed it was countered', why: '' })]);
    expect(stored.corrections[0].patch.basis).toBe('fits');
  });

  it('contradicted by the transcript: nothing is stored until the player insists, and then it says so', async () => {
    open();
    const fix = play('p1', { target_card: 'Sol Ring' }, { status: 'contradicted', quote: 'le tiro fatal push a tu comandante', why: 'Se oye que fue al comandante.' });
    expect(await send([fix])).toEqual({ needs_insist: [expect.objectContaining({ status: 'contradicted', time: '41:10', why: 'Se oye que fue al comandante.' })] });
    expect(stored.corrections).toEqual([]);
    const res = await send([fix], { asks: true, insist: true });
    expect(res.data.plays.find((p: any) => p.id === 'p1')).toMatchObject({ basis: 'insisted', fixed_by: 'Gabo' });
  });

  it('contradicted by the log: whose commander it was and who won are refused, also when insisting', async () => {
    open();
    const cause = { kind: 'cause', target: 'e1', patch: { source_card: 'Blood Artist' } };
    expect(await send([cause], { insist: true })).toEqual({ needs_insist: [{ status: 'refused', reason: { key: 'logCommander', params: { card: "Raff Capashen, Ship's Mage" } } }] });
    expect(await send([add({ action: 'concede', actor: 'Faisan' })], { insist: true })).toMatchObject({ needs_insist: [{ status: 'refused', reason: { key: 'winner' } }] });
    // Out of the game since 50:00, heard at 55:00.
    const late = add({ actor: 'Salomon', card: 'Blood Artist' }, { status: 'supported', quote: swanTalk[4].text, why: '' });
    expect(await send([late])).toMatchObject({ needs_insist: [{ status: 'contradicted', reason: { key: 'wasOut', params: { player: 'Salomon', time: '50:00' } } }] });
    expect(stored.corrections).toEqual([]);
  });

  it('no anchor: refused by the reader stays refused; a card nobody mentions needs insisting', async () => {
    open();
    const refused = add({ actor: 'Gabo', card: 'Heroic Intervention' }, { status: 'refused', quote: null, why: 'Nobody plays it in this game.' });
    expect(await send([refused], { insist: true })).toEqual({ needs_insist: [{ status: 'refused', why: 'Nobody plays it in this game.' }] });
    expect(await send([add({ actor: 'Gabo', card: 'Heroic Intervention' })])).toMatchObject({ needs_insist: [{ status: 'contradicted', reason: { key: 'notHeard' } }] });
    expect(await send([add({ actor: 'Faisan', card: 'Fatal Push' })])).toMatchObject({ needs_insist: [{ reason: { key: 'deck', params: { card: 'Fatal Push', players: 'Salomon' } } }] });
    expect(await send([add({ actor: 'Gabo', card: 'Black Lotus' })])).toMatchObject({ needs_insist: [{ reason: { key: 'noDeck' } }] });
    expect(stored.corrections).toEqual([]);
  });

  it('an app version that cannot ask stores it, marked', async () => {
    open();
    await send([add({ actor: 'Gabo', card: 'Heroic Intervention' })], {});
    expect(stored.corrections[0].patch.basis).toBe('insisted');
  });

  it('the prompt has the transcript and the log on one clock; a refused part is not among the fixes', () => {
    const n: any = { headline: 'h', paragraphs: [], moments: [], plays: [], annotations: [], debates: [], me: 'Gabo' };
    const msg = buildTellMessage(n, [], swanInput, 'fue al comandante', heard, 'es');
    expect(msg).toMatch(/41:16 {2}v2: .*suan song/);
    expect(msg).toMatch(/50:00 {2}e2 {2}player_died/);
    expect(msg).toContain('"why" in Spanish');
    const line = (id: string, status: string) => ({ id, actor: 'Gabo', action: 'cast', card: 'Heroic Intervention', target_card: null, target_players: [], result_owner: null, responds_to: null, replaces: null, check: { status, quote: null, why: 'w' } });
    const p = parseTell(JSON.stringify({ lines: [line('n1', 'refused'), line('n2', 'compatible')], remove: [], causes: [] }), n, [], swanInput, 'x', heard)!;
    expect(proposalFixes(p, [])).toEqual([expect.objectContaining({ target: 'tx1', check: { status: 'compatible', why: 'w' } })]);
  });
});

describe('after the recording is gone', () => {
  it('is stored as from memory; the decks and the log still speak', async () => {
    open('published', []);
    const res = await send([play('p2', { target_card: 'Fatal Push' }, { status: 'supported', quote: 'respondo con suan song', why: '' })]);
    expect(res.data.plays.find((p: any) => p.id === 'p2').basis).toBe('memory');
    expect(await send([play('p1', { actor: 'Rulo' })])).toMatchObject({ needs_insist: [{ status: 'contradicted', reason: { key: 'deck' } }] });
  });
});

const WORDS = 'La discusión era si el fatal bush ya se había resuelto o seguía en el stack, porque si no se había resuelto el swansong sí lo contrarresta';
const ANSWER = {
  understood: true,
  question: 'Salomon lanza Fatal Push al comandante de Gabo y Faisan responde con Swan Song: ¿Fatal Push ya se había resuelto o seguía en el stack y se podía contrarrestar?',
  argued: 'Salomon: ya se había resuelto. Faisan: seguía en el stack.',
  outcome: 'Decidieron que seguía en el stack y Swan Song lo contrarrestó.',
  check: { status: 'supported', quote: 'ya se había resuelto, no puedes', why: '' },
};
const ruling = { verdict: 'table_right', should: 'Se contrarrestó.', explanation: 'x', rules: ['117.4'], cards: ['Swan Song'], confidence: 0.9, edition: '2026-11-06' };

describe('a debate that was not what they argued', () => {
  it('his case: told in words, confirmed, stored over the old one, then checked; undo brings the old one back', async () => {
    open();
    const before: any = ((await getNarration('u-gabo', 'm1')) as any).data;
    const msg = buildDebateMessage(before, '0', swanInput, heard, WORDS, 'es');
    for (const s of [WORDS, 'The debate as the recap has it', before.debates[0].question, '"yo" is Gabo', 'suan song']) expect(msg).toContain(s);
    expect(DEBATE_SYSTEM_PROMPT).toMatch(/had it resolved already/);
    const p = parseDebate(JSON.stringify(ANSWER), '0', heard) as any;
    const saved = await send([debateFix(p, 'x')]);
    expect(saved.data.debates[0]).toMatchObject({ id: '0', question: ANSWER.question, edited_by: 'Gabo', basis: 'heard', original: { question: before.debates[0].question }, can_undo: true });
    // The old verdict answered the old question.
    expect(before.debates[0].ruling).toBeTruthy();
    expect(saved.data.debates[0].ruling).toBeUndefined();
    expect(saved.data.debates[0].fix_id).toBeUndefined();
    expect(mockDeleted).toContain(narrationApprovals);

    expect(conceptsIn(`${ANSWER.question} ${ANSWER.argued}`)).toEqual(expect.arrayContaining(['priority_stack', 'already_resolved']));
    expect(await saveRulings('u-gabo', 'm1', [{ id: '0', question: before.debates[0].question, ruling }])).toHaveProperty('invalid');
    const checked: any = await saveRulings('u-gabo', 'm1', [{ id: '0', question: ANSWER.question, ruling }]);
    expect(checked.data.debates[0].ruling).toMatchObject({ verdict: 'table_right', rules: ['117.4'] });
    // Kept with the fix: the recap's own row is untouched.
    expect(mockSet.some((v) => v.rulesDebates)).toBe(false);

    const back: any = await undoNarrationCorrection('u-gabo', 'm1', '0');
    expect(back.data.debates[0]).toMatchObject({ question: before.debates[0].question, ruling: before.debates[0].ruling });
    expect(back.data.debates[0].original).toBeUndefined();
  });

  it('timing words lead to the stack and priority rules, in both languages; counters on a creature do not', () => {
    for (const s of ['Was it still on the stack or had it already resolved?', '¿El hechizo ya se había resuelto o seguía en la pila?', 'Can you respond after it resolved?', '¿Ya era muy tarde para contrarrestarlo?']) {
      expect([s, conceptsIn(s)]).toEqual([s, expect.arrayContaining(['already_resolved'])]);
    }
    expect(conceptsIn('How many +1/+1 counters does it get?')).not.toContain('already_resolved');
  });

  it('a fixed play drops the ruling of the debates about it, and only those; a later check counts again', async () => {
    open();
    let d: any = (await send([play('p2', { target_card: 'Fatal Push' })])).data.debates;
    expect(d.map((x: any) => [!!x.stale, !!x.ruling])).toEqual([[true, false], [false, true]]);
    d = ((await saveRulings('u-gabo', 'm1', [{ id: '0', question: d[0].question, ruling }])) as any).data.debates;
    expect(d[0]).toMatchObject({ ruling: { verdict: 'table_right' } });
    expect(d[0].stale).toBeUndefined();
  });

  it('a debate written again with the plays it follows is not stale, and says it followed', async () => {
    open();
    const res = await send([play('p2', { target_card: 'Fatal Push' }), { kind: 'debate', target: '0', patch: { question: 'q', argued: '', outcome: 'o', follows: true } }]);
    expect(res.data.debates[0]).toMatchObject({ question: 'q', follows: true, edited_by: 'Gabo' });
    expect(res.data.debates[0].stale).toBeUndefined();
    expect(res.data.debates[0].argued).toBeUndefined();
  });

  it('one undo takes back the fix and the debate the app updated after it', async () => {
    const fixAndFollow = async () => {
      open();
      await send([play('p1', { confidence: 1, actor: 'Salomon' })]);
      await send([play('p2', { target_card: 'Fatal Push' })]);
      await send([{ kind: 'debate', target: '0', patch: { question: 'q', outcome: 'o', follows: true } }]);
    };
    for (const target of [undefined, 'p2']) {
      await fixAndFollow();
      const back: any = await undoNarrationCorrection('u-gabo', 'm1', target);
      expect(stored.corrections.map((c: any) => c.target)).toEqual(['p1']);
      expect(back.data.debates[0].question).not.toBe('q');
    }
    // Taking back only the debate leaves the play fixed, and the debate asks to be checked.
    await fixAndFollow();
    expect(((await undoNarrationCorrection('u-gabo', 'm1', '0')) as any).data.debates[0].stale).toBe(true);
  });

  it('a debate that never happened goes, everyone sees who took it out, and it can come back; a missed one is added', async () => {
    open();
    const res = await send([{ kind: 'debate_delete', target: '0', patch: {} }]);
    expect(res.data.debates.map((d: any) => d.id)).toEqual(['1']);
    expect(res.data.removed).toEqual([expect.objectContaining({ id: '0', kind: 'debate', by: 'Gabo', can_undo: true })]);
    expect(((await undoNarrationCorrection('u-gabo', 'm1', '0')) as any).data.debates).toHaveLength(2);
    const added = await send([debateFix(parseDebate(JSON.stringify(ANSWER), null, heard) as any, 'abc')]);
    expect(added.data.debates.at(-1)).toMatchObject({ id: 'dabc', added: true, edited_by: 'Gabo' });
    expect(await send([{ kind: 'debate', target: '9', patch: { question: 'q', outcome: 'o' } }])).toEqual({ invalid: 'unknown debate' });
  });

  it('words with no rules question, a broken answer, and a deleted account', () => {
    expect(parseDebate(JSON.stringify({ understood: false, question: '', argued: '', outcome: '' }), '0', heard)).toBe('nothing');
    expect(parseDebate('{"question":"q"}', '0', heard)).toBeNull();
    expect(JSON.stringify(scrubPatch({ question: 'Does Gabo win?', outcome: 'Gabo: yes', ruling: { ...ruling, should: 'Gabo wins.' } }, 'Gabo'))).not.toMatch(/Gabo/);
  });
});

describe('a fix to someone else\'s play', () => {
  it('shows who changed it; that player can take it back, the others cannot', async () => {
    open();
    await send([play('p2', { target_card: 'Fatal Push' })]);
    const seenBy = async (u: string) => ((await getNarration(u, 'm1')) as any).data.plays.find((p: any) => p.id === 'p2');
    expect(await seenBy('u-faisan')).toMatchObject({ fixed_by: 'Gabo', can_undo: true });
    expect(await seenBy('u-salomon')).toMatchObject({ fixed_by: 'Gabo', can_undo: false });
    expect(await undoNarrationCorrection('u-salomon', 'm1', 'p2')).toEqual({ forbidden: true });
    const back: any = await undoNarrationCorrection('u-faisan', 'm1', 'p2');
    expect(back.data.plays.find((p: any) => p.id === 'p2')).toMatchObject({ corrected: false });
  });

  it('a deleted play is listed with who deleted it, and its player can put it back', async () => {
    open();
    await send([{ kind: 'delete', target: 'p2', patch: {} }]);
    const mine: any = ((await getNarration('u-faisan', 'm1')) as any).data;
    expect(mine.removed).toEqual([{ id: 'p2', kind: 'play', play: { actor: 'Faisan', action: 'counter', card: 'Swan Song' }, by: 'Gabo', can_undo: true }]);
    expect(((await undoNarrationCorrection('u-faisan', 'm1', 'p2')) as any).data.plays).toHaveLength(3);
  });
});
