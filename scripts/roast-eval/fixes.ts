/**
 * Offline check of the ways to fix a recap without its recording (docs/ROAST_ACCURACY_DEC24.md §9):
 * the app's own prompts and code on the owner's example and on fixture recaps with their errors.
 *
 *   ANTHROPIC_API_KEY=… npx tsx scripts/roast-eval/fixes.ts   calls the API (personal or test key only)
 *   --dump      out/fixes/<case>.<tell|derive>.md    hand it to a stand-in, save <case>.<step>.json
 *   --rewrite   reads the answers → out/fixes/<case>.rewrite.md, then save <case>.rewrite.json
 *   --score     prints the lines and the changed text as the app would store them
 *   --roast     out/fixes/roast/<fixture>.<before|broken|told>.md: the roast input of an older recap as it
 *               is, with only the lines read from its text, and with what the players told it
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { OWNER_WORDS, beornInput, beornLog, beornNarration } from '../../__tests__/unit/services/recording/beornMatch';
import {
  DERIVE_SCHEMA, DERIVE_SYSTEM_PROMPT, type NewFix, TELL_SCHEMA, TELL_SYSTEM_PROMPT, buildDeriveMessage, buildTellMessage, parseDerive, parseTell, proposalFixes, withFixes,
} from '../../services/labs/recapFixes';
import { REWRITE_SCHEMA, REWRITE_SYSTEM_PROMPT, buildRewriteMessage, parseRewrite } from '../../services/labs/recapRewrite';
import { buildRoastUserMessage, roastSystemPrompt } from '../../services/labs/roastPrompt';
import { REPORT_MODEL } from '../../services/labs/statsReportPrompt';
import type { Narration } from '../../services/narration';
import { applyCorrections, playLine } from '../../services/recording/plays';
import type { RecapInput } from '../../services/recordings';
import { groupStacks } from '../../services/recording/why';
import { correctedPlays, loadFixtures, seatsOf } from './lib';

const OUT = join(__dirname, 'out', 'fixes');
const ROAST = join(OUT, 'roast');
type Case = { id: string; narration: Narration; log: { description: string; cause: string; event_id?: string }[]; input: RecapInput; words: string | null; language: 'en' | 'es' };

const fixtures = loadFixtures();
const older = (n: Narration, me: string | null): Narration => ({ ...n, annotations: n.annotations ?? [], plays: [], me });
const CASES: Case[] = [
  { id: 'owner-en', narration: beornNarration(), log: beornLog, input: beornInput, words: OWNER_WORDS, language: 'en' },
  {
    id: 'owner-es', narration: beornNarration(), log: beornLog, input: beornInput, language: 'es',
    words: 'no, el pájaro 2/2 no fue de salomón. él le tiró path a mi beorn, yo respondí con un hechizo de hexproof y faisán me lo contrarrestó, por eso yo hice el 2/2 y busqué una básica por el path',
  },
  { id: 'short-denial', narration: beornNarration(), log: beornLog, input: beornInput, words: 'Salomon did not get the Bird, I did.', language: 'en' },
  { id: 'nonsense', narration: beornNarration(), log: beornLog, input: beornInput, words: 'great game, pizza next friday?', language: 'en' },
  ...fixtures.slice(0, 2).map((fx): Case => ({ id: fx.file.slice(0, 2), narration: older(fx.narration, null), log: fx.log, input: fx.input, words: null, language: fx.language })),
];

const file = (c: Case, step: string, ext: string) => join(OUT, `${c.id}.${step}.${ext}`);
const read = (c: Case, step: string) => (existsSync(file(c, step, 'json')) ? readFileSync(file(c, step, 'json'), 'utf8') : null);

function told(c: Case): { fixes: NewFix[]; next: ReturnType<typeof withFixes> } | null {
  const text = read(c, 'tell');
  const p = text && parseTell(text, c.narration, c.log, c.input, 'x');
  if (!p) return null;
  const fixes = proposalFixes(p, c.narration.plays ?? []);
  return { fixes, next: withFixes(c.narration, c.log, fixes, (a) => [a.source_player, a.source_card].filter(Boolean).join(' · ')) };
}

async function step(c: Case, name: 'tell' | 'derive' | 'rewrite', system: string, user: string, schema: unknown) {
  writeFileSync(file(c, name, 'md'), `# SYSTEM\n\n${system}\n\n# USER\n\n${user}\n\n# ANSWER WITH JSON OF THIS SCHEMA\n\n${JSON.stringify(schema)}\n`);
  if (process.argv.length > 2) return;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('Set ANTHROPIC_API_KEY (a personal or test key), or pass --dump / --rewrite / --score / --roast.');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21' },
    body: JSON.stringify({ model: REPORT_MODEL, max_tokens: 12000, system, output_config: { effort: 'medium', format: { type: 'json_schema', schema } }, messages: [{ role: 'user', content: user }] }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const msg = (await res.json()) as { content?: { type: string; text?: string }[] };
  writeFileSync(file(c, name, 'json'), msg.content?.find((b) => b.type === 'text')?.text ?? '');
}

async function main() {
  mkdirSync(ROAST, { recursive: true });
  const has = (f: string) => process.argv.includes(f);
  const all = process.argv.length <= 2;
  if (all || has('--dump')) {
    for (const c of CASES) {
      if (c.words) await step(c, 'tell', TELL_SYSTEM_PROMPT, buildTellMessage(c.narration, c.log, c.input, c.words, { talk: [], state: 'gone' }, c.language), TELL_SCHEMA);
      if (!c.words || c.id === 'owner-en') await step(c, 'derive', DERIVE_SYSTEM_PROMPT, buildDeriveMessage(c.narration, c.log, c.input), DERIVE_SCHEMA);
    }
  }
  if (all || has('--rewrite')) {
    for (const c of CASES) {
      const t = told(c);
      if (t?.fixes.length) await step(c, 'rewrite', REWRITE_SYSTEM_PROMPT, buildRewriteMessage(t.next.narration, t.next.log, c.language), REWRITE_SCHEMA);
    }
  }
  if (all || has('--score')) {
    for (const c of CASES) {
      console.log(`\n══ ${c.id}`);
      const t = told(c);
      if (t) for (const g of groupStacks(t.next.narration.plays)) for (const l of g) console.log(`  ${'   '.repeat(l.depth)}${playLine(l.play)}`);
      for (const f of t?.fixes.filter((x) => x.kind !== 'add') ?? []) console.log('  fix', f.kind, f.target, JSON.stringify(f.patch));
      const d = read(c, 'derive');
      const derived = d && parseDerive(d, c.input);
      if (derived) {
        console.log(`  — broken into ${derived.length} lines`);
        for (const g of groupStacks(applyCorrections({ plays: derived, speakers: [], annotations: [] }, []).plays)) {
          for (const l of g) console.log(`  ${'   '.repeat(l.depth)}${playLine(l.play)}${l.play.deck_fixed ? ' (decks decided)' : ''} ${l.play.confidence}`);
        }
      }
      const r = read(c, 'rewrite');
      if (r && t) for (const f of parseRewrite(r, t.next.narration) ?? []) console.log('  text', f.target, '→', f.patch.text);
    }
  }
  if (has('--roast')) {
    for (const fx of fixtures.slice(0, 2)) {
      const c = CASES.find((x) => x.id === fx.file.slice(0, 2))!;
      const d = read(c, 'derive');
      const broken = d ? applyCorrections({ plays: parseDerive(d, c.input) ?? [], speakers: [], annotations: [] }, []).plays : [];
      for (const [name, plays] of [['before', []], ['broken', broken], ['told', correctedPlays(fx)]] as const) {
        const user = buildRoastUserMessage({ ...c.narration, plays: [...plays] }, fx.log, 'long', fx.language, seatsOf(fx), 'savage');
        writeFileSync(join(ROAST, `${c.id}.${name}.md`), `# SYSTEM\n\n${roastSystemPrompt('savage')}\n\n# USER\n\n${user}\n`);
        console.log(c.id, name, `${plays.length} lines, ${user.split(/\s+/).length} words of input`);
      }
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
