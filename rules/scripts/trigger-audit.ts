/**
 * Trigger audit over the cards in app decks: does every "When / Whenever / At …" the card prints
 * reach the engine as a triggered ability whose moment the detector actually sees?
 *
 *   npx tsx rules/scripts/trigger-audit.ts      # needs data/generated/app-decks.json and an oracle-cards bulk file
 *
 * Writes rules/data/generated/trigger-audit.json (gitignored: it quotes card text) and prints counts.
 * Problems, per printed trigger:
 *   missing      the card prints more triggers than its behaviour has
 *   unparsed     the trigger (or its event) is `unparsed`
 *   unseen       the event kind is one the detector never matches (rules/stack/triggers.ts `matches`)
 *   unsure       the detector answers "can't tell" for its usual case (step whose, "untapped", "or copy")
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { CardDef } from '@/game/types';
import type { Ability, TriggerEvent } from '../behaviour/types';
import { behaviourFor, type CouncilRecords } from '../engine/catalog';
import { matches } from '../stack/triggers';

const GEN = path.join(__dirname, '..', 'data', 'generated');
const records = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'records.json'), 'utf8')) as CouncilRecords;
const app = JSON.parse(fs.readFileSync(path.join(GEN, 'app-decks.json'), 'utf8')) as { cards: { name: string; oracleId: string | null; decks: number }[]; commanders: string[] };
const bulk = fs.readdirSync(GEN).filter((f) => /^oracle-cards-.*\.jsonl\.gz$/.test(f)).sort().pop();
if (!bulk) throw new Error('No oracle-cards bulk file in rules/data/generated (run build-rules-db.ts)');

interface Card { name: string; oracle_id: string; type_line?: string; oracle_text?: string; card_faces?: { name: string; oracle_text?: string; type_line?: string }[] }
const want = new Map<string, number>();
for (const c of app.cards) want.set(c.name.toLowerCase(), c.decks);
for (const c of app.commanders) if (!want.has(c.toLowerCase())) want.set(c.toLowerCase(), 1);
const cards: Card[] = [];
for (const line of zlib.gunzipSync(fs.readFileSync(path.join(GEN, bulk))).toString().split('\n')) {
  if (!line) continue;
  const c = JSON.parse(line) as Card;
  const n = c.name.toLowerCase();
  if (want.has(n) || want.has(n.split(' // ')[0])) cards.push(c);
}

/** Event kinds the detector can match (anything else falls to `default: return false`). */
const SEEN = new Set(['any_of', 'enters', 'landfall', 'dies', 'leaves', 'put_into_graveyard', 'step', 'cast', 'draws', 'gains_life', 'loses_life', 'token_created', 'sacrifices', 'destroyed', 'tapped_for_mana', 'land_played', 'becomes_tapped', 'untaps', 'counter_placed', 'discards', 'attacks', 'attack_declared', 'player_attacked', 'blocks', 'becomes_blocked', 'deals_combat_damage_to_player', 'deals_damage', 'dealt_damage', 'keyword_action', 'chapter', 'cycles', 'level_reached', 'room']);

const triggerLines = (text: string | undefined) => (text ?? '').split('\n').map((l) => l.replace(/\([^)]*\)/g, '').trim())
  .filter((l) => /^(When|Whenever|At)\b/.test(l) || /—\s*(When|Whenever|At)\b/.test(l));

function eventProblem(e: TriggerEvent): string | null {
  if (e.on === 'unparsed') return 'unparsed';
  if (e.on === 'any_of') { for (const s of e.events) { const p = eventProblem(s); if (p) return p; } return null; }
  if (!SEEN.has(e.on)) return `unseen:${e.on}`;
  if (e.on === 'step' && !['your', 'each', 'opponent'].includes(e.whose)) return `unsure:step whose=${e.whose}`;
  return null;
}

const okList: { name: string; trigger: string; event: unknown }[] = [];
const out: { name: string; oracleId: string; decks: number; printed: string[]; problems: { trigger: string; problem: string; event?: unknown }[] }[] = [];
let printedTotal = 0, okTotal = 0;
const byProblem: Record<string, number> = {};
for (const c of cards) {
  const faces = c.card_faces?.length ? c.card_faces : [{ name: c.name, oracle_text: c.oracle_text, type_line: c.type_line }];
  const def = { id: c.oracle_id, name: c.name, typeLine: c.type_line ?? faces[0].type_line ?? '', oracleText: c.oracle_text ?? null, oracleId: c.oracle_id, imageNormal: null, imageSmall: null,
    faces: c.card_faces?.length ? c.card_faces.map((f) => ({ name: f.name, typeLine: f.type_line ?? null, oracleText: f.oracle_text ?? null, imageNormal: null, imageSmall: null })) : null, colors: [] } as CardDef;
  const b = behaviourFor(def, records);
  const problems: { trigger: string; problem: string; event?: unknown }[] = [];
  const printed: string[] = [];
  faces.forEach((f, fi) => {
    const lines = triggerLines(f.oracle_text);
    printed.push(...lines);
    const abilities: Ability[] = b?.faces[fi]?.abilities ?? [];
    const trig = abilities.filter((a) => a.kind === 'triggered');
    const unparsed = abilities.filter((a) => a.kind === 'unparsed' && /^(When|Whenever|At)\b/i.test((a as { text?: string }).text ?? ''));
    lines.forEach((l, k) => {
      const a = trig[k] as Extract<Ability, { kind: 'triggered' }> | undefined;
      if (!a) { problems.push({ trigger: l, problem: unparsed.length ? 'unparsed' : 'missing' }); return; }
      const p = eventProblem(a.event);
      if (p) problems.push({ trigger: l, problem: p, event: a.event });
      else okList.push({ name: c.name, trigger: l, event: a.event });
    });
  });
  printedTotal += printed.length;
  okTotal += printed.length - problems.length;
  for (const p of problems) { const k = p.problem.split(':')[0]; byProblem[k] = (byProblem[k] ?? 0) + 1; }
  if (problems.length) out.push({ name: c.name, oracleId: c.oracle_id, decks: want.get(c.name.toLowerCase()) ?? want.get(c.name.toLowerCase().split(' // ')[0]) ?? 0, printed, problems });
}
void matches;
out.sort((a, b) => b.decks - a.decks);
fs.writeFileSync(path.join(GEN, 'trigger-audit.json'), JSON.stringify({ cards: cards.length, printed: printedTotal, reach: okTotal, byProblem, flagged: out, ok: okList }, null, 1));
console.log(`${cards.length} app-deck cards, ${printedTotal} printed triggers, ${okTotal} reach the engine; problems: ${JSON.stringify(byProblem)}; ${out.length} cards flagged → ${path.join(GEN, 'trigger-audit.json')}`);
