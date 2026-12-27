/** docs/ENGINE_COVERAGE.md, written from the census (engine-census.ts --write). Nothing in it is typed by hand but by-hand.json. */
import fs from 'node:fs';
import path from 'node:path';
import { CENSUS_DIR } from './deckFile';
import type { AbilityClass, CardReport } from './lab';

export const COVERAGE = path.join(CENSUS_DIR, 'coverage.json');
export const BY_HAND = path.join(CENSUS_DIR, 'by-hand.json');
const BEFORE = path.join(CENSUS_DIR, 'before.json');
const DOC = path.join(__dirname, '..', '..', '..', 'docs', 'ENGINE_COVERAGE.md');

/** A card left to the players on purpose: why (with the rule), what the phone says, and what the player does. */
export interface ByHandCard { name: string; what: string; rule: string; why: string; told: string; step: string; test: string }
export interface Before { when: string; cards: number; counts: Record<string, number>; decks: { commanders: string[]; cards: number; full: number }[]; notFull: { name: string; cls: AbilityClass; why: string }[] }

export const byHandCards = (): ByHandCard[] => (fs.existsSync(BY_HAND) ? (JSON.parse(fs.readFileSync(BY_HAND, 'utf8')) as ByHandCard[]) : []);
const pct = (n: number, of: number) => `${((100 * n) / Math.max(1, of)).toFixed(1)}%`;
const WORDS: Record<AbilityClass, string> = { full: 'Resolves fully', by_hand: 'Has a by-hand step', refused: 'An ability never resolved', unseen: 'A trigger never seen going off', unread: 'Words not read', crash: 'Crash' };
const ORDER = Object.keys(WORDS) as AbilityClass[];
export const countOf = (rs: { cls: AbilityClass }[]) => Object.fromEntries(ORDER.map((c) => [c, rs.filter((r) => r.cls === c).length]));
export const reasonsOf = (r: CardReport): string[] => [...new Set([...r.abilities.filter((a) => a.cls !== 'full').map((a) => `${a.what}: ${a.why ?? a.cls}`), ...r.notes])];
/** A deck by the oracle ids of its cards (from the export; not committed). */
export interface DeckIds { commanders: string[]; cards: string[] }
export const deckRows = (decks: DeckIds[], by: Map<string, CardReport>) => decks.map((d) => { const rs = d.cards.flatMap((id) => by.get(id) ?? []); return { commanders: d.commanders, cards: rs.length, full: rs.filter((r) => r.cls === 'full').length, not: rs.filter((r) => r.cls !== 'full').map((r) => r.name) }; });

export function writeReport(readAt: string, decks: DeckIds[], reports: CardReport[]) {
  const by = new Map(reports.map((r) => [r.id, r]));
  const before = fs.existsSync(BEFORE) ? (JSON.parse(fs.readFileSync(BEFORE, 'utf8')) as Before) : null;
  const hand = byHandCards(), known = new Map(hand.map((h) => [h.name, h]));
  const now = countOf(reports), n = reports.length, not = reports.filter((r) => r.cls !== 'full').sort((a, b) => a.name.localeCompare(b.name));
  const rows = deckRows(decks, by), decksOf = (id: string) => decks.filter((d) => d.cards.includes(id)).length;
  const abilities = reports.flatMap((r) => r.abilities), missed = abilities.filter((a) => a.notReached?.length);
  const line = (...cells: (string | number)[]) => `| ${cells.map((c) => String(c).replace(/\|/g, '/').replace(/\n/g, ' ')).join(' | ')} |`;
  const met = not.length / n < 0.02;
  const unlisted = not.filter((r) => !known.has(r.name));
  const md = [
    '# Engine coverage: the cards of the app\'s decks', '',
    '> Written by `rules/scripts/engine-census.ts --write`. Don\'t edit it by hand: change the engine, a record or `rules/data/census/by-hand.json`, and run it again.', '',
    `**${now.full} of ${n} distinct cards resolve fully (${pct(now.full, n)}).** Decks read on ${readAt.slice(0, 10)}: ${decks.length}.`, '',
    `Target: under 2% of the distinct cards left by hand. **${met ? 'Met' : 'Not met'}: ${not.length} cards, ${pct(not.length, n)}.**`, '',
    '## Totals', '',
    line('', ...(before ? [`Before (${before.when})`] : []), 'Now'), line('---', ...(before ? ['---'] : []), '---'),
    ...ORDER.map((c) => line(WORDS[c], ...(before ? [before.counts[c] ?? 0] : []), now[c])),
    line('**Resolving fully**', ...(before ? [`**${pct(before.counts.full, before.cards)}**`] : []), `**${pct(now.full, n)}**`), '',
    `Abilities: ${abilities.length}, of them ${abilities.filter((a) => a.cls === 'full').length} full.`, '',
    'A card counts by its worst ability. What each class means:', '',
    '- **Resolves fully**: every triggered, activated and spell ability was seen resolving in the live engine with nothing left to the players; its static abilities and keywords are read whole and are of kinds the engine applies.',
    '- **By-hand step**: it works, but the engine told the players to do part of it.',
    '- **Never resolved**: every try was refused. **Never seen**: its trigger was never set off by a real event. **Not read**: words the engine has no reading for. **Crash**: the engine threw or got stuck.', '',
    'What this does **not** say: that the result is right. The census sees that an ability runs from start to end. Whether it does what the card says is the job of the councils\' tests and of the audits.', '',
    ...(missed.length ? [`${missed.length} abilities that count as full have an instruction no scenario reached (an "otherwise" nobody took, a mode never picked). They are in \`rules/data/census/coverage.json\` under \`notReached\`.`, ''] : []),
    '## Per deck', '', 'By commander. A card in several decks counts in each.', '',
    line('Commander', 'Cards', ...(before ? ['Full before'] : []), 'Full now', 'Not full'), line('---', '---', ...(before ? ['---'] : []), '---', '---'),
    // (By commander, two decks of one commander in their order: a new deck moves the others along.)
    ...rows.map((r, i) => { const who = r.commanders.join(), nth = rows.slice(0, i).filter((x) => x.commanders.join() === who).length; return { r, b: before?.decks.filter((x) => x.commanders.join() === who)[nth] }; }).sort((a, b) => a.r.full / a.r.cards - b.r.full / b.r.cards || a.r.commanders.join().localeCompare(b.r.commanders.join()))
      .map(({ r, b }) => line(r.commanders.join(' + '), r.cards, ...(before ? [b ? pct(b.full, b.cards) : '–'] : []), pct(r.full, r.cards), r.not.join(', ') || '–')), '',
    '## By hand on purpose', '',
    ...(hand.length ? ['Each of these has a test of the by-hand path: the note is shown, the player can do the step, and the game goes on.', '',
      line('Card', 'What stays by hand', 'Why (rule)', 'What the phone says', 'What the player does'), line('---', '---', '---', '---', '---'),
      ...hand.map((h) => line(h.name, h.what, `${h.why} (${h.rule})`, h.told, h.step)), ''] : ['None.', '']),
    '## Every card that isn\'t full', '',
    ...(not.length ? [line('Card', 'Class', 'Decks', 'Reason'), line('---', '---', '---', '---'), ...not.map((r) => line(r.name, WORDS[r.cls], decksOf(r.id), reasonsOf(r).join('; ').slice(0, 400)))] : ['None.']), '',
    ...(unlisted.length ? [`**Not on the by-hand list yet:** ${unlisted.map((r) => r.name).join(', ')}.`, ''] : []),
    '## Running it again', '',
    '```bash', 'npx tsx rules/scripts/engine-census.ts --write', '```', '',
    'New decks: run `npx tsx rules/scripts/app-decks.ts` first (needs read access to the decks). `--only "Card|Card"` prints one card ability by ability; `--again out.json --json out.json` re-runs only the cards that weren\'t full. The guard is `__tests__/unit/rules/engineCensus*.test.ts`: it runs the census on the committed cards and fails when a full card stops being full, or when a deck card has no result here.', '',
  ];
  fs.writeFileSync(DOC, md.join('\n'));
}
