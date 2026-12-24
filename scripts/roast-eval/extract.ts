/**
 * Offline check of the extraction (part B): the real analysis prompt on each fixture transcript,
 * then the app's own code path (parse → deck check), scored against the true plays.
 *
 *   --dump    out/extract/<fixture>.prompt.md   (system + user, exactly what the app sends)
 *   --score   reads out/extract/<fixture>.answer.json (the model's JSON), prints who-did-it accuracy
 *             before and after the deck check, and how many wrong lines were flagged for the players
 *   ANTHROPIC_API_KEY=… (no flag)  calls the API for the answers, then scores
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { ANALYSIS_SCHEMA, buildAnalysisRequest, parseAnalysis } from '../../services/recording/analysis';
import { type Play, applyCorrections, checkPlays, deckIndex, normalizeCard, sanitizePlays } from '../../services/recording/plays';
import { type Fixture, loadFixtures } from './lib';

const DIR = join(__dirname, 'out', 'extract');
const base = (fx: Fixture) => fx.file.replace('.json', '');

/** Truth lines that name a card, each matched to at most one extracted line (same action + card, in order). */
function score(fx: Fixture, plays: Play[]) {
  const shown = new Map(applyCorrections({ plays, speakers: [], annotations: [] }, []).plays.map((p) => [p.id, p]));
  const used = new Set<string>();
  const r = { truth: 0, found: 0, actorRight: 0, wrongUnflagged: [] as string[], flagged: 0, ownerTruth: 0, ownerRight: 0 };
  for (const t of fx.truth.plays) {
    if (!t.card) continue;
    r.truth++;
    const same = plays.filter((p) => !used.has(p.id) && p.card && normalizeCard(p.card) === normalizeCard(t.card!) && p.action === t.action);
    // Prefer the line with the same target, so two casts of one card do not swap.
    const hit = same.find((p) => (p.target_card ?? null) === (t.target_card ?? null)) ?? same[0];
    if (!hit) continue;
    used.add(hit.id);
    r.found++;
    const flagged = shown.get(hit.id)!.needs_review;
    if (flagged) r.flagged++;
    if (hit.actor === t.actor) r.actorRight++;
    else if (!flagged) r.wrongUnflagged.push(`${t.action} ${t.card}: said ${hit.actor}, was ${t.actor}`);
    if (t.action === 'token' && t.result_owner) {
      r.ownerTruth++;
      if (hit.result_owner === t.result_owner) r.ownerRight++;
      else r.wrongUnflagged.push(`token ${t.card}: result to ${hit.result_owner}, was ${t.result_owner}${flagged ? ' (flagged)' : ''}`);
    }
  }
  return r;
}

async function main() {
  mkdirSync(DIR, { recursive: true });
  const fixtures = loadFixtures();
  const key = process.env.ANTHROPIC_API_KEY;
  if (process.argv.includes('--dump')) {
    for (const fx of fixtures) {
      const req = buildAnalysisRequest(fx.input, fx.utterances, fx.language);
      writeFileSync(join(DIR, `${base(fx)}.prompt.md`), `# SYSTEM\n\n${req.system}\n\n# USER\n\n${req.messages[0].content}\n`);
    }
    writeFileSync(join(DIR, 'schema.json'), JSON.stringify(ANALYSIS_SCHEMA, null, 2));
    return;
  }
  if (!process.argv.includes('--score')) {
    if (!key) throw new Error('Set ANTHROPIC_API_KEY (a personal or test key), or pass --dump / --score.');
    for (const fx of fixtures) {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21' },
        body: JSON.stringify(buildAnalysisRequest(fx.input, fx.utterances, fx.language)),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const msg = (await res.json()) as { content?: { type: string; text?: string }[] };
      writeFileSync(join(DIR, `${base(fx)}.answer.json`), msg.content?.find((b) => b.type === 'text')?.text ?? '');
    }
  }
  for (const fx of fixtures) {
    const f = join(DIR, `${base(fx)}.answer.json`);
    if (!existsSync(f)) continue;
    const a = parseAnalysis(readFileSync(f, 'utf8'));
    if (!a) {
      console.log(base(fx), 'INVALID ANSWER');
      continue;
    }
    const raw = sanitizePlays(a.plays, fx.input.players.map((p) => p.player), Date.parse(fx.input.match.createdAt));
    const checked = checkPlays(raw, deckIndex(fx.input.players));
    const asked = applyCorrections({ plays: checked, speakers: [], annotations: [] }, []).plays.filter((p) => p.needs_review);
    const [m, c] = [score(fx, raw), score(fx, checked)];
    console.log(
      `${base(fx)}: found ${c.found}/${c.truth}; right player ${m.actorRight}/${m.found} from the model, ${c.actorRight}/${c.found} after the deck check; ` +
        `token owner ${c.ownerRight}/${c.ownerTruth}; asks "Who did this?" on ${c.flagged}; lines changed by decks ${checked.filter((p) => p.deck_fixed).length}; ` +
        `of all ${checked.length} lines, ${asked.length} ask "Who did this?"`,
    );
    for (const p of asked) console.log('   asks:', p.actor, p.action, p.card, p.confidence, p.candidates ?? '');
    for (const w of c.wrongUnflagged) console.log('   wrong:', w);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
