/** Rules verdicts for a recap's debates: lookup, citations only from the excerpts, storage and scrubbing. */
import type { ComprehensiveRules, CrRule } from '@/rules/cr/parse';
import { type CheckInput, buildPlanMessage, buildVerdictMessage, checkContext, checkDebates, checkRuling, parsePlan, verdictSystemPrompt } from '@/services/labs/rulesCheck';
import { buildRoastUserMessage } from '@/services/labs/roastPrompt';
import type { Narration } from '@/services/narration';
import { visibleParts } from '@/services/narration';
import { ANALYSIS_SCHEMA, systemPrompt } from '@/services/recording/analysis';
import { scrubNarration } from '@/services/recording/formerPlayer';
import { quotesForPublish } from '@/services/recording/publishQuotes';
import { parseRecapPayload } from '@/services/recordings';
import { CONCEPTS, CONCEPT_IDS, type Concept, conceptsIn } from '@/services/rulesCheck/concepts';
import { buildRulesIndex, candidateCards, lookupRules, searchRules } from '@/services/rulesCheck/lookup';
import { newestRulesUrl } from '@/services/rulesCheck/source';
import { matchRulings, parseLookupItems, sanitizeRuling } from '@/services/rulesCheck/types';

jest.mock('@/services/db', () => ({ db: {} }));

// Made-up wording in the shape of the real rules (the official text is not kept in the repo).
const rule = (id: string, text: string, refs: string[] = []): CrRule => ({
  id, text, refs, examples: [], section: id.slice(0, 3), parent: /[a-z]$/.test(id) ? id.replace(/[a-z]+$/, '') : null,
});
const cr: ComprehensiveRules = {
  effectiveDate: '2026-11-06',
  chapters: [],
  sections: [{ id: '608', chapter: '6', title: 'Resolving' }, { id: '702', chapter: '7', title: 'Keywords' }, { id: '903', chapter: '9', title: 'Commander' }],
  rules: [
    rule('608.2', 'Steps for resolving a spell.'),
    rule('608.2b', 'A spell whose targets are all illegal does not resolve.'),
    rule('702.11', 'Hexproof'),
    rule('702.11b', 'Opponents cannot target this permanent.'),
    rule('903.9', 'Commanders changing zones.'),
    rule('903.9b', 'A commander going to a hand may go to the command zone instead.'),
  ],
  glossary: [{ term: 'Hexproof', text: 'A keyword.', refs: ['702.11'] }],
};
const idx = buildRulesIndex(cr);
const good = { verdict: 'table_wrong', should: 'Prossh stays.', explanation: 'Because.', rules: ['608.2b'], cards: [], confidence: 0.95 };
const found = { rules: [{ id: '608.2b', text: 'x' }], cards: [{ name: 'Path to Exile', type: '', oracle: '', rulings: [] }] };

describe('lookup', () => {
  it('finds rules by number, glossary term and words; a made-up number finds nothing', () => {
    const ids = (item: Partial<Parameters<typeof lookupRules>[1]>) => lookupRules(idx, { cards: [], terms: [], rules: [], concepts: [], ...item }, []).rules.map((r) => r.id);
    expect(ids({ rules: ['608.2b', '999.9z'] })).toEqual(['608.2b', '608.2']);
    expect(ids({ terms: ['hexproof'] })).toEqual(expect.arrayContaining(['702.11', '702.11b']));
    expect(searchRules(idx, 'commander to hand', 1)[0].id).toBe('903.9b');
    expect(ids({ terms: ['zzz'] })).toEqual([]);
  });

  it('takes the newest rules file from the page', () => {
    const u = (d: string) => `https://media.wizards.com/2026/downloads/MagicCompRules ${d}.txt`;
    expect(newestRulesUrl(`<a href="${u('20260901')}"><a href="${u('20261106')}"><a href="${u('20260301')}">`)).toMatch(/%2020261106\.txt$/);
    expect(newestRulesUrl('<p>new layout</p>')).toBeNull();
  });

  it('caps what a phone may ask for', () => {
    const [i] = parseLookupItems([{ cards: Array(40).fill('X'), terms: [3, ' hexproof '], rules: ['702.11.'], concepts: ['hexproof', 'nonsense', 'toString'] }]);
    expect(i).toEqual({ cards: Array(8).fill('X'), terms: ['hexproof'], rules: ['702.11'], concepts: ['hexproof'] });
    expect(parseLookupItems('no')).toEqual([]);
  });
});

describe('ideas behind a debate', () => {
  it.each([
    ['Gabo: con el descuento pago menos vida; el valor de maná es el impreso', ['mana_value', 'cost_reduction', 'pay_life']],
    ['Does the discount lower the life he pays?', ['cost_reduction', 'pay_life']],
    ['¿Cuánto vale la X si se lanza sin pagar?', ['x_value', 'alternative_cost']],
    ['El impuesto del comandante cuenta para el coste convertido', ['commander_tax', 'mana_value']],
    ['¿Se puede responder con el hechizo en la pila?', ['priority_stack']],
    ['Tiene antimaleficio, no puede ser objetivo', ['hexproof', 'targeting']],
    ['Arrolla y toque mortal: ¿cuánto daño pasa?', ['trample', 'deathtouch']],
    ['¿Se dispara cuando entra una ficha que es copia?', ['triggers', 'tokens', 'copying']],
    ['She takes an extra turn after this one', ['extra_turn']],
  ])('%s', (text, ids) => {
    expect(conceptsIn(text)).toEqual(expect.arrayContaining(ids));
  });

  it('holds rule numbers only, never the official text', () => {
    for (const id of CONCEPT_IDS) for (const r of (CONCEPTS[id] as Concept).rules) expect(r).toMatch(/^\d{3}\.\d+[a-z]*\*?$/);
  });

  it('an idea brings its rules although no word of the debate is in them', () => {
    const item = { cards: [], terms: [], rules: [], concepts: ['commander_zone' as const] };
    expect(lookupRules(idx, item, []).rules.map((r) => r.id)).toEqual(['903.9', '903.9b']);
  });

  it('finds the card in the decks when nobody named it: played ones first, both kinds, not lands', () => {
    const card = (name: string, oracle: string, type = 'Artifact') => ({ name, oracle, type, rulings: ['r'] });
    const deck = [
      card('Swamp Thing', '{T}, Pay 1 life: Add {B}.', 'Land'),
      card('Ruby', 'Red spells you cast cost {1} less to cast.'),
      card('Monument', 'Black creature spells you cast cost {1} less to cast.'),
      card('Citadel', 'If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.'),
      card('Bear', ''),
    ];
    const got = candidateCards({ cards: ['ruby'], terms: [], rules: [], concepts: ['cost_reduction', 'pay_life'] }, deck, ['Monument']);
    expect(got.map((c) => c.name)).toEqual(['Monument', 'Citadel', 'Swamp Thing']);
    expect(got[0].rulings).toEqual([]);
  });
});

describe('verdicts', () => {
  it('keeps only citations that were in the excerpts', () => {
    expect(checkRuling({ ...good, rules: ['608.2b', '702.99'], cards: ['path to exile', 'Shock'] }, found, '2026-11-06')).toMatchObject({
      verdict: 'table_wrong', rules: ['608.2b'], cards: ['Path to Exile'], edition: '2026-11-06',
    });
  });

  it.each([
    ['every rule number is invented', { ...good, rules: ['702.99'] }],
    ['a number from memory is in the text', { ...good, explanation: 'See 702.99b.' }],
    ['confidence is low', { ...good, confidence: 0.5 }],
    ['there is no "what should have happened"', { ...good, should: ' ' }],
    ['Claude skipped the debate', undefined],
  ])('could not confirm when %s', (_why, raw) => {
    expect(checkRuling(raw, found, null)).toMatchObject({ verdict: 'unconfirmed', rules: [], should: '' });
  });

  it('a double-faced card named by one face still counts', () => {
    const dfc = { rules: [], cards: [{ name: 'Archangel Avacyn // Avacyn, the Purifier', type: '', oracle: '', rulings: [] }] };
    expect(checkRuling({ ...good, rules: [], cards: ['Archangel Avacyn'] }, dfc, null)).toMatchObject({ verdict: 'table_wrong', cards: [dfc.cards[0].name] });
  });

  it('a card\'s own text may settle it without a rule number', () => {
    expect(checkRuling({ ...good, rules: [], cards: ['Path to Exile'] }, found, null).verdict).toBe('table_wrong');
  });

  it('plans, looks up, then decides from the excerpts, one ruling per debate', async () => {
    const asks: string[] = [];
    const answers = [
      { items: [{ debate: 2, cards: [], terms: ['hexproof'], rules: [] }, { debate: 1, cards: ['Path to Exile'], terms: [], rules: ['608.2b'] }] },
      { rulings: [{ ...good, debate: 1 }] },
    ];
    const lookup = jest.fn(async (items: any[]) => ({ edition: '2026-11-06', items: items.map(() => found) }));
    const out = await checkDebates(
      { debates: [{ question: 'Q1', argued: 'A1', outcome: 'O1' }, { question: 'Q2', outcome: 'O2' }], plays: ['Gabo cast X'], language: 'es' },
      { ask: async (r) => { asks.push(r.user); return JSON.stringify(answers[asks.length - 1]); }, lookup },
    );
    expect(lookup.mock.calls[0][0].map((i: any) => i.cards)).toEqual([['Path to Exile'], []]);
    expect(asks[1]).toMatch(/Q1[\s\S]*A1[\s\S]*O1[\s\S]*608\.2b x[\s\S]*Gabo cast X/);
    expect(out!.map((r) => r.verdict)).toEqual(['table_wrong', 'unconfirmed']);
  });

  it('unreadable answers give null, not a guess', async () => {
    expect(parsePlan('nope', 1)).toBeNull();
    const input = { debates: [{ question: 'Q', outcome: 'O' }], plays: [], language: 'en' as const };
    expect(await checkDebates(input, { ask: async () => 'nope', lookup: jest.fn() })).toBeNull();
    expect(buildVerdictMessage(input, { edition: null, items: [] })).toMatch(/nothing found/);
  });

  it('the prompt forbids answering from memory and copying the rules', () => {
    expect(verdictSystemPrompt('es')).toMatch(/Never fill a gap from memory[\s\S]*never copy more than ten words[\s\S]*Spanish \(Mexico\)/);
  });
});

describe('looking again', () => {
  const none = { cards: [], concepts: [], terms: [], rules: [] };
  const open = { ...good, verdict: 'unconfirmed', should: '', rules: [], confidence: 0.4, missing: 'We do not know which card gave the discount.', ask: 'card', options: ['Monument', 'Medallion'] };
  const more = { rules: [{ id: '202.3', text: 'y' }], cards: [] };
  const input: CheckInput = { debates: [{ question: 'Q1', outcome: 'O1' }, { question: 'Q2', outcome: 'O2' }], plays: [], language: 'en' };
  const script = (answers: unknown[], lookups: unknown[]) => {
    const asks: string[] = [];
    const lookup = jest.fn(async () => {
      const next = lookups.shift();
      if (!next) throw new Error('down');
      return { edition: null, items: next } as any;
    });
    return { asks, lookup, deps: { ask: async (r: any) => { asks.push(r.user); return JSON.stringify(answers[asks.length - 1]); }, lookup } };
  };
  const plan = { items: [1, 2].map((debate) => ({ debate, ...none })) };

  it('fetches what it asked for and decides only the open debate again', async () => {
    const s = script(
      [plan, { rulings: [{ ...good, debate: 1 }, { ...open, debate: 2, need: { ...none, rules: ['202.3'], cards: ['Monument'] } }] }, { rulings: [{ ...good, debate: 1, rules: ['202.3'] }] }],
      [[found, found], [more]],
    );
    const out = await checkDebates(input, s.deps);
    expect(out!.map((r) => [r.verdict, r.rules])).toEqual([['table_wrong', ['608.2b']], ['table_wrong', ['202.3']]]);
    expect((s.lookup.mock.calls as any)[1][0]).toEqual([{ ...none, rules: ['202.3'], cards: ['Monument'] }]);
    expect(s.asks[2]).toMatch(/Q2[\s\S]*202\.3 y[\s\S]*608\.2b x/);
    expect(s.asks[2]).not.toMatch(/Q1/);
  });

  it('a rule cited without its text is looked up, not thrown away', async () => {
    const s = script([plan, { rulings: [{ ...good, debate: 1 }, { ...good, debate: 2, rules: ['202.3'], need: none }] }, { rulings: [{ ...good, debate: 1, rules: ['202.3'] }] }], [[found, found], [more]]);
    expect((await checkDebates(input, s.deps))![1]).toMatchObject({ verdict: 'table_wrong', rules: ['202.3'] });
  });

  it('stops after two more looks, when nothing new is found, and when a look fails; what is missing stays', async () => {
    const need = (id: string) => ({ rulings: [{ ...open, debate: 1, need: { ...none, rules: [id] } }] });
    const one: CheckInput = { ...input, debates: [{ question: 'Q', outcome: 'O' }] };
    const rule = (id: string) => [{ rules: [{ id, text: 't' }], cards: [] }];
    const s = script([plan, need('100.1'), need('100.2'), need('100.3'), need('100.4')], [[found], rule('100.1'), rule('100.2'), rule('100.3')]);
    expect(await checkDebates(one, s.deps)).toEqual([
      expect.objectContaining({ verdict: 'unconfirmed', rules: [], missing: open.missing, ask: 'card', options: ['Monument', 'Medallion'] }),
    ]);
    expect(s.asks).toHaveLength(4);
    expect(s.asks[3]).toMatch(/last look/);
    const same = script([plan, need('100.1')], [[found], [found]]);
    expect((await checkDebates(one, same.deps))![0].ask).toBe('card');
    expect(same.asks).toHaveLength(2);
    expect((await checkDebates(input, script([plan, { rulings: [{ ...good, debate: 1 }, { ...open, debate: 2, need: { ...none, rules: ['1.1'] } }] }], [[found, found]]).deps))!.map((r) => r.verdict)).toEqual(['table_wrong', 'unconfirmed']);
  });

  it('the card a player named goes to both steps and stays while the debate is open', async () => {
    const told: CheckInput = { ...input, debates: [{ question: 'Q', outcome: 'O', ruling: { ...(open as any), rules: [], cards: [], edition: null, told: 'Training Grounds' } }] };
    const s = script([plan, { rulings: [{ ...open, debate: 1, need: none }] }], [[found]]);
    const [r] = (await checkDebates(told, s.deps))!;
    expect((s.lookup.mock.calls as any)[0][0][0].cards).toEqual(['Training Grounds']);
    expect(s.asks[0]).toMatch(/the card\): Training Grounds/);
    expect(r).toMatchObject({ verdict: 'unconfirmed', told: 'Training Grounds' });
  });

  it('the planner sees the decklists, the lines and the life changes with a known cause', () => {
    const match: any = {
      players: [{ player: 'Gabo', commanders: ['Sheoldred'], decklist: ["Bolas's Citadel"] }],
      events: [{ id: 'e1', type: 'life', player: 'Gabo', delta: -4 }, { id: 'e2', type: 'life', player: 'Gabo', delta: -1 }],
    };
    const ctx = checkContext(match, [], [{ event_id: 'e1', source_player: 'Gabo', source_card: "Bolas's Citadel" }]);
    expect(ctx).toMatchObject({ log: ["Gabo −4 (life): Bolas's Citadel of Gabo"], seen: ["Bolas's Citadel"] });
    expect(buildPlanMessage({ ...input, ...ctx })).toMatch(/Gabo −4[\s\S]*# Decklists\n- Gabo \(commander: Sheoldred\): Bolas's Citadel/);
    expect(checkContext(null, [], []).decks).toEqual([]);
    const card = { name: "Bolas's Citadel", type: 'Artifact', oracle: 'o', rulings: [], cost: '{3}{B}{B}{B}', manaValue: 6 };
    expect(buildVerdictMessage({ ...input, ...ctx }, { edition: null, items: [{ rules: [], cards: [], candidates: [card] }] })).toMatch(
      /could be it\nBolas's Citadel \{3\}\{B\}\{B\}\{B\} — Artifact — mana value as printed: 6 \(in the deck of Gabo\)/,
    );
  });
});

describe('storage', () => {
  const debate = { question: 'Does "it was already on the stack" matter to Gabo?', argued: 'Gabo: no', outcome: 'Gabo lost it', ruling: sanitizeRuling({ ...good, should: 'Gabo keeps it.' })! };

  it('saves what was argued and the ruling; a broken ruling is dropped, an older phone still works', () => {
    const save = (d: unknown) => (parseRecapPayload({ headline: 'h', narrative: 'n', rules_debates: [d] }) as any).rules_debates[0];
    expect(save(debate)).toEqual(debate);
    expect(save({ question: 'q', outcome: 'o', ruling: { verdict: 'sure' } })).toEqual({ question: 'q', outcome: 'o' });
  });

  it('what is missing is kept only on an unconfirmed ruling, trimmed, and cleaned of names', () => {
    const asked = { verdict: 'unconfirmed', missing: 'Which card did Gabo use?', ask: 'card', options: ['A', 'B', 'C', 'D', 'E'], told: 'x'.repeat(300) };
    const r = sanitizeRuling(asked)!;
    expect(r).toMatchObject({ missing: asked.missing, ask: 'card', options: ['A', 'B', 'C', 'D'] });
    expect(r.told).toHaveLength(200);
    expect(sanitizeRuling({ ...good, ...{ missing: 'm', ask: 'card' } })).not.toHaveProperty('missing');
    expect(sanitizeRuling({ verdict: 'unconfirmed', ask: 'nothing', options: ['A'] })).toEqual(expect.not.objectContaining({ options: ['A'] }));
    const gone = scrubNarration({ headline: '', narrative: '', keyMoments: [], rulesDebates: [{ question: 'q', outcome: 'o', ruling: r }], speakers: [] }, 'Gabo');
    expect(JSON.stringify(gone.rulesDebates)).not.toMatch(/Gabo/);
  });

  it('a ruling lands only on the debate it was written for, not on a newer draft', () => {
    const now = [{ id: '0', question: 'a', outcome: 'x' }, { id: 'dx1', question: 'b', outcome: 'y' }];
    const saved = matchRulings(now, [{ id: 'dx1', question: 'b', ruling: good }, { id: '0', question: 'b', ruling: good }], 'now')!;
    expect([...saved]).toEqual([['dx1', expect.objectContaining({ verdict: 'table_wrong', checked_at: 'now' })]]);
    expect(matchRulings(now, [{ id: 'dx1', question: 'old b', ruling: good }, null], 'now')).toBeNull();
    expect(matchRulings(now, 'x', 'now')).toBeNull();
  });

  it('reads, publishing and account deletion keep the ruling and clean its text', () => {
    const base = { headline: '', narrative: '', keyMoments: [], rulesDebates: [debate], speakers: [] };
    expect(visibleParts(base, []).debates[0]).toMatchObject({ id: '0', argued: 'Gabo: no', ruling: { rules: ['608.2b'] } });
    const published = quotesForPublish({ ...base, approvedParticipationIds: new Set(), approvedNames: new Set(), annotations: [] }).rulesDebates[0];
    expect(published.question).toContain('[…]');
    expect(published.ruling).toEqual(debate.ruling);
    const gone = JSON.stringify(scrubNarration(base, 'Gabo').rulesDebates);
    expect(gone).not.toMatch(/Gabo/);
    expect(gone).toMatch(/Former player keeps it/);
  });
});

it('the analysis records what was argued and does not judge it', () => {
  expect(ANALYSIS_SCHEMA.properties.rules_debates.items.required).toContain('argued');
  expect(systemPrompt('en')).toMatch(/never say or hint there whether it was correct/);
});

it('the roast is told who was wrong, and not to pick a side when it could not be confirmed', () => {
  const msg = (ruling: unknown) =>
    buildRoastUserMessage({ headline: 'h', paragraphs: [], moments: [], debates: [{ id: '0', question: 'q', outcome: 'o', ruling }] } as unknown as Narration, [], 'short', 'en');
  expect(msg(good)).toMatch(/table was WRONG\. Prossh stays/);
  expect(msg({ ...good, verdict: 'unconfirmed' })).toMatch(/could not be confirmed/);
});
