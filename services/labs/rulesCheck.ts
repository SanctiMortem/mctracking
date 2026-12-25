/**
 * LABS — "what do the rules say?" for the rules debates of a recap, on the phone with the user's own
 * Claude key (docs/ROAST_ACCURACY_DEC24.md, part C and §11). Nothing is answered from memory:
 *
 *   1. plan    Claude names the cards (it sees the decklists, so "the discount" can be found), the ideas
 *              and the rules words each debate is about (no verdict).
 *   2. look up our server returns the matching Comprehensive Rules, the cards' Oracle text and rulings,
 *              and cards of these decks whose text fits (POST /api/rules/lookup).
 *   3. decide  Claude reads only that and gives the verdict with rule numbers, or says what else it needs.
 *   4. again   what it asked for is looked up and it decides again, at most MAX_EXTRA_ROUNDS times.
 *
 * Then `checkRuling` drops every rule number that was not in the excerpts. A verdict left with neither
 * a rule nor a card's own text, or with low confidence, is stored as "could not confirm with the rules",
 * with what is missing; when that is a card, the screen asks which one it was (`told`).
 *
 * The prompts, parsers and `checkDebates` are pure (the network is passed in): scripts/roast-eval/rules.ts
 * and the tests run the same code.
 */
import type { NarrationRulesDebate, RulesRuling } from '@/db/schema';
import type { ReportLanguage } from '@/services/labs/statsReportPrompt';
import type { NarrationAnnotation } from '@/services/narration';
import { type Play, type ShownPlay, playLine } from '@/services/recording/plays';
import type { RecapInput } from '@/services/recordings';
import { type ConceptId, CONCEPT_IDS, conceptsIn } from '@/services/rulesCheck/concepts';
import {
  type CardExcerpt,
  type LookupAnswer,
  type LookupItem,
  type LookupResult,
  MAX_DEBATES,
  type TableCards,
  cardNames,
  parseLookupItems,
  sanitizeRuling,
  unconfirmed,
} from '@/services/rulesCheck/types';

const list = { type: 'array', items: { type: 'string' } } as const;
const concepts = { type: 'array', items: { type: 'string', enum: CONCEPT_IDS } };

/** Look-ups after the first decision. */
export const MAX_EXTRA_ROUNDS = 2;

export const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['debate', 'cards', 'concepts', 'terms', 'rules'],
        properties: { debate: { type: 'integer' }, cards: list, concepts, terms: list, rules: list },
      },
    },
  },
};

export const PLAN_SYSTEM_PROMPT = `You prepare a rules lookup for debates from a Magic: The Gathering Commander game. You do not answer the debates. For each debate, say what to look up in the Comprehensive Rules:
- "debate": its number.
- "cards": the English names of the cards the debate depends on, at most 8, most important first. The debate often does not name them: "the discount", "the thing that doubles triggers", "pays life for it". Then find them: read what happened in the game, and the decklists of the players involved, and list every card there that could be the one described (both the card that gives the discount and the card that asks for the life). Prefer cards the game lines say were played; use names exactly as the decklists spell them. When a player told us the card, list it first. Only when the decklists are missing or hold nothing that fits may you leave a card out; never name a card that is in neither the debate, the game lines nor the decklists.
- "concepts": every idea from the allowed list the answer could turn on. Think of the general idea behind the situation, not only its words: paying life for a card's cost touches mana value, alternative costs and paying life.
- "terms": 3 to 8 short search phrases in the exact English vocabulary of the Comprehensive Rules ("state-based actions", "commander zone change", "assign lethal damage", "hexproof", "illegal target", "resolve last in first out"), whatever language the debate is in. Cover each side's claim.
- "rules": up to 8 Comprehensive Rules numbers you think are relevant, as search hints ("903.9a"). Each is looked up; wrong ones are ignored.
Return one item per debate.`;

export const VERDICT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['rulings'],
  properties: {
    rulings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['debate', 'explanation', 'should', 'verdict', 'rules', 'cards', 'confidence', 'missing', 'ask', 'options', 'need'],
        properties: {
          debate: { type: 'integer' },
          explanation: { type: 'string' },
          should: { type: 'string' },
          verdict: { type: 'string', enum: ['table_right', 'table_wrong', 'unsettled', 'unconfirmed'] },
          rules: list,
          cards: list,
          confidence: { type: 'number' },
          missing: { type: 'string' },
          ask: { type: 'string', enum: ['card', 'fact', 'nothing'] },
          options: list,
          need: {
            type: 'object',
            additionalProperties: false,
            required: ['cards', 'concepts', 'terms', 'rules'],
            properties: { cards: list, concepts, terms: list, rules: list },
          },
        },
      },
    },
  },
};

export function verdictSystemPrompt(language: ReportLanguage): string {
  return `You are a Magic: The Gathering judge reviewing rules debates from a finished Commander game. For each debate you get what was asked, what was argued, what the table agreed on, and excerpts from the current Comprehensive Rules and glossary and from the cards' Oracle text and rulings.

Decide only from the excerpts:
- The excerpts are the only authority. If they contradict what you remember, they win. Never fill a gap from memory.
- No rule names the situation at the table, and it does not have to. Put together the general rules that define the ideas in it, the cards' text and their rulings, and apply them. If a definition answers the question ("what is mana value?", "what does a discount change?", "what is X here?"), it is settled: confirm it and cite the definition and the card.
- Read exactly what the card asks for. Something equal to a card's mana value uses the printed mana cost, whatever was paid. Something that is itself a cost to cast or activate can be raised or lowered. Check which one this card says.
- "Cards in these decks that could be it" were found by their text because the debate did not name the card. Use what happened, who has the card in their deck and what the players said to tell which one it was. If every card it could be gives the same answer, that is the answer. If only one fits what was described, take it as the card and name it in the explanation.
- "unconfirmed" is only for two cases: a fact of what happened that changes the answer is unknown, or the excerpts truly do not settle it. An answer the general rules give is not one of them.
- Before "unconfirmed" or a low confidence for lack of a text: ask for it in "need" (rule numbers, concepts, search terms, card names). It is looked up and you decide again. The input says when it is the last look; then "need" is ignored.
- Work the situation through step by step before deciding: the order of the stack, who controls what, what each card's Oracle text really says, when targets are checked, when state-based actions happen.
- "rules": the numbers of the excerpts that decide it, most important first, at most 4, exactly as given ("702.19b"). Never write a number that is not in this debate's excerpts, in any field.
- "cards": names of cards whose Oracle text or rulings you relied on. Give at least one rule number whenever an excerpt supports the answer, even if the card text alone would do.

Fields:
- "verdict": "table_right" when what the table agreed on is what the rules say; "table_wrong" when it is not, also when only part of it is wrong in a way that changes the game; "unsettled" when the table did not agree on anything but the rules do settle it; "unconfirmed" as above. Judge what the table agreed on, not who argued loudest.
- "should": one sentence, at most 30 words: what should have happened in this game. Empty when unconfirmed.
- "explanation": two to four plain sentences a casual player understands: why, naming who had it right or wrong when the input says who argued what. Do not repeat the rule numbers here.
- "confidence": 0 to 1, that the excerpts support the verdict.
- "missing": only when unconfirmed or below 0.7: one plain sentence, at most 25 words, to the players, in ${language === 'es' ? 'Spanish' : 'English'}: the one thing that is missing and why it matters (${language === 'es' ? '"No sabemos qué carta daba el descuento; algunas solo sirven para hechizos."' : '"We don\'t know which card gave the discount; some only work on spells."'}). No rule numbers. Otherwise empty.
- "ask": with "missing": "card" when knowing which card it was would settle it, "fact" when it is something that happened, "nothing" when no answer from the players would help. "nothing" when confirmed.
- "options": with "ask": "card", up to 4 names from the excerpts or the decklists that could be it. Otherwise empty.
- "need": what else to look up, only for an unconfirmed or unsure debate; empty lists otherwise.

Paraphrase the rules; never copy more than ten words in a row from an excerpt. No profanity, nothing about the people beyond what they argued. Write in ${language === 'es' ? 'Spanish (Mexico), using the words Mexican players use; keep card names and keywords such as hexproof, trample and deathtouch in English; in "should" write "debió…" when the table got it wrong and the simple past when it got it right' : 'English'}. Return one ruling per debate.`;
}

export interface CheckInput {
  debates: NarrationRulesDebate[];
  /** "What happened" lines, for context. */
  plays: string[];
  language: ReportLanguage;
  /** Life changes of the log with a known cause: "Gabo −4 life: Bolas's Citadel". */
  log?: string[];
  decks?: { player: string; commanders: string[]; decklist: string[] }[];
  /** Cards the recap's lines name. */
  seen?: string[];
}

/** What surrounds the debates: the lines, the log's life changes with their cause, and the decks. */
export function checkContext(
  match: Pick<RecapInput, 'players' | 'events'> | null,
  plays: (ShownPlay | Play)[],
  annotations: Pick<NarrationAnnotation, 'event_id' | 'source_player' | 'source_card'>[],
): Pick<CheckInput, 'plays' | 'log' | 'decks' | 'seen'> {
  const cause = new Map(annotations.map((a) => [a.event_id, a]));
  const log = (match?.events ?? []).flatMap((e) => {
    const a = cause.get(e.id);
    if (!a?.source_card || !e.delta) return [];
    return [`${e.player} ${e.delta > 0 ? '+' : '−'}${Math.abs(e.delta)} (${e.type}): ${a.source_card}${a.source_player ? ` of ${a.source_player}` : ''}`];
  });
  const seen = [...plays.flatMap((p) => [p.card, p.target_card]), ...annotations.map((a) => a.source_card)].filter((c): c is string => !!c);
  return {
    plays: plays.map((p) => playLine(p)),
    log: log.slice(0, 80),
    decks: match?.players.map((p) => ({ player: p.player, commanders: p.commanders, decklist: p.decklist })) ?? [],
    seen: [...new Set(seen)],
  };
}

function debateText(d: NarrationRulesDebate, i: number): string {
  const told = d.ruling?.told;
  return [
    `## Debate ${i + 1}`,
    `Question: ${d.question}`,
    d.argued ? `Argued: ${d.argued}` : null,
    `The table agreed: ${d.outcome}`,
    told ? `Added later by a player who was there, about what was missing${d.ruling?.ask === 'card' ? ' (the card)' : ''}: ${told}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

const bullets = (title: string, lines: string[] = []) => (lines.length ? `\n\n# ${title}\n${lines.map((p) => `- ${p}`).join('\n')}` : '');
const contextText = (input: CheckInput) => bullets('What happened in the game (for context)', input.plays) + bullets('Life changes in the log with a known cause', input.log);

export function buildPlanMessage(input: CheckInput): string {
  const decks = (input.decks ?? []).map((d) => `${d.player} (commander: ${d.commanders.join(' + ') || 'unknown'}): ${[...new Set(d.decklist)].join('; ') || 'no decklist'}`);
  return `${input.debates.map(debateText).join('\n\n')}${contextText(input)}${bullets('Decklists', decks)}`;
}

const cardText = (c: CardExcerpt, owners: string) =>
  `${c.name}${c.cost ? ` ${c.cost}` : ''} — ${c.type}${typeof c.manaValue === 'number' ? ` — mana value as printed: ${c.manaValue}` : ''}${owners}\n${c.oracle}${c.rulings.map((x) => `\nRuling: ${x}`).join('')}`;

export function buildVerdictMessage(input: CheckInput, found: LookupResult, last = false): string {
  const ownersOf = (card: string) => {
    const faces = cardNames(card);
    const who = (input.decks ?? []).filter((d) => [...d.commanders, ...d.decklist].some((c) => cardNames(c).some((x) => faces.includes(x))));
    return who.length ? ` (in the deck of ${who.map((d) => d.player).join(', ')})` : '';
  };
  const cardList = (cards: CardExcerpt[]) => cards.map((c) => cardText(c, ownersOf(c.name))).join('\n\n');
  const parts = input.debates.map((d, i) => {
    const a: LookupAnswer = found.items[i] ?? { rules: [], cards: [] };
    return [
      debateText(d, i),
      '### Rule excerpts',
      a.rules.length ? a.rules.map((r) => `${r.id} ${r.text}`).join('\n') : '(nothing found)',
      ...(a.glossary?.length ? ['### Glossary', ...a.glossary.map((g) => `${g.term}: ${g.text}`)] : []),
      '### Cards',
      a.cards.length ? cardList(a.cards) : '(none found)',
      ...(a.notFound?.length ? [`Not found under that name: ${a.notFound.join('; ')}`] : []),
      ...(a.candidates?.length ? ['### Cards in these decks that could be it', cardList(a.candidates)] : []),
    ].join('\n');
  });
  const look = last ? 'This is the last look: decide with what is here.' : 'You may ask for more in "need".';
  return `Comprehensive Rules edition: ${found.edition ?? 'unknown'}\n${look}\n\n${parts.join('\n\n')}${contextText(input)}`;
}

/** The planner's JSON → one lookup per debate, in order (empty when it skipped one). */
export function parsePlan(text: string, count: number): LookupItem[] | null {
  try {
    const items = (JSON.parse(text) as { items?: unknown }).items;
    if (!Array.isArray(items)) return null;
    return Array.from({ length: count }, (_, i) => parseLookupItems([items.find((x: any) => x?.debate === i + 1)])[0]);
  } catch {
    return null;
  }
}

const numbersIn = (text: string) => [...text.matchAll(/\b\d{3}\.\d+[a-z]*/g)].map((m) => m[0]);

/** Keeps only citations that were really in the excerpts; anything else cannot be confirmed. */
export function checkRuling(raw: unknown, found: LookupAnswer, edition: string | null): RulesRuling {
  if (!raw || typeof raw !== 'object') return unconfirmed(edition);
  const r = raw as Record<string, unknown>;
  const none = () => unconfirmed(edition, { ...r, told: undefined });
  const given = new Set(found.rules.map((x) => x.id));
  const known = new Map([...found.cards, ...(found.candidates ?? [])].flatMap((c) => cardNames(c.name).map((n) => [n, c.name] as const)));
  const pick = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()) : []);
  // A number written into the text that is not in the excerpts means the model went to its memory.
  if (numbersIn(`${r.should} ${r.explanation}`).some((id) => !given.has(id))) return none();
  return (
    sanitizeRuling({
      ...r,
      rules: [...new Set(pick(r.rules).map((x) => x.replace(/\.$/, '')))].filter((id) => given.has(id)),
      cards: [...new Set(pick(r.cards).map((c) => known.get(c.toLowerCase())).filter(Boolean))],
      edition,
      told: undefined,
    }) ?? none()
  );
}

/** The verdict JSON → one raw ruling per debate, in order (undefined when it skipped one). Null when unreadable. */
function rawRulings(text: string, count: number): (Record<string, any> | undefined)[] | null {
  try {
    const rulings = (JSON.parse(text) as { rulings?: unknown }).rulings;
    if (!Array.isArray(rulings)) return null;
    return Array.from({ length: count }, (_, i) => rulings.find((x: any) => x?.debate === i + 1));
  } catch {
    return null;
  }
}

export function parseRulings(text: string, count: number, found: LookupResult): RulesRuling[] | null {
  return rawRulings(text, count)?.map((r, i) => checkRuling(r, found.items[i] ?? { rules: [], cards: [] }, found.edition)) ?? null;
}

/** What to look up before deciding again: what Claude asked for, and any rule it cited without having its text. */
export function nextLookup(raw: Record<string, any> | undefined, found: LookupAnswer): LookupItem | null {
  const need = raw?.need ?? {};
  const cited = [...(Array.isArray(raw?.rules) ? raw!.rules : []), ...numbersIn(`${raw?.should ?? ''} ${raw?.explanation ?? ''}`)];
  const [item] = parseLookupItems([{ ...need, rules: [...cited, ...(Array.isArray(need.rules) ? need.rules : [])] }]);
  const rules = new Set(found.rules.map((r) => r.id));
  const cards = new Set(found.cards.flatMap((c) => cardNames(c.name)));
  const out: LookupItem = {
    ...item,
    rules: [...new Set(item.rules)].filter((id) => !rules.has(id)),
    cards: item.cards.filter((c) => !cards.has(c.toLowerCase())),
  };
  return out.rules.length + out.cards.length + out.terms.length + out.concepts.length ? out : null;
}

/** What came later goes first and nothing is repeated. Null when it brings nothing new. */
export function mergeAnswers(old: LookupAnswer, more: LookupAnswer): LookupAnswer | null {
  const fresh = <T>(a: T[] = [], b: T[] = [], key: (x: T) => string) => b.filter((x) => !a.some((y) => key(y) === key(x)));
  const rules = fresh(old.rules, more.rules, (r) => r.id);
  const cards = fresh(old.cards, more.cards, (c) => c.name);
  if (!rules.length && !cards.length) return null;
  const all = [...cards, ...old.cards];
  return {
    rules: [...rules, ...old.rules],
    cards: all,
    glossary: [...(old.glossary ?? []), ...fresh(old.glossary, more.glossary, (g) => g.term)],
    candidates: [...(old.candidates ?? []), ...fresh(old.candidates, more.candidates, (c) => c.name)].filter((c) => !all.some((x) => x.name === c.name)),
    notFound: [...new Set([...(old.notFound ?? []), ...(more.notFound ?? [])])],
  };
}

export interface CheckDeps {
  /** One Claude call; returns the answer's text. Throws on any failure. */
  ask: (req: { system: string; user: string; schema: object; effort: 'low' | 'medium' | 'high'; maxTokens: number }) => Promise<string>;
  lookup: (items: LookupItem[], table: TableCards) => Promise<LookupResult>;
}

/** The planner's items, plus the ideas read from the debate itself and the card a player named. */
export function completePlan(plan: LookupItem[], debates: NarrationRulesDebate[]): LookupItem[] {
  return plan.map((item, i) => {
    const d = debates[i];
    const told = d.ruling?.told;
    const said = conceptsIn(`${d.question} ${d.argued ?? ''} ${d.outcome} ${told ?? ''}`);
    return {
      ...item,
      cards: [...new Set([...(told && d.ruling?.ask === 'card' ? [told] : []), ...item.cards])],
      concepts: [...new Set<ConceptId>([...item.concepts, ...said])].slice(0, 16),
    };
  });
}

/** One ruling per debate, in order. Null when Claude answered in a form we cannot read. */
export async function checkDebates(input: CheckInput, deps: CheckDeps): Promise<RulesRuling[] | null> {
  const all = { ...input, debates: input.debates.slice(0, MAX_DEBATES) };
  const n = all.debates.length;
  if (!n) return [];
  const plan = parsePlan(
    await deps.ask({ system: PLAN_SYSTEM_PROMPT, user: buildPlanMessage(all), schema: PLAN_SCHEMA, effort: 'low', maxTokens: 6000 }),
    n,
  );
  if (!plan) return null;
  const table: TableCards = { decks: [...new Set((all.decks ?? []).flatMap((d) => [...d.commanders, ...d.decklist]))], seen: all.seen ?? [] };
  const decide = async (debates: NarrationRulesDebate[], found: LookupResult, last: boolean) =>
    rawRulings(
      await deps.ask({
        system: verdictSystemPrompt(input.language),
        user: buildVerdictMessage({ ...all, debates }, found, last),
        schema: VERDICT_SCHEMA,
        effort: 'high',
        maxTokens: 16000,
      }),
      debates.length,
    );

  const { edition, items: first } = await deps.lookup(completePlan(plan, all.debates), table);
  const found = Array.from({ length: n }, (_, i): LookupAnswer => first[i] ?? { rules: [], cards: [] });
  const raw = await decide(all.debates, { edition, items: found }, false);
  if (!raw) return null;
  const out = raw.map((r, i) => checkRuling(r, found[i], edition));

  // Not confirmed: look up what it asked for and decide again. A failure here keeps what is settled.
  for (let round = 1; round <= MAX_EXTRA_ROUNDS; round++) {
    const again = out.flatMap((r, i) => {
      const item = r.verdict === 'unconfirmed' ? nextLookup(raw[i], found[i]) : null;
      return item ? [{ i, item }] : [];
    });
    if (!again.length) break;
    try {
      const more = await deps.lookup(again.map((x) => x.item), table);
      const open = again.flatMap(({ i }, k) => {
        const merged = mergeAnswers(found[i], more.items[k] ?? { rules: [], cards: [] });
        if (merged) found[i] = merged;
        else raw[i] = undefined; // Nothing new to read: the answer would be the same.
        return merged ? [i] : [];
      });
      if (!open.length) break;
      const next = await decide(open.map((i) => all.debates[i]), { edition, items: open.map((i) => found[i]) }, round === MAX_EXTRA_ROUNDS);
      if (!next) break;
      open.forEach((i, k) => {
        raw[i] = next[k];
        if (next[k]) out[i] = checkRuling(next[k], found[i], edition);
      });
    } catch {
      break;
    }
  }
  // The answer a player gave stays with a debate that is still open.
  return out.map((r, i) => {
    const told = all.debates[i].ruling?.told;
    return r.verdict === 'unconfirmed' && told ? { ...r, told } : r;
  });
}
