/**
 * Combat damage divided on the lane (damageAsk.ts): the board's side. While `active`, the question's sheet stays away;
 * a tap under an attacker gives that part one more; the bar's button sends the division. `openList` hands the question
 * back to its sheet (DivideBody), as it stands.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { Answer } from '@/rules/stack/resolve';

import { divideAnswer, oneMore, readDivide, rowProblem, type DivideAsk, type DivideRow } from './damageAsk';
import { roomToDivide } from './divideRoom';
import { draftAmounts, draftKeyOf, setDraftAmounts } from './questionDraft';

const SEAT = 0;
const SENT_MS = 4000;

interface Local { key: string; amounts: number[][]; list: boolean; sent: boolean }

export interface DamageAsk {
  ask: DivideAsk | null;
  /** Divided on the lane now (the lane is on screen, and every row's creature is an attacker standing in it). */
  active: boolean;
  rows: { row: DivideRow; amounts: number[]; problem: 'sum' | 'lethal' | null }[];
  ok: boolean;
  sent: boolean;
  tap: (iid: string, part: number) => void;
  reset: () => void;
  confirm: () => void;
  openList: () => void;
}

export function useDamageAsk(state: TableState, rules: RulesControls | null, lane: { current: boolean }, /** The attackers standing in the lane. */ inLane: ReadonlySet<string>, /** The lane's size: too little of it for all the numbers, and the list asks. */ size?: { width: number; height: number }): DamageAsk {
  const snap = rules?.snap ?? null;
  const behaviourOf = rules?.catalog?.behaviourOf;
  const ask = useMemo(() => (snap?.pending && !rules?.stuck ? readDivide(state, snap, behaviourOf) : null), [state, snap, behaviourOf, rules?.stuck]);
  const [kept, setLocal] = useState<Local | null>(null);
  const fresh = useMemo<Local | null>(() => (ask ? { key: ask.key, amounts: ask.rows.map((r) => [...r.preset]), list: false, sent: false } : null), [ask?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = ask ? (kept?.key === ask.key ? kept : fresh) : null;
  const nowRef = useRef(now);
  nowRef.current = now;
  const askRef = useRef(ask);
  askRef.current = ask;
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  const put = useCallback((p: Partial<Local>) => {
    if (!nowRef.current) return;
    nowRef.current = { ...nowRef.current, ...p };
    setLocal(nowRef.current);
  }, []);
  const sent = !!now?.sent;
  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(() => put({ sent: false }), SENT_MS);
    return () => clearTimeout(t);
  }, [sent, put]);

  // Set aside from the sheet ("Table"): back on the lane, with the numbers as the sheet left them.
  const hidden = !!rules?.promptHidden;
  useEffect(() => {
    const a = askRef.current;
    const l = nowRef.current;
    if (!hidden || !a || !l?.list) return;
    const left = !a.together && snap ? draftAmounts(draftKeyOf(snap) ?? undefined) : null;
    put({ list: false, ...(left && left.length === a.rows[0].parts.length ? { amounts: [[...left]] } : {}) });
    rulesRef.current?.showPrompt(true);
  }, [hidden]); // eslint-disable-line react-hooks/exhaustive-deps

  const stands = !!ask && lane.current && ask.rows.every((r) => !!r.iid && inLane.has(r.iid)), width = size?.width ?? 0, height = size?.height ?? 0;
  const room = useMemo(() => !stands || !width || !height || roomToDivide(state, snap!, ask!, width, height), [stands, ask, width, height]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = stands && !!now && !now.list && room;
  const rows = useMemo(() => (ask && now ? ask.rows.map((row, i) => ({ row, amounts: now.amounts[i] ?? row.preset, problem: rowProblem(row, now.amounts[i] ?? row.preset) })) : []), [ask, now]);
  const tap = useCallback((iid: string, part: number) => {
    const a = askRef.current;
    const l = nowRef.current;
    const i = a?.rows.findIndex((r) => r.iid === iid) ?? -1;
    if (!a || !l || i < 0 || l.sent) return;
    put({ amounts: l.amounts.map((r, k) => (k === i ? oneMore(a.rows[i], r, part) : r)) });
  }, [put]);
  return {
    ask, active, rows, ok: rows.every((r) => !r.problem), sent, tap,
    reset: () => { if (ask) put({ amounts: ask.rows.map((r) => [...r.preset]) }); },
    confirm: () => {
      // (One row per creature when the engine asks for all at once: its Answer type learns that shape with that change.)
      const a = askRef.current;
      const l = nowRef.current;
      if (!a || !l || l.sent) return;
      put({ sent: true });
      if (!rulesRef.current?.act({ kind: 'answer', seat: SEAT, answer: divideAnswer(a, l.amounts) as Answer })) put({ sent: false });
    },
    openList: () => {
      // The sheet opens with what was tapped here (one creature: its row).
      if (snap && now && ask && !ask.together) setDraftAmounts(draftKeyOf(snap), now.amounts[0]);
      put({ list: true });
      rules?.showPrompt(true);
    },
  };
}
