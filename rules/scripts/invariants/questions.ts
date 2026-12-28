/** Question truth: what a player is offered can be chosen, what they are asked after is shown to them, and it can be taken back. */
import { skipsAsks } from '../../engine/asks';
import { apply } from '@/game/core';
import type { TableEvent, TableState } from '@/game/types';
import { rngOf } from '@/rules/ai/types';
import { offered as onOffer } from '@/rules/engine/handAnswer';
import { rulesStep, type RulesAction } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';
import type { Answer, Question } from '@/rules/stack/resolve';
import { apart, things } from './canon';
import { byHand, nameIn, snap, type Check } from './types';

/** A few different answers the question itself says may be given (never one that breaks a limit it states). */
export function offered(q: Question): Answer[] {
  const plain = defaultAnswer(q, rngOf(3));
  switch (q.kind) {
    case 'may': return [false, true];
    case 'pay': return [false];
    case 'choose_objects': {
      if (q.total || q.distinct || q.preset?.length || q.forced) return [plain];
      if (q.allOrNone) return [[], q.among.slice(0, q.max), q.among.slice(-q.max)];
      const n = Math.max(q.min, Math.min(1, q.max)), out = [plain, q.among.slice(0, n), q.among.slice(-n)];
      if (q.max > n) out.push(q.among.slice(0, Math.min(q.max, q.among.length)));
      return out;
    }
    case 'choose_option': return [...new Set([0, q.options.length - 1, Math.floor(q.options.length / 2)])];
    case 'search': return q.total || q.distinct || !q.among.length ? [plain] : [plain, q.among.slice(0, 1), q.among.slice(-1), ...(q.min ? [] : [[]])].filter((a) => !q.min || (a as string[]).length >= q.min);
    case 'number': return q.max !== undefined ? [plain, q.min ?? 0, q.max] : [plain];
    case 'order_items': return [q.items.map((i) => i.id), q.items.map((i) => i.id).reverse()];
    case 'dig': { const take = (x: string[]) => ({ top: x, away: q.cards.filter((c) => !x.includes(c)) }); return [plain, take(q.fit.slice(0, Math.min(q.max, q.fit.length))), take(q.fit.slice(q.fit.length - q.min))]; }
    case 'order_library': return [{ top: q.cards, away: [] }, { top: [], away: q.cards }];
    case 'choose_modes': { const open = q.options.map((_, i) => String(i)).filter((i) => !q.unavailable?.[i]); return [plain, open.slice(0, Math.max(1, q.min)), open.slice(-Math.max(1, q.min))]; }
    case 'divide': return q.all ? [q.all.map((x) => x.preset), q.preset] : [q.preset];
    default: return [plain];
  }
}

const once = (xs: Answer[]) => xs.filter((x, i) => xs.findIndex((y) => JSON.stringify(y) === JSON.stringify(x)) === i);
const table = (e: TableEvent) => e.type !== 'rules';

/** An error inside the engine is shown as "got stuck": the game goes on by hand, and nothing else here would notice. */
export const goesOn: Check = {
  name: 'the engine goes on', asserts: 'no step ends with the engine stuck on something', rules: '608.2, 117.5',
  run: (s, say) => { if (s.now?.stuck && !s.was?.stuck) say('stuck', JSON.stringify(s.now.stuck).slice(0, 200)); },
};

export const questionTruth: Check = {
  name: 'a question means what it says', deep: true, rules: '608.2c-d, 601.2c, 121.2',
  asserts: 'every choice offered is accepted, its limits can be met, two choices never read the same, and what was drawn, milled or found before it is shown with it',
  run: (s, say) => {
    const p = s.now?.pending, q = p && s.now!.private[String(p.seat)]?.question;
    if (!p || !q || s.now!.stuck) return;
    const head = `"${q.text}"`;
    if ('min' in q && 'max' in q && q.min !== undefined && q.max !== undefined && q.max < q.min) say('limits that cross', `${head}: ${q.min} to ${q.max}`);
    if (q.kind === 'choose_objects') {
      if (new Set(q.among).size !== q.among.length) say('the same thing offered twice', head);
      if (q.among.length < q.min) say('fewer choices than must be chosen', `${head}: ${q.among.length} for ${q.min}`);
      // (Of a hand it is asked all the same, or the others read off it that nothing there fits; unless the one asked chose to skip those: engine/asks.ts.)
      if (!q.among.length && !(q.min === 0 && !skipsAsks(s.now, p.seat) && /\bhands?\b/.test(q.text))) say('nothing to choose from', head);
    }
    if (q.kind === 'choose_option' && !q.piles) { const two = q.options.find((o, i) => q.options.indexOf(o) !== i); if (two !== undefined) say('two choices that read the same', `${head}: "${two}" twice`); }
    if (q.kind === 'order_items') { const two = q.items.find((x, i) => q.items.findIndex((y) => y.label === x.label) !== i); if (two && new Set(q.items.map((x) => x.label)).size === 1) say('an order asked of things that read the same', `${head}: "${two.label}"`); }
    // Two triggers to put in order that read the same but don't do the same: aimed at different things, or about different ones.
    if (q.kind === 'order_items') {
      const of = (id: string) => { const i = [...s.now!.stack.pendingTriggers, ...s.now!.stack.items].find((x) => x.id === id); return i && JSON.stringify([Object.values(i.targets), i.effects]); };
      const two = q.items.find((x, i) => q.items.some((y, j) => j > i && y.label === x.label && of(x.id) !== of(y.id)));
      if (two) say('different things that read the same', `${head}: "${two.label}"`);
    }
    // A number with no limit said: one far too big has to be refused, or lead to something that can still be done.
    if (q.kind === 'number' && !q.secret && q.max === undefined) {
      const r = rulesStep(s.after, { kind: 'answer', seat: p.seat, answer: 97 }, s.behaviourOf, rngOf(3)), then = r.error ? null : r.events.reduce(apply, s.after), of = then && snap(then)?.pending, next = of && snap(then!)!.private[String(of.seat)]?.question;
      if (next?.kind === 'choose_objects' && next.min === 0 && next.among.length && next.total && rulesStep(then!, { kind: 'answer', seat: of!.seat, answer: next.among.slice(0, next.max) }, s.behaviourOf, rngOf(3)).error) say('a number nothing can pay', `${head} took 97, and then not even everything offered is enough`);
    }
    const got = once(offered(q)).map((answer) => ({ answer, r: rulesStep(s.after, { kind: 'answer', seat: p.seat, answer }, s.behaviourOf, rngOf(3)) }));
    // (Refused with the question's own words, "at most one creature and one land card", or by an answer that says it cancels.)
    const fair = (g: (typeof got)[number]) => /choose at most/.test(g.r.error ?? '') || ('none' in q && /cancel/i.test(q.none ?? '') && Array.isArray(g.answer) && !g.answer.length);
    for (const g of got) if (g.r.error && !fair(g) && !/isn't covered by the mana paid/.test(g.r.error) && !(p.kind === 'replay' && 'targets' in p.action && p.action.targets)) { say(`an offered answer refused (${q.kind})`, `${head}: ${JSON.stringify(g.answer).slice(0, 80)} → ${g.r.error}`); return; }
    // What every answer has in common at its beginning had happened when the question came (608.2c): they have to know it.
    if (p.kind !== 'resolve' || got.length < 2) return;
    // Yes or no, with nothing different after either: there was nothing to choose (608.2d).
    // (What is in a hand is its player's to know, so they are asked with nothing there; "each" may be none.)
    if (q.kind === 'may' && !/from (your|their) hand|\beach\b|change the target/.test(q.text) && got.every((g) => !g.r.error)) {
      const ends = got.map((g) => g.r.events.reduce(apply, s.after)), left = ends.map((t) => { const n = snap(t); return n?.pending || n?.stuck ? null : JSON.stringify([things(t, s.behaviourOf), { ...n?.overlay, memory: null }, n?.stack.items.length, n?.stack.pendingTriggers.length]); });
      if (left.every((x) => x !== null && x === left[0]) && got[0].r.events.length === got[1].r.events.length) say('a choice that changes nothing', head);
    }
    const runs = got.map((g) => g.r.events.filter(table)), texts = runs.map((r) => r.map((e) => JSON.stringify(e)));
    if (new Set(texts.map((x) => x.join())).size < 2) return;
    let n = 0;
    while (texts.every((x) => x[n] !== undefined && x[n] === texts[0][n])) n++;
    const before = runs[0].slice(0, n);
    const drew = before.filter((e) => e.type === 'draw' && e.seat === q.seat && s.after.players[q.seat].zones.library.length), milled = before.filter((e) => e.type === 'mill');
    if (drew.length && !q.drawn?.length) say('asked before what they drew is shown', head);
    const seen = [...new Set(before.flatMap((e) => (e.type === 'reveal' ? e.iids : [])))], here = 'among' in q ? q.among : 'cards' in q ? q.cards : [];
    const told = `${q.text} ${q.drawn?.join() ?? ''} ${q.milled?.join() ?? ''} ${q.revealed?.join() ?? ''}`, untold = seen.filter((x) => !here.includes(x) && !told.includes(nameIn(s.after, x).split(' // ')[0]));
    if (untold.length) say('asked before what was revealed is shown', `${head}: ${untold.map((x) => nameIn(s.after, x)).join(', ')}`);
    if (milled.length && !q.milled?.length) say('asked before what was milled is shown', head);
  },
};

/** 701.9, 701.21, 118.3: what a question asks a player to do with their cards, done on the table instead, is the answer; never both. */
export const handIsAnswer: Check = {
  name: 'done by hand is the answer', deep: true, rules: '701.9a, 701.21a, 118.3, 608.2c',
  asserts: 'moving (or tapping) by hand what choosing it would move leaves the table the answer leaves, and a card moved elsewhere meanwhile is offered no longer',
  run: (s, say) => {
    const p = s.now?.pending, q = p && s.now!.private[String(p.seat)]?.question;
    if (!p || !q || s.now!.stuck || p.kind === 'combat' || p.kind === 'targets') return;
    const cards = onOffer(q).filter((x) => s.after.cards[x]);
    if (!cards.length) return;
    const head = `"${q.text}"`, step = (action: RulesAction) => rulesStep(s.after, action, s.behaviourOf, rngOf(3));
    const chosen = (a: Answer): string[] => (Array.isArray(a) ? (a as string[]) : a && typeof a === 'object' && 'top' in a ? (q.kind === 'order_library' ? a.away : a.top) : []);
    const answer = offered(q).find((a) => chosen(a).length && (q.kind !== 'order_library' || chosen(a).length === q.cards.length)), ids = answer === undefined ? [] : chosen(answer);
    const r = ids.length ? step({ kind: 'answer', seat: p.seat, answer: answer! }) : null;
    if (r && !r.error) {
      // The first thing that happens to each of them.
      const first = ids.map((x) => r.events.find((e) => (e.type === 'move' || e.type === 'tap') && e.iids.includes(x)));
      const did = first.map((e) => (e?.type === 'move' ? `${e.to} ${e.to === 'library' ? e.where ?? 'top' : ''}` : e?.type === 'tap' ? `tapped ${e.tapped}` : ''));
      if (did[0] && did.every((x) => x === did[0])) {
        const e = first[0]!, hand = { type: e.type, seat: p.seat, iids: ids, ...(e.type === 'move' ? { to: e.to, ...(e.to === 'library' ? { where: e.where ?? 'top' } : {}) } : { tapped: (e as { tapped: boolean }).tapped }) } as TableEvent;
        const m = step({ kind: 'manual', seat: p.seat, events: [hand] });
        if (m.error) say('what the answer does, refused by hand', `${head}: ${did[0]}: ${m.error}`);
        else {
          const one = r.events.reduce(apply, s.after), two = m.events.reduce(apply, s.after);
          const d = apart(things(one, s.behaviourOf), things(two, s.behaviourOf)) ?? (snap(one)?.pending?.text === snap(two)?.pending?.text ? null : `asked "${snap(one)?.pending?.text}" | against | "${snap(two)?.pending?.text}"`);
          if (d) say('by hand and still asked', `${head}: ${did[0]}: ${d}`);
        }
      }
    }
    // One of them goes somewhere else.
    const gone = cards[0], to = ZONES.find((z) => !s.after.players.some((x) => x.zones[z].includes(gone)) && !(r?.events ?? []).some((e) => e.type === 'move' && e.to === z))!;
    const away = to && step({ kind: 'manual', seat: p.seat, events: [{ type: 'move', seat: p.seat, iids: [gone], to }] });
    if (!away) return;
    if (away.error) { say('a card on offer that can\'t be moved by hand', `${head}: ${nameIn(s.after, gone)} to ${to}: ${away.error}`); return; }
    const t = away.events.reduce(apply, s.after), now = snap(t), then = now?.pending && now.private[String(now.pending.seat)]?.question;
    if (then && then.text === q.text && onOffer(then).includes(gone) && t.players.some((x) => x.zones[to].includes(gone))) say('still offered after it left', `${head}: ${nameIn(s.after, gone)}, in ${to} now`);
  },
};
const ZONES = ['exile', 'graveyard', 'hand'] as const;

/** 601.2, 734.1: a spell or ability taken back while it is being announced leaves the game as it was. */
export const takenBack: Check = {
  name: 'taken back is as it was', deep: true, whole: true, rules: '601.2, 602.2, 734.1',
  asserts: 'dropping the question asked while a spell or ability is being announced puts back everything: cards, mana, counters, life',
  run: (s, say, m) => {
    const p = s.now?.pending;
    if (s.action && ['cast', 'activate', 'turn_face_up', 'unlock', 'play_land'].includes(s.action.kind)) m.start = s.before;
    else if (byHand(s.action) || s.action?.kind !== 'answer') m.start = undefined;
    if (!p || !m.start || s.now!.stuck) return;
    const own = p.kind === 'targets' ? !!p.back : p.kind === 'replay' && ['cast', 'activate', 'turn_face_up', 'unlock'].includes(p.action.kind);
    if (!own) return;
    const r = rulesStep(s.after, { kind: 'cancel', seat: p.seat }, s.behaviourOf, rngOf(3));
    if (r.error) { say('can\'t be taken back', `"${p.text}": ${r.error}`); return; }
    const d = apart(things(m.start, s.behaviourOf), things(r.events.reduce(apply, s.after), s.behaviourOf));
    if (d) say('taken back, and not as it was', `"${p.text}": ${d}`);
  },
};
