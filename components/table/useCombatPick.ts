/**
 * The attack and block questions answered on the table (combatPick.ts): the board's side. While `active`, the question's
 * sheet stays away, a tap on a creature picks it, and the bar's big button sends the declaration; the engine's follow-up
 * questions that the taps already answer are answered here (`follows`). `list` opens the sheet instead, with the picks so far.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { TableState } from '@/game';
import { groupOf } from '@/game/tokenGroups';
import type { RulesControls } from '@/hooks/useRulesEngine';

import { blockComing, blockCount, blockWhyNot, type BlockCount } from './blockCount';
import { countsOf, declared, followUp, oneMore, openingPairs, type Pairs, pileAmong, pileOptions, type Plan, questionOf, readCombat, setPile, tapAttacker, type CombatAsk, withCount } from './combatPick';
import { cardName, type CombatMark } from './combatMarks';
import { countAt, dropOn, type LanePile, pileThere } from './lanePick';
import { COMBAT_TIMES } from './combatTimes';
import { draftKeyOf, draftPicks, setDraftAmounts, setDraftPicks } from './questionDraft';
import { tw } from './words';

const SEAT = 0;
/** At a table game the server answers: the button waits this long for it before it can be pressed again. */
const SENT_MS = 4000;

interface Local { /** The lane: the pile whose count is in the bottom bar (the last thing touched). */ there: LanePile | null; key: string; pairs: Pairs; /** Attack, several to attack (the lane): creatures lifted, waiting to be sent at somebody. */ lifted: string[]; /** Attack: where the next creature goes. */ to: string; /** Block: your creature waiting for its attacker; a pile stays chosen while attackers are added to it. */ blocker: string | null; /** The pile tapped last: its − n + shows. */ pile: string | null; /** The creature tapped last that can't (go there), and why. */ why?: { iid: string; text: string; /** Said there, under this player or attacker, for a moment. */ at?: string } | null; list: boolean; sent: boolean }

export interface CombatPick {
  ask: CombatAsk | null;
  active: boolean;
  /** The question on the way is being answered from the taps: nothing to show. */
  follows: boolean;
  pairs: Pairs;
  to: string;
  blocker: string | null;
  sent: boolean;
  pile: { iid: string; n: number; of: number } | null;
  /** Attack, lift then send: the creatures lifted, not sent at anybody yet. */
  lifted: readonly string[];
  /** Everything of yours that still can goes at this one. */
  allHere: (key: string) => void;
  /**
   * One of your creatures let go on the lane (lanePick.ts dropOn): `from` where in the lane it was taken (null: its row),
   * `to` whom or what it was let go at (null: your side). Who moved, or null: nothing did.
   */
  dropAt: (iid: string, from: string | null, to: readonly string[] | null) => readonly string[] | null;
  /** A tap on a card of yours in the lane: a pile opens its count, a creature comes home. False: not one of yours there. */
  laneTap: (iid: string, at: string) => boolean;
  /** The count in the bottom bar: this many of the pile, there (`most`: that could go there now). */
  there: (LanePile & { n: number; of: number; most: number }) | null;
  setThere: (n: number) => void;
  closeThere: () => void;
  /** What is lifted goes down again, and the count closes ("Whole table"). */
  rest: () => void;
  /** A creature that can't attack (or block) now was dragged: said in the lane. False: it can. */
  cant: (iid: string) => boolean;
  /** A refusal said at a player or an attacker of the lane, for a moment. */
  refused: { at: string; text: string } | null;
  /**
   * Blocks: the pile chosen now (or a creature that can block several), how many of it are on each attacker, how many
   * are on none, and which attackers can take one more.
   */
  spread: { iid: string; of: number; free: number; at: ReadonlyMap<string, number>; more: ReadonlySet<string> } | null;
  /** One more, or one fewer, of that pile on an attacker. */
  bump: (attacker: string, by: 1 | -1) => void;
  /** None of that pile on this attacker. */
  drop: (attacker: string) => void;
  /** Why the creature just tapped can't attack or block (there). */
  why: string | null;
  /** Blocks: what is coming, what gets through as picked, what the declaration still needs (blockCount.ts). */
  count: BlockCount | null;
  marks: Map<string, CombatMark>;
  /** Creatures that step forward. */
  forward: Set<string>;
  /** Ringed: what a tap would pick now. */
  ring: Set<string>;
  tap: (iid: string) => boolean;
  target: (key: string) => void;
  setPileCount: (n: number) => void;
  confirm: () => void;
  none: () => void;
  openList: () => void;
}

const NOTHING: Pairs = new Map();
const NONE: readonly string[] = [];

/** A refusal that is said in the middle of the lane: about a creature at home, not about an attacker or a player. */
const NOTE = 'note';
/** Why this creature of yours is not one of those asked about, in the engine's words when it has any. */
const cantWhy = (a: CombatAsk, st: TableState, iid: string): string | null => a.left[iid] ?? (st.cards[iid]?.tapped && st.cards[iid].controller === SEAT && /\bCreature\b/.test(st.defs[st.cards[iid].copyOf ?? st.cards[iid].defId]?.typeLine ?? '') && st.players.some((p) => p.zones.battlefield.includes(iid)) ? tw('sp.tapped', { name: cardName(st, iid) }) : null);

export function useCombatPick(state: TableState, rules: RulesControls | null, /** The lane is on screen (GoldfishTable): with several to attack, a tap lifts and a tap on a place sends. */ lane?: { current: boolean }): CombatPick {
  const snap = rules?.snap ?? null;
  const behaviourOf = rules?.catalog?.behaviourOf;
  const ask = useMemo(() => (snap?.pending && behaviourOf && !rules?.stuck ? readCombat(state, snap, behaviourOf) : null), [state, snap, behaviourOf, rules?.stuck]);
  const lastSent = useRef<Pairs | null>(null);
  /** What was on the table when the list took over: its later questions open with it. */
  const listed = useRef<Plan | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [kept, setLocal] = useState<Local | null>(null);
  const fresh = useMemo<Local | null>(() => (ask ? { key: ask.key, pairs: openingPairs(ask, lastSent.current), lifted: [], to: ask.targets[0].key, blocker: null, pile: null, there: null, list: false, sent: false } : null), [ask?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = ask ? (kept?.key === ask.key ? kept : fresh) : null;
  const nowRef = useRef(now);
  nowRef.current = now;
  const askRef = useRef(ask);
  askRef.current = ask;
  const stateRef = useRef(state);
  stateRef.current = state;
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  const put = useCallback((p: Partial<Local>) => {
    if (!nowRef.current) return;
    nowRef.current = { ...nowRef.current, ...p };
    setLocal(nowRef.current);
  }, []);

  // The follow-ups. Each question of one declaration is answered once: the count of answers so far tells them apart.
  const q = snap ? questionOf(snap) : undefined;
  const next = useMemo(() => (plan && !ask && snap?.pending?.kind === 'combat' ? followUp(state, plan, q) : null), [plan, ask, snap, state, q]);
  const n = snap?.pending?.kind === 'combat' ? `${state.turn}|${snap.pending.text}|${snap.pending.answers?.length ?? 0}` : '';
  const answered = useRef('');
  const [refused, setRefused] = useState('');
  useEffect(() => {
    if (!next || !plan || answered.current === n) return;
    answered.current = n;
    next.uses.forEach((id) => plan.used.add(id));
    if (!rulesRef.current?.act({ kind: 'answer', seat: SEAT, answer: next.answer })) setRefused(n);
  }, [next, n, plan]);
  // The combat step went on: nothing left to follow. (Asked again from the start: the picks come back, see openingPairs.)
  const asking = snap?.pending?.kind === 'combat';
  useEffect(() => { if (!asking || ask) setPlan(null); }, [asking, ask?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!asking) { answered.current = ''; lastSent.current = null; listed.current = null; } }, [asking]);

  // Answered in the list instead: "how many block each attacker?" opens with what was spread on the table.
  const seeded = useRef('');
  if (!plan && !ask && listed.current && snap?.pending?.kind === 'combat' && seeded.current !== n) {
    seeded.current = n;
    const f = followUp(state, listed.current, q);
    if (f && Array.isArray(f.answer)) {
      f.uses.forEach((id) => listed.current!.used.add(id));
      if (q?.kind === 'divide') setDraftAmounts(draftKeyOf(snap), f.answer as number[]);
      else if (q?.kind === 'choose_objects') setDraftPicks(draftKeyOf(snap), f.answer as string[]);
    }
  }

  const send = useCallback((pairs: Pairs) => {
    const a = askRef.current;
    if (!a || nowRef.current?.sent) return;
    const p: Plan = { kind: a.kind, pairs, targets: a.targets, options: a.options, room: a.room, used: new Set() };
    listed.current = null;
    answered.current = '';
    lastSent.current = pairs;
    setPlan(p);
    put({ sent: true });
    if (!rulesRef.current?.act({ kind: 'answer', seat: SEAT, answer: a.kind === 'block' ? declared(stateRef.current, pairs) : [...pairs.keys()] })) { setPlan(null); put({ sent: false }); }
  }, [put]);
  const sent = !!now?.sent;
  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(() => put({ sent: false }), SENT_MS);
    return () => clearTimeout(t);
  }, [sent, put]);

  /** A place in the lane: what is lifted goes there (what can't stays lifted, with why); with nothing lifted it is where the next ones go. */
  const sendTo = useCallback((key: string) => {
    const a = askRef.current;
    const l = nowRef.current;
    if (!a || !l) return;
    if (!l.lifted.length) { put({ to: key }); return; }
    const pairs = new Map(l.pairs);
    const stay: string[] = [];
    let why: Local['why'] = null;
    for (const x of l.lifted) {
      if (a.options[x]?.includes(key)) pairs.set(x, [key]);
      else { stay.push(x); why ??= { iid: x, text: a.barred[x]?.[key] ?? tw('stage.cant'), ...(lane?.current ? { at: key } : {}) }; if (!lane?.current) why.text = tw('sp.cantGo', { why: a.barred[x]?.[key] ?? '' }); }
    }
    // (The last of them from a pile: how many go is set next.)
    const last = l.lifted.filter((x) => pairs.has(x) && pileAmong(stateRef.current, a, x).length > 1).pop();
    put({ pairs, lifted: stay, to: key, why, there: last && lane?.current ? { iid: last, at: key } : null });
  }, [put, lane]);

  const tap = useCallback((tapped: string): boolean => {
    const a = askRef.current;
    const l = nowRef.current;
    if (!a || !l || l.list) return false;
    const st = stateRef.current;
    // Blocks: a pile is one drawn card, and the creature it is drawn as may be the one that can't.
    const iid = a.kind === 'block' && !a.among.includes(tapped) ? groupOf(st, tapped).find((x) => a.among.includes(x)) ?? tapped : tapped;
    const mine = a.among.includes(iid);
    // One that can't: say why (a second tap opens the card, as a tap always did).
    const no = mine ? null : cantWhy(a, st, iid);
    if (no) {
      if (l.why?.iid === iid) return false;
      put({ why: { iid, text: no, ...(lane?.current ? { at: NOTE } : {}) } });
      return true;
    }
    if (l.why || l.there) put({ why: null, there: null });
    const big = mine && pileAmong(st, a, iid).length > 1 ? iid : null;
    if (a.kind === 'attack') {
      // A planeswalker you could attack: the next ones go at it.
      const pw = a.targets.find((t) => t.planeswalker === iid);
      if (pw) { sendTo(pw.key); return true; }
      if (!mine) return false;
      if (lane?.current) {
        // The lane: a tap lifts (of a pile one), then a tap on a player's part sends what is lifted. The same tap puts it
        // down; one already sent comes home.
        const all = pileAmong(st, a, iid), home = all.filter((x) => !l.pairs.has(x)), up = home.filter((x) => l.lifted.includes(x));
        if (up.length) put({ lifted: l.lifted.filter((x) => !up.includes(x)) });
        else if (home.length) put({ lifted: [...l.lifted, home[home.length - 1]] });
        else put({ pairs: new Map([...l.pairs].filter(([x]) => !all.includes(x))) });
        return true;
      }
      const barred = l.pairs.has(iid) ? undefined : a.barred[iid]?.[l.to];
      put({ pairs: tapAttacker(st, a, l.pairs, iid, l.to), lifted: [], pile: big, ...(barred ? { why: { iid, text: tw('sp.cantGo', { why: barred }) } } : {}) });
      return true;
    }
    if (mine) {
      const pile = pileAmong(st, a, iid);
      const several = pile.length > 1 || !!a.room[iid];
      const legal = pileOptions(a, pile);
      const has = pile.some((x) => l.pairs.has(x));
      if (lane?.current) {
        // The lane: a tap chooses it, a tap on the attacker (or a line drawn to it) sends one. One that blocks comes home.
        if (has && !several) put({ pairs: new Map([...l.pairs].filter(([x]) => !pile.includes(x))), blocker: null });
        else put({ blocker: l.blocker && pile.includes(l.blocker) ? null : iid });
        return true;
      }
      // A pile, or one that can block several: a tap chooses it, another is "done with it". What it blocks is
      // changed at the attackers, so choosing it again never takes its blocks away.
      if (several && legal.length > 1) put({ blocker: l.blocker && pile.includes(l.blocker) ? null : iid });
      else if (has) put({ pairs: new Map([...l.pairs].filter(([x]) => !pile.includes(x))), blocker: null });
      else if (legal.length === 1) put({ pairs: oneMore(a, l.pairs, pile, legal[0]) ?? l.pairs, blocker: several ? iid : null });
      else put({ blocker: l.blocker === iid ? null : iid });
      return true;
    }
    // An attacker (or a pile of them: the first nobody blocks yet), for your creature tapped before.
    // An attacker at you that this creature (or, with none chosen, any of yours) can't block: said in a word, at the
    // tap. The same tap again opens the card, as a tap always did.
    const refuse = (blocker: string): boolean => {
      const r = rulesRef.current;
      if (!r?.snap?.overlay.combat?.attackers.some((x) => x.iid === iid && x.defender === SEAT) || !r.catalog?.behaviourOf || l.why?.iid === iid) return false;
      const no = blockWhyNot(st, r.snap.overlay, r.catalog.behaviourOf, blocker, iid);
      if (no) put({ why: { iid, text: no, ...(lane?.current ? { at: iid } : {}) } });
      return !!no;
    };
    if (!l.blocker) return !a.targets.some((t) => t.key === iid || twin(st, t.key, iid)) && !!a.among[0] && refuse(a.among[0]);
    const who = pileAmong(st, a, l.blocker);
    const legal = pileOptions(a, who);
    const drawn = a.targets.filter((t) => t.key === iid || twin(st, t.key, iid)).map((t) => t.key).filter((x) => legal.includes(x));
    if (lane?.current && drawn.length) {
      const d = dropOn(st, a, l.pairs, l.blocker, null, drawn);
      if (!d.refused) { put({ pairs: d.pairs, there: d.pile, blocker: null }); return true; }
    }
    if (!drawn.length) return refuse(who[0]);
    const taken = new Set([...l.pairs.values()].flat());
    if (who.length === 1 && !a.room[l.blocker]) {
      put({ pairs: new Map([...l.pairs, [l.blocker, [drawn.find((x) => !taken.has(x)) ?? drawn[0]]] as const]), blocker: null });
      return true;
    }
    const on = countsOf(l.pairs, who);
    const at = drawn.find((x) => !taken.has(x)) ?? drawn.find((x) => !on.has(x));
    if (at) {
      const next = oneMore(a, l.pairs, who, at);
      if (next) { put({ pairs: next }); return true; }
      if (l.why?.iid === iid) return false;
      put({ why: { iid, text: who.length > 1 ? tw('pick.full', { n: who.length }) : tw('pick.fullOne', { n: a.room[l.blocker] }) } });
      return true;
    }
    put({ pairs: drawn.reduce((p, x) => withCount(a, p, who, x, 0), l.pairs) });
    return true;
  }, [put, sendTo, lane]);

  // A refusal at a player or an attacker goes by itself.
  const said = now?.why?.at ? now.why : null;
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => { if (nowRef.current?.why === said) put({ why: null }); }, said.at === NOTE ? COMBAT_TIMES.notYet : COMBAT_TIMES.refusal);
    return () => clearTimeout(t);
  }, [said, put]);

  const pileOf = ask && now?.pile ? pileAmong(state, ask, now.pile) : null;
  const pairs = now?.pairs ?? NOTHING;
  // Lift, then send: the lane is on screen and there is more than one to attack.
  const lifting = !!lane?.current && ask?.kind === 'attack';
  const active = !!ask && !!now && !now.list;
  const spread = useMemo(() => {
    if (!active || ask?.kind !== 'block' || !now?.blocker) return null;
    const who = pileAmong(state, ask, now.blocker);
    if (who.length < 2 && !ask.room[now.blocker]) return null;
    return { iid: now.blocker, of: who.length, free: who.filter((x) => !pairs.has(x)).length, at: countsOf(pairs, who), more: new Set(pileOptions(ask, who).filter((a) => oneMore(ask, pairs, who, a))) };
  }, [active, ask, now?.blocker, pairs, state]);

  // Set aside from the sheet ("Table"): back to the table, with what was picked there.
  const hidden = !!rules?.promptHidden;
  useEffect(() => {
    const a = askRef.current;
    const l = nowRef.current;
    if (!hidden || !a || !l?.list) return;
    const picked = (snap && draftPicks(draftKeyOf(snap))) ?? [...l.pairs.keys()];
    put({ list: false, pairs: new Map(picked.filter((id) => a.options[id]).map((id) => [id, l.pairs.get(id) ?? [a.options[id][0]]])) });
    rulesRef.current?.showPrompt(true);
  }, [hidden]); // eslint-disable-line react-hooks/exhaustive-deps

  const marks = useMemo(() => {
    const m = new Map<string, CombatMark>();
    if (!active || !ask) return m;
    for (const [id, at] of pairs) {
      const names = at.map((a) => ask.targets.find((x) => x.key === a)?.name ?? '');
      m.set(id, ask.kind === 'attack' ? { role: 'attacker', label: ask.targets.length > 1 ? `→ ${names[0]}` : tw('pick.attacks') } : { role: 'blocker', label: tw('pick.blocks', { name: names.join(` ${tw('sp.and')} `) }) });
    }
    if (ask.kind === 'block') {
      // A pile is one drawn card: how many of it go at each attacker, and how many are still free.
      for (const id of pairs.keys()) {
        const pile = pileAmong(state, ask, id);
        if (pile.length < 2 || m.get(id)?.pile) continue;
        const at = new Map<string, { n: number; of: number }>();
        for (const [a, k] of countsOf(pairs, pile)) {
          const name = cardName(state, a);
          at.set(name, { n: (at.get(name)?.n ?? 0) + k, of: (at.get(name)?.of ?? 0) + 1 });
        }
        const free = pile.filter((x) => !pairs.has(x)).length;
        const label = [...(free ? [tw('pick.free', { n: free })] : []), ...[...at].map(([name, x]) => `${x.n} → ${name}${x.of > 1 ? ` ×${x.of}` : ''}`)].join(' · ');
        for (const x of new Set([...pile, ...groupOf(state, id)])) m.set(x, { role: 'blocker', label, pile: true });
      }
      // And each attacker says how many block it.
      const by = new Map<string, number>();
      for (const a of [...pairs.values()].flat()) by.set(a, (by.get(a) ?? 0) + 1);
      for (const a of by.keys()) {
        const drawn = groupOf(state, a);
        const hit = drawn.filter((x) => by.has(x));
        const n = hit.reduce((t, x) => t + by.get(x)!, 0);
        for (const x of drawn) m.set(x, { role: 'attacker', label: drawn.length > 1 ? tw('pick.blockedSome', { k: hit.length, of: drawn.length, n }) : tw('pick.blockedBy', { n }), pile: drawn.length > 1 });
      }
    }
    for (const id of lifting ? now?.lifted ?? [] : []) m.set(id, { role: 'attacker', label: tw('pick.lifted'), big: true });
    if (now?.blocker && !m.has(now.blocker)) for (const x of new Set([now.blocker, ...pileAmong(state, ask, now.blocker), ...groupOf(state, now.blocker)])) m.set(x, { role: 'blocker', label: tw('pick.whom'), pile: true });
    return m;
  }, [active, ask, pairs, now?.blocker, now?.lifted, lifting, state]);
  const forward = useMemo(() => new Set([...(active ? pairs.keys() : []), ...(active ? now?.lifted ?? [] : []), ...(active && now?.blocker ? [now.blocker] : [])]), [active, pairs, now?.blocker, now?.lifted]);
  const ring = useMemo(() => {
    if (!active || !ask) return new Set<string>();
    const home = ask.among.filter((id) => !pairs.has(id));
    if (!spread) return new Set(now?.blocker ? ask.options[now.blocker] : home);
    const at = [...spread.more, ...spread.at.keys()];
    // (One attacker: the pile is on it already, and the other creatures are what is left to tap.)
    return new Set(ask.targets.length > 1 ? at : [...at, ...home]);
  }, [active, ask, now?.blocker, pairs, spread]);

  // What comes with nothing blocked is worked out once for the question; each pick then costs one run of the damage plan.
  const blocking = active && ask?.kind === 'block' && !!snap && !!behaviourOf;
  const coming = useMemo(() => (blocking ? blockComing(state, snap!.overlay, behaviourOf!) : null), [blocking, snap, behaviourOf, state]);
  const count = useMemo(() => (blocking && coming ? blockCount(state, snap!.overlay, behaviourOf!, pairs, SEAT, coming) : null), [blocking, coming, snap, behaviourOf, state, pairs]);

  return {
    count,
    why: active && !now?.why?.at ? now?.why?.text ?? null : null,
    ask, active, follows: !!next && refused !== n, pairs, to: now?.to ?? '', blocker: now?.blocker ?? null, sent, marks, forward, ring,
    spread,
    bump: (a, by) => {
      const l = nowRef.current;
      if (!ask || !l?.blocker) return;
      const who = pileAmong(state, ask, l.blocker);
      put({ why: null, pairs: by > 0 ? oneMore(ask, l.pairs, who, a) ?? l.pairs : withCount(ask, l.pairs, who, a, (countsOf(l.pairs, who).get(a) ?? 0) - 1) });
    },
    drop: (a) => {
      const l = nowRef.current;
      if (ask && l?.blocker) put({ why: null, pairs: withCount(ask, l.pairs, pileAmong(state, ask, l.blocker), a, 0) });
    },
    pile: active && pileOf && pileOf.length > 1 ? (lifting ? { iid: now!.pile!, n: pileOf.filter((x) => now!.lifted.includes(x)).length, of: pileOf.filter((x) => !pairs.has(x)).length } : { iid: now!.pile!, n: pileOf.filter((x) => pairs.has(x)).length, of: pileOf.length }) : null,
    tap,
    target: sendTo,
    // (Lifted in the lane, then the board made a list: nothing waits to be sent there, a tap sends at once.)
    lifted: (lifting && now?.lifted) || NONE,
    allHere: (key) => {
      const l = nowRef.current;
      if (!ask || !l) return;
      const go = ask.among.filter((x) => !l.pairs.has(x) && ask.options[x]?.includes(key));
      put({ why: null, there: null, to: key, pairs: new Map([...l.pairs, ...go.map((x) => [x, [key]] as const)]), lifted: l.lifted.filter((x) => !go.includes(x)) });
    },
    dropAt: (iid, from, to) => {
      const a = askRef.current, l = nowRef.current;
      if (!a || !l || l.list || !(from ? l.pairs.get(iid)?.includes(from) : pileAmong(stateRef.current, a, iid).length)) return null;
      const d = dropOn(stateRef.current, a, l.pairs, iid, from, to);
      if (d.refused) {
        const r = rulesRef.current, key = to![0], who = pileAmong(stateRef.current, a, iid)[0] ?? iid;
        const text = a.kind === 'attack' ? a.barred[who]?.[key] : r?.catalog?.behaviourOf ? blockWhyNot(stateRef.current, r.snap.overlay, r.catalog.behaviourOf, who, key) : null;
        // (It can, but every one of them is needed where it is.)
        put({ why: { iid: who, text: text ?? (a.kind === 'block' ? tw('pick.full', { n: pileAmong(stateRef.current, a, iid).length }) : tw('stage.cant')), at: key }, there: null, lifted: [], blocker: null, ...(from ? { pairs: dropOn(stateRef.current, a, l.pairs, iid, from, null).pairs } : {}) }); // (Refused, it goes home.)
        return null;
      }
      put({ pairs: d.pairs, there: d.pile, why: null, lifted: [], blocker: null, ...(to ? { to: to[0] } : {}) });
      return d.moved.length ? d.moved : null;
    },
    laneTap: (iid, at) => {
      const a = askRef.current, l = nowRef.current;
      if (!a || !l || !l.pairs.get(iid)?.includes(at)) return false;
      if (pileAmong(stateRef.current, a, iid).length > 1) put({ there: { iid, at }, why: null });
      else put({ pairs: dropOn(stateRef.current, a, l.pairs, iid, at, null).pairs, there: null, why: null });
      return true;
    },
    there: active && ask && now?.there ? { ...now.there, ...pileThere(state, ask, pairs, now.there) } : null,
    setThere: (n) => {
      const a = askRef.current, l = nowRef.current;
      if (!a || !l?.there) return;
      const next = countAt(stateRef.current, a, l.pairs, l.there, n);
      put({ pairs: next.pairs, there: next.pile, why: null });
    },
    closeThere: () => put({ there: null }),
    rest: () => { const l = nowRef.current; if (l && (l.there || l.lifted.length || l.blocker)) put({ there: null, lifted: [], blocker: null }); },
    cant: (iid) => {
      const a = askRef.current, st = stateRef.current;
      if (!a || pileAmong(st, a, iid).length || groupOf(st, iid).some((x) => a.among.includes(x))) return false;
      put({ why: { iid, text: cantWhy(a, st, iid) ?? tw(a.kind === 'attack' ? 'stage.cantAttack' : 'stage.cantBlock'), at: NOTE } });
      return true;
    },
    refused: active && now?.why?.at ? { at: now.why.at, text: now.why.text } : null,
    setPileCount: (k) => {
      if (!ask || !now?.pile) return;
      if (lifting) { const all = pileAmong(state, ask, now.pile), home = all.filter((x) => !pairs.has(x)); put({ lifted: [...now.lifted.filter((x) => !all.includes(x)), ...home.slice(0, Math.max(0, k))] }); }
      else put({ pairs: setPile(state, ask, pairs, now.pile, k, now.to) });
    },
    confirm: () => send(nowRef.current?.pairs ?? NOTHING),
    none: () => send(NOTHING),
    openList: () => {
      if (!snap) return;
      setDraftPicks(draftKeyOf(snap), [...pairs.keys()]);
      if (ask) listed.current = { kind: ask.kind, pairs, targets: ask.targets, options: ask.options, room: ask.room, used: new Set() };
      put({ list: true });
      rules?.showPrompt(true);
    },
  };
}

/** Two attackers drawn as one pile (identical tokens of the same player). */
function twin(state: TableState, a: string, b: string): boolean {
  return cardName(state, a) === cardName(state, b) && groupLead(state, a) === groupLead(state, b);
}
const groupLead = (state: TableState, iid: string) => groupOf(state, iid)[0];
