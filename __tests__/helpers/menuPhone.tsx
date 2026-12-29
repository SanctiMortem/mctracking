/**
 * One phone at a real table (seat 0's), for the menus: what is pressed here goes to the engine and comes back drawn, so a
 * test can press its way to a control and see it act. (Mock what needs the native side in the test, as for busyPhone.)
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { type BoardGame, TableBoard } from '@/components/table/GoldfishTable';
import { apply, type TableEvent, type TableState } from '@/game';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import type { RulesAction } from '@/rules/engine/live';
import type { JudgeTable } from '../unit/rules/judgeSimTable';

const DECK = { name: 'D', commanders: [] };
const none = async () => [];
type Board = Parameters<typeof TableBoard>[0];

export function menuPhone(t: JudgeTable, { engine = true, game: more = {}, board = {} }: { /** false: the Labs rules engine is off. */ engine?: boolean; game?: Partial<BoardGame>; board?: Partial<Board> } = {}) {
  const sent: RulesAction[] = [], events: TableEvent[] = [];
  let off: TableState = { ...t.t, rules: undefined } as TableState;
  let redraw = () => {};
  const state = () => (engine ? t.view(0) : off);
  const run = (a: RulesAction) => { sent.push(a); if (a.kind === 'manual') events.push(...a.events); const no = t.refusal(a.kind === 'resume' ? 0 : (a as { seat?: number }).seat ?? 0, a); redraw(); return !no; };
  const dispatch: BoardGame['dispatch'] = (e) => {
    const list = e === null ? [] : Array.isArray(e) ? e : [e];
    if (!list.length) return false;
    if (engine) return run({ kind: 'manual', seat: 0, events: list });
    events.push(...list);
    for (const x of list) off = apply(off, x);
    redraw();
    return true;
  };
  const undo = () => {};
  function Phone() {
    const [, set] = useState(0);
    redraw = () => set((n) => n + 1);
    const base: BoardGame = { state: state(), log: [], canUndo: false, undo, dispatch, ...(engine ? { rules: run } : {}), ...more };
    const { game, rules } = useRulesEngine(base, engine ? t.catalog : null);
    return <TableBoard game={game} deck={DECK} onExit={undo} searchTokens={none} rules={rules} seats={{ mySeat: 0, connected: t.t.players.map((p) => p.seat) }} {...board} />;
  }
  const drawn = render(<Phone />);
  return {
    t, sent, events, state, unmount: drawn.unmount,
    async settle(size = { width: 390, height: 640 }) { await act(async () => {}); fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { ...size, x: 0, y: 0 } } }); },
    /** Somebody else does something. */
    hear(seat: number, action: RulesAction) { act(() => { t.act(seat, action); redraw(); }); },
  };
}

type Node = { children?: unknown[] | null } | string | null;
const words = (n: unknown): string => (typeof n === 'string' ? n : n && typeof n === 'object' ? ((n as { children?: unknown[] }).children ?? []).map(words).join('\n') : '');
type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] | null };
/** The one sheet on the screen: its title, then each row's label (a heading in capitals as `# Heading`), top to bottom. */
export function sheetRows(): string[] {
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    const x = n as Drawn;
    if (x.props?.accessibilityRole === 'button' && x.props.accessibilityLabel !== 'Close') { const w = words(x).split('\n').filter(Boolean); out.push(w[0] ?? String(x.props.accessibilityLabel)); return; }
    if (x.type === 'Text' && flat(x.props?.style).textTransform === 'uppercase') { out.push(`# ${words(x)}`); return; }
    (x.children ?? []).forEach(walk);
  };
  walk(sheets());
  return out;
}
export const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...(Array.isArray(style) ? style.flat(9) : [style]).filter(Boolean));
/** The open sheets (Modals that are up), as drawn. */
export function sheets(): Drawn[] {
  const out: Drawn[] = [];
  const walk = (n: unknown): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    const x = n as Drawn;
    if (x.type === 'Modal') { if (x.props?.visible !== false) out.push(x); return; }
    (x.children ?? []).forEach(walk);
  };
  walk(screen.toJSON() as Node);
  return out;
}
