/**
 * Council records as committed files (docs/RULES_ENGINE_PLAN.md §4.3, §6).
 *
 * rules/data/behaviours/<batch>.json holds the behaviour records a council
 * batch agreed on, keyed by Scryfall oracle_id. They hold no card text: only
 * the structured reading, the card's name and type line, and the checks that
 * tie the reading to Wizards' rulings. build-rules-db.ts loads them as
 * versions above the reader's draft.
 *
 * A check pins part of a record to a ruling, so a later edit that contradicts
 * the ruling fails the tests. Until the engine can replay a scenario on a
 * TableState, checks are statements about the record and what the match
 * compiler derives from it:
 *   field     the value at a path in the record ("faces[0].abilities[1].optional" is true)
 *   triggers  whether a game event sets off one of the card's triggered abilities
 *   causes    whether one of the card's abilities can cause a game event
 * `ruling` is the ruling's date (rulings carry no id); `says` restates it in our own words.
 */
import fs from 'node:fs';
import path from 'node:path';
import { canSetOff, eventsCausedByAbility, type GameEventKind } from '../match/compile';
import { looseEnds, type Ability, type CardBehaviour } from './types';
import { validateFaces } from './validate';

export type RulingCheck = { ruling?: string; says: string } & (
  | { kind: 'field'; path: string; equals: unknown }
  | { kind: 'triggers'; face: number; ability: number; event: { kind: GameEventKind; types: string[] | null }; expect: boolean }
  | { kind: 'causes'; face: number; ability: number; event: GameEventKind; expect: boolean }
);

export interface CouncilRecord {
  name: string;
  typeLine: string;
  faces: CardBehaviour['faces'];
  checks?: RulingCheck[];
  /** Anything a reviewer should know: a judgement call, a reading the rulings forced. */
  notes?: string;
}

export interface CouncilFile {
  batch: string;
  createdAt: string;
  /** Who wrote and checked it, e.g. "council: 2 writers + checker". */
  by: string;
  records: Record<string, CouncilRecord>;
}

export const BEHAVIOURS_DIR = path.join(__dirname, '..', 'data', 'behaviours');

/** Every committed council file, oldest first, so later batches become later versions. */
export function loadCouncilFiles(dir = BEHAVIOURS_DIR): CouncilFile[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f !== 'disputed.json')
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as CouncilFile)
    // Oldest first by when the batch was filed (file name breaks ties), so a correction filed
    // later is the later version whatever its batch is called.
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.batch.localeCompare(b.batch));
}

/** Read "faces[0].abilities[1].effects[0].amount" out of a record. */
export function atPath(root: unknown, p: string): unknown {
  let cur: unknown = root;
  for (const key of p.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean)) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

const typeTokens = (typeLine: string) => typeLine.split(' — ')[0].toLowerCase().split(/\s+/).filter(Boolean);

/** Run one check against its record; returns what's wrong, or null. */
export function runCheck(rec: CouncilRecord, c: RulingCheck): string | null {
  if (c.kind === 'field') {
    const got = atPath(rec, c.path);
    return JSON.stringify(got) === JSON.stringify(c.equals) ? null : `${c.path} is ${JSON.stringify(got)}, expected ${JSON.stringify(c.equals)}`;
  }
  const a: Ability | undefined = rec.faces[c.face]?.abilities[c.ability];
  if (!a) return `no ability ${c.ability} on face ${c.face}`;
  if (c.kind === 'triggers') {
    if (a.kind !== 'triggered') return `ability ${c.ability} is not a triggered ability`;
    const got = canSetOff(a.event, rec.typeLine, c.event);
    return got === c.expect ? null : `"${c.event.kind}" ${got ? 'sets off' : 'does not set off'} ability ${c.ability}`;
  }
  const got = eventsCausedByAbility(a, typeTokens(rec.typeLine)).some((e) => e.kind === c.event);
  return got === c.expect ? null : `ability ${c.ability} ${got ? 'can' : 'cannot'} cause "${c.event}"`;
}

/** Everything wrong with a council record: schema, leftovers, failed checks. Empty = good. */
export function recordProblems(rec: CouncilRecord): string[] {
  const out = validateFaces(rec.faces);
  if (typeof rec.name !== 'string' || typeof rec.typeLine !== 'string') out.push('name and typeLine are required');
  if (JSON.stringify(rec.faces).includes('"unparsed"')) out.push('has unparsed parts: a council record must describe every ability');
  // Same bar as the reader: nothing left in words. A card that needs words is blocked on vocabulary instead.
  const loose = looseEnds(rec.faces);
  if (loose.length && !out.length) out.push(`left in words: ${loose.slice(0, 3).map((t) => `"${t}"`).join(', ')}`);
  for (const [i, c] of (rec.checks ?? []).entries()) {
    const p = runCheck(rec, c);
    if (p) out.push(`check ${i} (${c.says}): ${p}`);
  }
  return out;
}
