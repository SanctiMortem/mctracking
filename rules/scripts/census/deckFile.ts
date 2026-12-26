/**
 * The app's deck cards as the census needs them, without a word of card text, so the guard test runs on what is
 * committed (rules/data/census/deck-cards.json) and not on the card file every machine downloads for itself.
 *
 * What a card does is in its council record (rules/data/records.json). A card the reader handles has its reading kept
 * here (`faces`), structured like a record. The few things the engine still looks up in a card's words are kept as marks
 * of our own (`stub`): "X can't be 0", a station's symbols, the colours of its mana symbols, how many lines a "choose
 * one" has. `engine-census.ts --write` checks that the census says the same with the marks as with the real text.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { CardDef } from '@/game/types';
import type { CardBehaviour } from '../../behaviour/types';
import RECORDS from '../../data/records.json';
import { behaviourFor, type CouncilRecords } from '../../engine/catalog';
import type { CensusCard } from './lab';

export const CENSUS_DIR = path.join(__dirname, '..', '..', 'data', 'census');
export const DECK_CARDS = path.join(CENSUS_DIR, 'deck-cards.json');

/** A card as committed: the table's card with marks for text, and the reader's reading when it has no record. */
export interface DeckCard { def: CardDef; faces?: CardBehaviour['faces'] }
/** Every distinct card of the decks, pooled: which deck holds what is people's data and stays out of the repository. */
export interface DeckFile { readAt: string; cards: DeckCard[] }

const MARKS: [RegExp, string][] = [
  [/^flash\b/im, 'Flash'], [/(^|\n)ascend\b/i, 'Ascend'], [/^cascade\b/im, 'Cascade'], [/\bhideaway\b/i, 'hideaway'], [/\bprepared\b/i, 'prepared'],
  [/\bX can(?:'|’)t be 0\b/i, "X can't be 0"], [/any player may activate/i, 'any player may activate'],
  [/activate the loyalty abilities of planeswalkers you control twice each turn/i, 'activate the loyalty abilities of planeswalkers you control twice each turn'],
  [/from your hand: add\b/i, 'from your hand: add'],
  [/\btransform|\bconvert|\bdisturb\b|\bdaybound\b|\bnightbound\b|\bcraft with\b|\bmeld|\bflip\b/i, 'transform'],
];

/** What the engine looks up in a card's words, said in marks of our own. Any text at all leaves at least a dash. */
export function stubOf(text: string | null | undefined): string | null {
  if (text == null || text === '') return text ?? null;
  return text.split('\n//\n').map((t) => {
    const out = MARKS.filter(([re]) => re.test(t)).map(([, m]) => m);
    if (/^station\b/im.test(t)) {
      const said = t.match(/^station \([^)\n]*\bcreature at (\d+)\+/im);
      out.push(`Station${said ? ` (creature at ${said[1]}+)` : ''}`, ...[...t.matchAll(/^(\d+)\+ \|/gm)].map((m) => `${m[1]}+ |`));
    }
    out.push(...t.split('\n').flatMap((l) => (/^\s*[•●]/.test(l) ? ['• mode'] : /^\s*\+\s*\{/.test(l) ? [`+ ${l.match(/\{[^}]+\}/)![0]} — mode`] : [])).map((l, i) => `${l} ${i + 1}`));
    for (const m of t.matchAll(/\btoxic (\d+)/gi)) out.push(`Toxic ${m[1]}`);
    const colours = [...new Set([...t.replace(/\([^)]*\)/g, '').matchAll(/\{([^}]+)\}/g)].flatMap((m) => m[1].toUpperCase().split('/')).filter((c) => 'WUBRG'.includes(c)))];
    if (colours.length) out.push(colours.map((c) => `{${c}}`).join(''));
    return out.join('\n') || '-';
  }).join('\n//\n');
}

const withoutText = (d: CardDef): CardDef => ({ ...d, oracleText: stubOf(d.oracleText), faces: d.faces?.map((f) => ({ ...f, oracleText: stubOf(f.oracleText) })) ?? null });

/** The committed form of a card read from the card file. `base`: its reading before the engine spells keywords out. */
export const committed = (c: CensusCard, base: CardBehaviour | null): DeckCard => ({ def: withoutText(c.def), ...(c.source === 'reader' && base ? { faces: base.faces } : {}) });

const records = RECORDS as unknown as CouncilRecords;
/** A committed card, ready for the census. */
export function censusCard(c: DeckCard): CensusCard {
  if (records[c.def.id] || !c.faces) return { def: c.def, behaviour: behaviourFor(c.def, records), source: records[c.def.id] ? 'council' : 'none' };
  const b = behaviourFor(c.def, { [c.def.id]: { name: c.def.name, faces: c.faces } })!;
  return { def: c.def, behaviour: { ...b, source: 'reader' }, source: 'reader' };
}

export const readDeckFile = (): DeckFile => JSON.parse(fs.readFileSync(DECK_CARDS, 'utf8')) as DeckFile;
