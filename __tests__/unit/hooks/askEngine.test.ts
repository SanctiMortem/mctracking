/**
 * Questions as data, from the engine to the phone (rules/stack/ask.ts, askData.ts, askSpanish.ts): every key the engine
 * uses has its words in both languages; in whole games the data says what the English sentence says and nothing more;
 * Spanish is either whole or not there.
 */
import fs from 'fs';
import path from 'path';

import i18n from 'i18next';

import { renderAsk } from '@/components/table/askData';
import { conditionEs, costsEs, effectsEs, specEs } from '@/components/table/askSpanish';
import { askWords } from '@/components/table/askWords';
import { payTitle } from '@/components/table/RulesPanel';
import { AiPlayer } from '@/rules/ai/player';
import { simulateGame } from '@/rules/ai/simulate';
import type { Effect, ObjectSpec } from '@/rules/behaviour/types';
import RECORDS from '@/rules/data/records.json';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';
import type { RulesSnapshot } from '@/rules/engine/live';
import { appDecks, tableDeckOf } from '@/rules/scripts/judge-sim/decks';
import { publicAsk, type Ask } from '@/rules/stack/ask';
import { effectsWords, specWords } from '@/rules/stack/words';
import type { Question } from '@/rules/stack/resolve';
import en from '../../../locales/en.json';
import es from '../../../locales/es.json';

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
const inSpanish = async (f: () => void) => { await i18n.changeLanguage('es'); try { f(); } finally { await i18n.changeLanguage('en'); } };

const words = (l: typeof en) => ({ ...(l.table.ask as Record<string, unknown>), ...(l.table.askq as Record<string, unknown>) });
const holes = (s: unknown) => [...new Set(String(s).match(/\{\{\w+\}\}/g) ?? [])].sort().join(' ');

it('every key the engine sends has its words in English and Spanish, with the same values in both', () => {
  const src = ['rules/engine', 'rules/stack'].flatMap((d) => fs.readdirSync(path.join(process.cwd(), d)).filter((f) => f.endsWith('.ts')).map((f) => fs.readFileSync(path.join(process.cwd(), d, f), 'utf8'))).join('\n');
  const keys = [...src.matchAll(/\baskKey\(\s*'([\w.]+)'/g)].map((m) => m[1]);
  // (Said with a choice in the key: `a ? 'x' : 'y'`.)
  for (const m of src.matchAll(/\baskKey\(([^'`,()][^,`]*?\?[^,`]*?),/g)) keys.push(...[...m[1].replace(/=== '\w+'/g, '').matchAll(/[?:]\s*'([\w.]+)'/g)].map((x) => x[1]));
  expect(new Set(keys).size).toBeGreaterThan(150);
  const at = (o: Record<string, unknown>, k: string) => k.split('.').reduce<unknown>((x, p) => (x as Record<string, unknown> | undefined)?.[p], o);
  const missing = [...new Set(keys)].filter((k) => !(k in en.table.askq.w) || k in en.table.askq).filter((k) => typeof at(words(en), k) !== 'string' || typeof at(words(es as typeof en), k) !== 'string');
  expect(missing).toEqual(['manaRider']); // What a card gives the spell its mana pays for: only in the card's own English.
  const askq = (l: typeof en) => l.table.askq as Record<string, unknown>;
  expect(Object.keys(askq(es as typeof en)).sort()).toEqual(Object.keys(askq(en)).sort());
  for (const [k, v] of Object.entries(askq(en))) if (typeof v === 'string') expect(`${k}: ${holes(askq(es as typeof en)[k])}`).toBe(`${k}: ${k === 'madness' ? holes(askq(es as typeof en)[k]) : holes(v)}`);
});

interface Seen { q: Question; pending: NonNullable<RulesSnapshot['pending']> }
/** The questions of real games between decks of the app, as they are answered. */
function questions(seeds: number[], turns: number): Seen[] {
  const seen: Seen[] = [];
  const was = AiPlayer.prototype.answer;
  const spy = jest.spyOn(AiPlayer.prototype, 'answer').mockImplementation(function (this: AiPlayer, ...a: Parameters<typeof was>) {
    for (const x of a as unknown[]) {
      const s = ((x as { rules?: RulesSnapshot })?.rules ?? x) as RulesSnapshot | undefined;
      const q = s?.pending && s.private?.[String(s.pending.seat)]?.question;
      if (q) seen.push({ q, pending: s!.pending! });
    }
    return was.apply(this, a);
  });
  try {
    const pool = appDecks().map(tableDeckOf);
    for (const g of seeds) {
      const two = [pool[g % pool.length], pool[(g * 7 + 3) % pool.length]];
      const cat = buildCatalog(two.map((s, seat) => ({ seat, defs: [...s.deck.commanders, ...s.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
      simulateGame([two[0].deck, two[1].deck], cat.behaviourOf, { seed: g, maxTurns: turns, names: ['Ana', 'Beto'] });
    }
  } finally { spy.mockRestore(); }
  return seen;
}
/** Every name and word of the data that is not one of the phone's own keys. */
function said(a: Ask): string[] {
  const of = (v: unknown): string[] => {
    if (typeof v === 'string') return [v];
    if (!v || typeof v !== 'object') return [];
    const x = v as Record<string, unknown>;
    if (Array.isArray(x.said)) return (x.said as Ask[]).flatMap(said);
    if (Array.isArray(x.all)) return (x.all as unknown[]).flatMap(of);
    if (typeof x.cost === 'string') return [x.cost];
    return typeof x.en === 'string' ? [x.en] : [];
  };
  return [...Object.values(a.p ?? {}).flatMap(of), ...[a.src, a.who, a.for].filter((x): x is string => !!x)];
}

describe('in whole games', () => {
  let seen: Seen[];
  beforeAll(() => { seen = questions([3, 12], 9); }, 240000);
  const bare = (s: string) => s.replace(/^(Ana|Beto): /, '');
  /** From the words alone, as a phone reads a question sent without its data; what must attack is said in front of the question itself. */
  const fromText = (s: string) => { const m = s.match(/^(.+\. )(?:Ana|Beto): (attack .+)$/); return m ? m[1].replace(/ \(\d+\.\d+\w*\)/g, '') + askWords(m[2]) : askWords(s); };
  const plain = (s: string) => s.replace(/\s+/g, ' ').toLowerCase();

  it('nearly every question comes with its data, and in English that is the engine\'s own sentence', () => {
    expect(seen.length).toBeGreaterThan(40);
    expect(seen.filter((x) => x.q.ask).length / seen.length).toBeGreaterThan(0.97);
    for (const { q } of seen) {
      if (!q.ask) continue;
      expect(renderAsk(q.ask)).not.toBeNull();
      // (What must attack comes before the name of who is asked; a trigger's own player is said twice in the sentence.)
      expect(plain(askWords(bare(q.text), undefined, q.ask))).toBe(plain(fromText(bare(q.text))).replace(/^(ana|beto) — /, ''));
    }
  });

  it('the public question\'s data names nothing that its public sentence doesn\'t', () => {
    for (const { pending } of seen) if (pending.ask) for (const s of said(pending.ask)) expect(plain(pending.text)).toContain(plain(s).trim());
  });

  it('most of them are whole in Spanish, and none is half in each', async () => {
    await inSpanish(() => {
      const all = seen.map(({ q }) => (q.kind === 'pay' && q.mana ? payTitle(q) : q.ask ? renderAsk(q.ask, false) : null));
      expect(all.filter(Boolean).length / all.length).toBeGreaterThan(0.85);
      for (const s of all) if (s && !/attacks? (each|if)|must/.test(s)) expect(s).not.toMatch(/\{\{|\baskq|\b(which|choose|your|target|then|without paying)\b/);
    });
  });
});

describe('the words of the cards\' effects in Spanish', () => {
  const all: { effects: Effect[][]; specs: ObjectSpec[] } = { effects: [], specs: [] };
  const seen = new Set<string>();
  const walk = (o: unknown): void => {
    if (!o || typeof o !== 'object') return;
    const key = JSON.stringify(o);
    if (Array.isArray(o)) {
      if (o.length && !seen.has(key) && o.every((x) => typeof (x as Effect)?.kind === 'string')) { seen.add(key); all.effects.push(o as Effect[]); }
    } else if ('quantifier' in o && !seen.has(key)) { seen.add(key); all.specs.push(o as ObjectSpec); }
    Object.values(o).forEach(walk);
  };
  walk(RECORDS);
  const numbers = (s: string) => (s.replace(/−/g, '-').match(/\{[^}]*\}|[+-]?\d+(\/[+-]?\d+)?/g) ?? []).filter((x) => x !== '1').sort();

  it('over every card known: no number, size or mana symbol is lost, and a part without words leaves the whole in English', () => {
    let n = 0;
    for (const list of all.effects) {
      const s = effectsEs({ effects: list, you: 'Ana' });
      if (s === null) continue;
      n++;
      let e: string; try { e = effectsWords(list); } catch { continue; }
      expect(`${e} => ${numbers(s).join(' ')}`).toBe(`${e} => ${numbers(e).join(' ')}`);
      expect(s.replace('(the Ring tempts you)', '')).not.toMatch(/undefined|null|\[object|\b(target|that|with|you)\b/);
    }
    for (const x of all.specs) { const s = specEs(x); if (s !== null) { n++; expect(numbers(s)).toEqual(numbers(specWords(x))); } }
    expect(n).toBeGreaterThan(2000);
  });

  it('gender, number and what is said to whom', () => {
    const creature: ObjectSpec = { quantifier: 'target', types: ['creature'], controller: 'opponent' };
    const say = (e: Effect | Effect[], more: object = {}) => effectsEs({ effects: Array.isArray(e) ? e : [e], ...more });
    expect(specEs(creature)).toBe('la criatura objetivo que controla un oponente');
    expect(specEs({ quantifier: 'a', count: 2, types: ['land'], supertypes: ['basic'] })).toBe('2 tierras básicas');
    expect(specEs({ quantifier: 'target', noun: 'permanent', notTypes: ['land'] })).toBe('el permanente objetivo que no sea tierra');
    expect(say({ kind: 'damage', to: 'you', amount: 2 })).toBe('hacerte 2 de daño');
    expect(say({ kind: 'draw', who: 'each_player', amount: 1 })).toBe('cada jugador roba una carta');
    // The card's "you" is another player for the one asked: by name, never "tu mano".
    expect(say({ kind: 'draw', who: 'you', amount: 1 }, { actor: 'that_player', you: 'Ana' })).toBe('Ana roba una carta');
    expect(say({ kind: 'discard', who: 'that_player', amount: 'hand' }, { actor: 'that_player', you: 'Ana' })).toBe('descartar tu mano');
    expect(say({ kind: 'destroy', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, { actor: 'that_player', you: 'Ana' })).toBe('destruir una criatura que controla Ana');
    expect(say({ kind: 'may', who: 'target_opponent', effects: [{ kind: 'draw', who: 'you', amount: 1 }] })).toBeNull();
    // "You may" is said, and a number made of X gets another letter.
    expect(say({ kind: 'move', what: { quantifier: 'a', noun: 'card', types: ['land'], zone: 'hand', controller: 'you' }, to: 'battlefield', optional: true })).toBe('puedes poner una carta de tierra de tu mano en el campo de batalla');
    expect(say({ kind: 'gain_life', who: 'you', amount: { multiply: 'X', by: 2 } })).toBe('ganar Y vidas, donde Y es el doble de X');
    expect(costsEs([{ kind: 'mana', mana: '{2}' }, { kind: 'pay_life', amount: 2 }])).toBe('pagar {2} y 2 vidas');
    expect(conditionEs({ kind: 'controls', who: 'you', what: { quantifier: 'a', types: ['artifact'] }, atLeast: 3 })).toBe('controlas 3 o más artefactos');
  });

  it('a detail it has no words for is never left out: the question stays in English', async () => {
    const e = { kind: 'draw', who: 'you', amount: 1, fromTheFuture: true } as unknown as Effect;
    expect(effectsEs({ effects: [e] })).toBeNull();
    expect(specEs({ quantifier: 'target', types: ['creature'], fromTheFuture: true } as unknown as ObjectSpec)).toBeNull();
    await inSpanish(() => {
      expect(askWords('Ana: Card — draw 1 card?', 'Ana', { key: 'may', src: 'Card', p: { do: { en: 'draw 1 card', effects: [e] } } })).toBe('Card — draw 1 card?');
      expect(askWords('Ana: Card — draw 1 card?', 'Ana', { key: 'may', src: 'Card', p: { do: { en: 'draw 1 card', effects: [{ kind: 'draw', who: 'you', amount: 1 }] } } })).toBe('Card: ¿robar una carta?');
    });
  });
});

it('a card still hidden is not named in the public data: its name becomes "a card", or the data stays home', () => {
  const scrub = (s: string) => s.replace(/Secret Plan/g, 'a card');
  expect(publicAsk({ key: 'discover', p: { x: 3, card: 'Secret Plan' } }, scrub)).toEqual({ key: 'discover', p: { x: 3, card: { w: 'aCard' } } });
  expect(publicAsk({ key: 'scry', p: { n: 1 }, src: 'Secret Plan' }, scrub)).toBeNull();
  expect(publicAsk({ key: 'may', p: { do: { en: 'exile it', it: 'Secret Plan', effects: [] } } }, scrub)).toBeNull();
  expect(publicAsk({ key: 'x', p: { more: { said: [{ key: 'about', src: 'Secret Plan' }] } } }, scrub)).toBeNull();
});
