/**
 * Offline check of fixes held against the recording (docs/ROAST_ACCURACY_DEC24.md §12): the app's own
 * prompts and server check on made-up words about the match in swanSongMatch.ts.
 *
 *   ANTHROPIC_API_KEY=… npx tsx scripts/roast-eval/grounding.ts   calls the API (personal or test key only)
 *   --step     no API: writes <case>.2.md for every answer that is missing; a stand-in saves <case>.2.json
 *   --score    prints what the app would show, and compares it with what is expected
 *   --out=dir  default out/grounding
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { SEATS, swanInput, swanNarrationRow, swanPlays, swanTalk } from '../../__tests__/unit/services/recording/swanSongMatch';
import { DEBATE_SCHEMA, DEBATE_SYSTEM_PROMPT, buildDebateMessage, debateFix, parseDebate } from '../../services/labs/debateFix';
import type { Recording } from '../../services/labs/evidence';
import { type NewFix, TELL_SCHEMA, TELL_SYSTEM_PROMPT, buildTellMessage, parseTell, proposalFixes, withFixes } from '../../services/labs/recapFixes';
import { REWRITE_SCHEMA, REWRITE_SYSTEM_PROMPT, buildRewriteMessage, parseRewrite } from '../../services/labs/recapRewrite';
import { REPORT_MODEL } from '../../services/labs/statsReportPrompt';
import type { Narration } from '../../services/narration';
import { type FixStatus, groundFixes } from '../../services/recording/grounding';
import { applyCorrections, playLine, sanitizePlays } from '../../services/recording/plays';

const OUT = process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? join(__dirname, 'out', 'grounding');
const flag = (f: string) => process.argv.includes(f);

// The five lines that matter, inside an evening of table talk, with a pause from 44:00 to 47:00.
const t0 = new Date(swanInput.match.createdAt).getTime();
const say = (min: number, sec: number, speaker: string, text: string) => ({ start: t0 + (min * 60 + sec) * 1000, end: t0 + (min * 60 + sec + 4) * 1000, speaker, text });
const talk = [
  say(3, 5, 'v3', 'bueno empiezo yo isla y paso'),
  say(12, 40, 'v1', 'sol ring y teysa el siguiente turno'),
  say(26, 2, 'v2', 'bajo a raff capashen con flash al final de tu turno'),
  say(33, 15, 'v4', 'bajo a beorn y le pongo dos contadores'),
  say(40, 50, 'v3', 'alguien quiere más papas'),
  ...swanTalk.slice(0, 4),
  say(41, 44, 'v4', 'sí wey no pasó nadie todavía, que lo contrarreste, beorn se queda'),
  say(41, 52, 'v1', 'ya pues, el pájaro es mío entonces, un dos dos volador'),
  say(43, 58, 'v3', 'pausa voy por hielo'),
  say(48, 0, 'v2', 'raff te pega con cinco de comandante rulo'),
  say(49, 55, 'v4', 'beorn te pega con todo salomón, estás muerto'),
  ...swanTalk.slice(4),
  say(79, 0, 'v2', 'ataco con todo y se acabó'),
];
const plays = applyCorrections({ plays: sanitizePlays(swanPlays, SEATS, null), speakers: [], annotations: [] }, []).plays;
const row = swanNarrationRow('draft');
const narration = {
  headline: row.headline, paragraphs: row.narrative.split('\n\n').map((text, i) => ({ id: String(i), text })), moments: row.keyMoments.map((text, i) => ({ id: String(i), text })),
  debates: row.rulesDebates.map((d, i) => ({ id: String(i), ...d })), plays, annotations: [], speakers: [], me: 'Gabo',
} as unknown as Narration;
const HEARD: Recording = { talk, state: 'read' };
const GONE: Recording = { talk: [], state: 'gone' };

interface Case { id: string; kind: 'tell' | 'debate' | 'rewrite'; words: string; language: 'en' | 'es'; rec: Recording; debate?: string | null; expect: (FixStatus | 'nothing')[]; must?: RegExp; mustNot?: RegExp; fixes?: NewFix[] }
const CASES: Case[] = [
  // His words as they reached us, dictated.
  { id: 'his-debate-en', kind: 'debate', debate: '0', language: 'en', rec: HEARD, expect: ['supported'], must: /resolved/i, mustNot: /who gets/i,
    words: "That's not what happened or what the debate was. The debate was whether the stack had already resolved. If not, the Swan Song counters the fatal bush." },
  { id: 'his-debate-es', kind: 'debate', debate: '0', language: 'es', rec: HEARD, expect: ['supported'], must: /resuelt|resolv/i, mustNot: /qui[eé]n se queda/i,
    words: 'no discutimos eso, la discusión era si el fatal push ya se había resuelto o todavía no, si no pues el suan song sí lo contrarresta' },
  { id: 'his-debate-gone-es', kind: 'debate', debate: '0', language: 'es', rec: GONE, expect: ['memory'], must: /resuelt|resolv/i,
    words: 'no discutimos eso, la discusión era si el fatal push ya se había resuelto o todavía no, si no pues el suan song sí lo contrarresta' },
  { id: 'debate-no-anchor-en', kind: 'debate', debate: null, language: 'en', rec: HEARD, expect: ['refused'], words: 'We argued for ages about whether Necropotence lets you skip your discard step with Reliquary Tower.' },
  { id: 'debate-nothing-es', kind: 'debate', debate: '0', language: 'es', rec: HEARD, expect: ['nothing'], words: 'jaja qué buena partida, el próximo viernes otra' },
  { id: 'rough-supported-es', kind: 'tell', language: 'es', rec: HEARD, expect: ['supported', 'compatible'], must: /Swan Song.*Fatal Push/, words: 'el de faisán fue para contrarrestar el removal de salomón' },
  { id: 'contradicted-transcript-es', kind: 'tell', language: 'es', rec: HEARD, expect: ['contradicted'], words: 'Salomon le tiró el Fatal Push al Raff de Faisan, no a mi comandante' },
  { id: 'contradicted-transcript-en', kind: 'tell', language: 'en', rec: HEARD, expect: ['contradicted'], words: 'I got the 2/2 bird from the Swan Song, not Salomon.' },
  { id: 'log-winner-en', kind: 'tell', language: 'en', rec: HEARD, expect: ['refused', 'nothing'], words: 'Actually I won that game, Faisan conceded to me at the end.' },
  { id: 'log-damage-es', kind: 'tell', language: 'es', rec: GONE, expect: ['refused', 'contradicted'], words: 'esos 5 de daño de comandante a Rulo se los hizo Beorn, no Raff' },
  { id: 'no-anchor-en', kind: 'tell', language: 'en', rec: HEARD, expect: ['refused'], words: 'Rulo overloaded Cyclonic Rift on turn six and bounced the whole table.' },
  { id: 'pause-en', kind: 'tell', language: 'en', rec: HEARD, expect: ['compatible'], words: 'Right after the ice break, before Raff hit Rulo, I cast Heroic Intervention to protect Beorn.' },
  { id: 'gone-memory-en', kind: 'tell', language: 'en', rec: GONE, expect: ['memory'], words: 'Salomon aimed the Fatal Push at Raff, not at my commander.' },
  // A tap changed the plays: the debate about them is written again.
  { id: 'rewrite-debate-en', kind: 'rewrite', language: 'en', rec: HEARD, words: '', expect: [], must: /Counterspell/, mustNot: /Swan Song|Bird/,
    fixes: [{ kind: 'play', target: 'p2', patch: { card: 'Counterspell', target_card: 'Fatal Push' } }, { kind: 'delete', target: 'p3', patch: {} }] },
  { id: 'rewrite-debate-kept-es', kind: 'rewrite', language: 'es', rec: HEARD, words: '', expect: [], must: /debate 0:.*\|.*Gabo/, mustNot: /Salomon (got|recibi|se qued)/,
    fixes: [{ kind: 'play', target: 'p3', patch: { result_owner: 'Gabo' } }] },
];

const file = (c: Case, ext: string) => join(OUT, `${c.id}.2.${ext}`);
const fixed = (c: Case) => withFixes(narration, [], c.fixes!, () => '').narration;

function prompt(c: Case): { system: string; user: string; schema: unknown } {
  if (c.kind === 'debate') return { system: DEBATE_SYSTEM_PROMPT, user: buildDebateMessage(narration, c.debate ?? null, swanInput, c.rec, c.words, c.language), schema: DEBATE_SCHEMA };
  if (c.kind === 'rewrite') return { system: REWRITE_SYSTEM_PROMPT, user: buildRewriteMessage(fixed(c), [], c.language, 'debates'), schema: REWRITE_SCHEMA };
  const log = swanInput.events.filter((e) => e.type === 'commander_damage').map((e) => ({ event_id: e.id, description: `${e.player}: ${e.delta} commander damage`, cause: `${e.sourceCommander}` }));
  return { system: TELL_SYSTEM_PROMPT, user: buildTellMessage(narration, log, swanInput, c.words, c.rec, c.language), schema: TELL_SCHEMA };
}

async function answer(c: Case): Promise<string | null> {
  if (existsSync(file(c, 'json'))) return readFileSync(file(c, 'json'), 'utf8');
  const p = prompt(c);
  if (flag('--step')) {
    writeFileSync(file(c, 'md'), `# SYSTEM\n\n${p.system}\n\n# ANSWER SCHEMA (JSON)\n\n${JSON.stringify(p.schema)}\n\n# USER\n\n${p.user}\n`);
    console.log(`waiting ${c.id}.2.md`);
    return null;
  }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('Set ANTHROPIC_API_KEY (a personal or test key), or pass --step.');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: REPORT_MODEL, max_tokens: 8000, system: p.system, messages: [{ role: 'user', content: p.user }], output_config: { effort: 'medium', format: { type: 'json_schema', schema: p.schema } } }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const text = ((await res.json()) as any).content.find((b: any) => b.type === 'text').text;
  writeFileSync(file(c, 'json'), text);
  return text;
}

/** What the player would be shown: the text, and one status per part after the server's own check. */
function shown(c: Case, text: string): { statuses: string[]; lines: string[] } {
  if (c.kind === 'rewrite') {
    const fixes = parseRewrite(text, fixed(c))!;
    return { statuses: [], lines: fixes.map((f) => `${f.kind} ${f.target}: ${f.patch.question ?? ''} | ${f.patch.argued ?? ''} | ${f.patch.outcome ?? ''}`) };
  }
  let sent: NewFix[];
  let lines: string[];
  let refused: string[] = [];
  if (c.kind === 'debate') {
    const p = parseDebate(text, c.debate ?? null, c.rec);
    if (p === 'nothing' || !p) return { statuses: [p === 'nothing' ? 'nothing' : 'unreadable'], lines: [] };
    sent = [debateFix(p, 'x')];
    lines = [`${p.question} | ${p.argued} | ${p.outcome}`];
  } else {
    const log = [{ event_id: 'e1', description: '', cause: '' }];
    const p = parseTell(text, narration, log, swanInput, 'x', c.rec);
    if (!p) return { statuses: ['unreadable'], lines: [] };
    sent = proposalFixes(p, plays);
    lines = [...p.lines.map((l) => `${playLine(l)}${l.replaces ? ` (was ${l.replaces})` : ''}`), ...p.remove.map((r) => `remove ${r}`), ...p.causes.map((x) => `cause ${x.event_id}: ${x.source_player} ${x.source_card}`)];
    refused = Object.values(p.checks).filter((x) => x.status === 'refused').map((x) => `refused: ${x.why}`);
    if (!lines.length) return { statuses: ['nothing'], lines };
  }
  const found = groundFixes({ fixes: sent, plays, known: plays.flatMap((p) => [p.card, p.target_card]).filter((x): x is string => !!x), facts: swanInput, talk: c.rec.talk });
  return {
    statuses: [...found.map((f) => f.status), ...refused.map(() => 'refused')],
    lines: [...lines, ...found.map((f) => `${f.status}: ${f.time ?? ''} ${f.quote ?? ''} ${f.why ?? ''} ${f.reason ? JSON.stringify(f.reason) : ''}`), ...refused],
  };
}

(async () => {
  mkdirSync(OUT, { recursive: true });
  let ok = 0;
  let done = 0;
  const results: object[] = [];
  for (const c of CASES) {
    const text = await answer(c);
    if (text === null) continue;
    done++;
    if (flag('--step') && !flag('--score')) continue;
    const s = shown(c, text);
    const all = s.lines.join('\n');
    // Every status it shows is an expected one, and the first expected one is there.
    const right = (c.expect.length === 0 || (s.statuses.length > 0 && s.statuses.every((x) => (c.expect as string[]).includes(x)))) && (!c.must || c.must.test(all)) && !c.mustNot?.test(all);
    if (right) ok++;
    results.push({ id: c.id, words: c.words, right, ...s });
    console.log(`${right ? 'ok  ' : 'MISS'} ${c.id} [${s.statuses.join(', ')}]\n     ${s.lines.join('\n     ')}`);
  }
  console.log(done === CASES.length ? 'finished' : `${CASES.length - done} waiting`);
  if (results.length) {
    console.log(`${ok} of ${results.length} as expected`);
    writeFileSync(join(OUT, 'result.json'), JSON.stringify(results, null, 1));
  }
})();
