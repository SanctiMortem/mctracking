/**
 * The attack and block questions answered on the table (combatPick.ts): the board's side. While `active`, the question's
 * sheet stays away, a tap on a creature picks it, and the bar's big button sends the declaration; the engine's follow-up
 * questions that the taps already answer are answered here (`follows`). `list` opens the sheet instead, with the picks so far.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { TableState } from '@/game';
import { groupOf } from '@/game/tokenGroups';
import type { RulesControls } from '@/hooks/useRulesEngine';

import { followUp, openingPairs, type Pairs, pileAmong, type PickTarget, type Plan, questionOf, readCombat, setPile, tapAttacker, type CombatAsk } from './combatPick';
import { cardName, type CombatMark } from './combatMarks';
import { draftKeyOf, draftPicks, setDraftPicks } from './questionDraft';
import { tw } from './words';

const SEAT = 0;
/** At a table game the server answers: the button waits this long for it before it can be pressed again. */
const SENT_MS = 4000;

interface Local { key: string; pairs: Pairs; /** Attack: where the next creature goes. */ to: string; /** Block: your creature waiting for its attacker. */ blocker: string | null; /** The pile tapped last: its − n + shows. */ pile: string | null; /** The creature tapped last that can't (go there), and why. */ why?: { iid: string; text: string } | null; list: boolean; sent: boolean }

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
  /** Why the creature just tapped can't attack or block (there). */
  why: string | null;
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

export function useCombatPick(state: TableState, rules: RulesControls | null): CombatPick {
  const snap = rules?.snap ?? null;
  const behaviourOf = rules?.catalog?.behaviourOf;
  const ask = useMemo(() => (snap?.pending && behaviourOf && !rules?.stuck ? readCombat(state, snap, behaviourOf) : null), [state, snap, behaviourOf, rules?.stuck]);
  const lastSent = useRef<Pairs | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [kept, setLocal] = useState<Local | null>(null);
  const fresh = useMemo<Local | null>(() => (ask ? { key: ask.key, pairs: openingPairs(ask, lastSent.current), to: ask.targets[0].key, blocker: null, pile: null, list: false, sent: false } : null), [ask?.key]); // eslint-disable-line react-hooks/exhaustive-deps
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
  useEffect(() => { if (!asking) { answered.current = ''; lastSent.current = null; } }, [asking]);

  const send = useCallback((pairs: Pairs) => {
    const a = askRef.current;
    if (!a || nowRef.current?.sent) return;
    const p: Plan = { kind: a.kind, pairs, targets: a.targets, options: a.options, used: new Set() };
    answered.current = '';
    lastSent.current = pairs;
    setPlan(p);
    put({ sent: true });
    if (!rulesRef.current?.act({ kind: 'answer', seat: SEAT, answer: [...pairs.keys()] })) { setPlan(null); put({ sent: false }); }
  }, [put]);
  const sent = !!now?.sent;
  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(() => put({ sent: false }), SENT_MS);
    return () => clearTimeout(t);
  }, [sent, put]);

  const tap = useCallback((iid: string): boolean => {
    const a = askRef.current;
    const l = nowRef.current;
    if (!a || !l || l.list) return false;
    const st = stateRef.current;
    const mine = a.among.includes(iid);
    // One that can't: say why (a second tap opens the card, as a tap always did).
    const no = mine ? null : a.left[iid] ?? (st.cards[iid]?.tapped && st.cards[iid].controller === SEAT && /\bCreature\b/.test(st.defs[st.cards[iid].copyOf ?? st.cards[iid].defId]?.typeLine ?? '') && st.players.some((p) => p.zones.battlefield.includes(iid)) ? tw('sp.tapped', { name: cardName(st, iid) }) : null);
    if (no) {
      if (l.why?.iid === iid) return false;
      put({ why: { iid, text: no } });
      return true;
    }
    if (l.why) put({ why: null });
    const big = mine && pileAmong(st, a, iid).length > 1 ? iid : null;
    if (a.kind === 'attack') {
      // A planeswalker you could attack: the next ones go at it.
      const pw = a.targets.find((t) => t.planeswalker === iid);
      if (pw) { put({ to: pw.key }); return true; }
      if (!mine) return false;
      const barred = l.pairs.has(iid) ? undefined : a.barred[iid]?.[l.to];
      put({ pairs: tapAttacker(st, a, l.pairs, iid, l.to), pile: big, ...(barred ? { why: { iid, text: tw('sp.cantGo', { why: barred }) } } : {}) });
      return true;
    }
    if (mine) {
      const pile = pileAmong(st, a, iid);
      if (pile.some((x) => l.pairs.has(x))) put({ pairs: new Map([...l.pairs].filter(([x]) => !pile.includes(x))), blocker: null, pile: null });
      else if (a.options[iid].length === 1) put({ pairs: new Map([...l.pairs, ...pile.map((x) => [x, a.options[iid][0]] as const)]), blocker: null, pile: big });
      else put({ blocker: l.blocker === iid ? null : iid, pile: null });
      return true;
    }
    // An attacker (or a pile of them: the first nobody blocks yet), for your creature tapped before.
    if (!l.blocker) return false;
    const taken = new Set(l.pairs.values());
    const pile = a.targets.filter((t) => t.key === iid || twin(st, t.key, iid)).map((t) => t.key).filter((x) => a.options[l.blocker!].includes(x));
    const at = pile.find((x) => !taken.has(x)) ?? pile[0];
    if (!at) return false;
    const who = pileAmong(st, a, l.blocker);
    put({ pairs: new Map([...l.pairs, ...who.map((x) => [x, at] as const)]), blocker: null, pile: who.length > 1 ? l.blocker : null });
    return true;
  }, [put]);

  const pileOf = ask && now?.pile ? pileAmong(state, ask, now.pile) : null;
  const pairs = now?.pairs ?? NOTHING;
  const active = !!ask && !!now && !now.list;

  // Set aside from the sheet ("Table"): back to the table, with what was picked there.
  const hidden = !!rules?.promptHidden;
  useEffect(() => {
    const a = askRef.current;
    const l = nowRef.current;
    if (!hidden || !a || !l?.list) return;
    const picked = (snap && draftPicks(draftKeyOf(snap))) ?? [...l.pairs.keys()];
    put({ list: false, pairs: new Map(picked.filter((id) => a.options[id]).map((id) => [id, l.pairs.get(id) ?? a.options[id][0]])) });
    rulesRef.current?.showPrompt(true);
  }, [hidden]); // eslint-disable-line react-hooks/exhaustive-deps

  const marks = useMemo(() => {
    const m = new Map<string, CombatMark>();
    if (!active || !ask) return m;
    for (const [id, at] of pairs) {
      const t = ask.targets.find((x) => x.key === at);
      m.set(id, ask.kind === 'attack' ? { role: 'attacker', label: ask.targets.length > 1 ? `→ ${t?.name ?? ''}` : tw('pick.attacks') } : { role: 'blocker', label: tw('pick.blocks', { name: t?.name ?? '' }) });
    }
    if (now?.blocker) m.set(now.blocker, { role: 'blocker', label: tw('pick.whom') });
    return m;
  }, [active, ask, pairs, now?.blocker]);
  const forward = useMemo(() => new Set([...(active ? pairs.keys() : []), ...(active && now?.blocker ? [now.blocker] : [])]), [active, pairs, now?.blocker]);
  const ring = useMemo(() => new Set(!active || !ask ? [] : now?.blocker ? ask.options[now.blocker] : ask.among.filter((id) => !pairs.has(id))), [active, ask, now?.blocker, pairs]);

  return {
    why: active ? now?.why?.text ?? null : null,
    ask, active, follows: !!next && refused !== n, pairs, to: now?.to ?? '', blocker: now?.blocker ?? null, sent, marks, forward, ring,
    pile: active && pileOf && pileOf.length > 1 ? { iid: now!.pile!, n: pileOf.filter((x) => pairs.has(x)).length, of: pileOf.length } : null,
    tap,
    target: (key) => put({ to: key }),
    setPileCount: (k) => { if (ask && now?.pile) put({ pairs: setPile(state, ask, pairs, now.pile, k, now.to) }); },
    confirm: () => send(nowRef.current?.pairs ?? NOTHING),
    none: () => send(NOTHING),
    openList: () => {
      if (!snap) return;
      setDraftPicks(draftKeyOf(snap), [...pairs.keys()]);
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
