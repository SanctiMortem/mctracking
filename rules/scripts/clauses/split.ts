/**
 * A card's text cut into clauses, for comparing each with its record (docs/ENGINE_CLAUSE_PASS.md).
 *
 * The text is read from the local card file and cut in memory. Only the clause's index and kind are ever written to the
 * repository, never its words. An index is `face.line` plus a letter for each piece of the line ("0.2b"): the condition of
 * a trigger or the cost of an activated ability is the first piece, then each sentence, each mode and each keyword its own.
 */
import crypto from 'node:crypto';
import type { CardDef } from '@/game/types';
import KEYWORDS from '../../data/keywords.json';
import { classifyLine, dropAbilityWord, keywordMatcher, stripReminder } from '../../oracle/analyze';

const kws = keywordMatcher((KEYWORDS as { keywords: { name: string; kind: string }[] }).keywords.filter((k) => k.kind === 'ability').map((k) => k.name));

export type ClauseKind = 'keyword' | 'condition' | 'cost' | 'effect' | 'mode' | 'static' | 'replacement' | 'heading';
export interface Clause { id: string; kind: ClauseKind; /** In memory only: never written to the repository. */ text: string; /** What a player has to decide in it. */ choices: string[] }

/** Words that leave something to a player: each has to turn up as a question, a target or an option. */
const CHOICES: [string, RegExp][] = [
  ['may', /\bmay\b/i], ['up to', /\bup to\b/i], ['any number', /\bany number\b/i], ['choose', /\bchooses?\b|\bof (?:your|their) choice\b/i],
  ['target', /\btarget\b|\btargets\b/i], ['color', /\bany (?:one )?color\b|\bcolor of your choice\b|\bany combination\b/i], ['order', /\bany order\b/i], ['split', /\bdivided\b|\bdistribute\b|\bsplit\b/i],
  ['unless', /\bunless\b/i], ['or', /\bor\b/i], ['x', /\bX\b/], ['search', /\bsearch(?:es)?\b/i], ['sacrifice', /\bsacrifices? (?!this|it|~)/i], ['discard', /\bdiscards? (?!this|it|your hand)/i],
  ['one of', /\bone of (?:them|those)\b|\bfrom among\b/i], ['instead', /\binstead\b/i],
];
const choicesIn = (t: string) => CHOICES.filter(([, re]) => re.test(t)).map(([n]) => n);

/** Split at the end of sentences, never inside quoted abilities. */
function sentences(t: string): string[] {
  const out: string[] = [];
  let depth = false, from = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '"' || t[i] === '“' || t[i] === '”') depth = !depth;
    if (t[i] === '.' && !depth && (i === t.length - 1 || /\s/.test(t[i + 1]))) { out.push(t.slice(from, i + 1).trim()); from = i + 1; }
    // (A sentence that ends inside its own closing quote.)
    if (/["”]/.test(t[i]) && !depth && t[i - 1] === '.' && /\s/.test(t[i + 1] ?? '') && /[A-Z]/.test(t[i + 2] ?? '')) { out.push(t.slice(from, i + 1).trim()); from = i + 1; }
  }
  if (t.slice(from).trim()) out.push(t.slice(from).trim());
  return out;
}

const letter = (n: number) => String.fromCharCode(97 + n);

function lineClauses(raw: string, face: number, line: number, isSpell: boolean): Clause[] {
  const parts: [ClauseKind, string][] = [];
  const text = dropAbilityWord(raw);
  const kind = classifyLine(raw, kws, isSpell);
  if (/^•/.test(raw)) sentences(raw.slice(1).trim()).forEach((s) => parts.push(['mode', s]));
  else if (kind === 'keyword') raw.split(/[,;] (?=[a-z])/).forEach((k) => parts.push(['keyword', k]));
  else if (kind === 'triggered') {
    // "When …, if …, effect": the event and its "if" are one piece, up to the comma before the instruction.
    const m = text.match(/^((?:When|Whenever|At)\b[^,"]*(?:, (?:if|while|whenever|except|other than)\b[^,"]*)?),\s*(.*)$/s);
    if (m) { parts.push(['condition', m[1]]); sentences(m[2]).forEach((s) => parts.push(['effect', s])); } else sentences(text).forEach((s) => parts.push(['effect', s]));
  } else if (kind === 'activated') {
    const c = text.indexOf(':');
    parts.push(['cost', text.slice(0, c)]);
    sentences(text.slice(c + 1).trim()).forEach((s) => parts.push(['effect', s]));
  } else sentences(raw).forEach((s) => parts.push([kind === 'replacement' ? 'replacement' : isSpell ? 'effect' : /^(?:[IVX]+(?:, [IVX]+)*|\d+\+?) — ?$|^LEVEL|^STATION/i.test(s) ? 'heading' : 'static', s]));
  return parts.map(([k, t], i) => ({ id: `${face}.${line}${parts.length > 1 ? letter(i) : ''}`, kind: k, text: t, choices: choicesIn(t) }));
}

/** The texts of a card's parts, in the order of its record's faces. */
export function facesOf(def: CardDef): { name: string; typeLine: string; text: string }[] {
  if (def.faces?.length) return def.faces.map((f) => ({ name: f.name, typeLine: f.typeLine ?? '', text: f.oracleText ?? '' }));
  const halves = (def.oracleText ?? '').split('\n//\n'), names = def.name.split(' // '), types = (def.typeLine ?? '').split(' // ');
  return halves.map((text, i) => ({ name: names[i] ?? def.name, typeLine: types[i] ?? def.typeLine ?? '', text }));
}

export function clausesOf(def: CardDef): Clause[] {
  return facesOf(def).flatMap((f, face) => f.text.split('\n').map((l) => stripReminder(l)).filter(Boolean)
    .flatMap((l, i) => lineClauses(l, face, i, /\b(Instant|Sorcery)\b/.test(f.typeLine))));
}

const short = (v: unknown) => crypto.createHash('sha1').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 10);
/** Tells whether a card's text, or its record, is still the one that was compared. */
export const textMark = (def: CardDef) => short(facesOf(def));
export const recordMark = (faces: unknown) => short(faces);
