/**
 * PREVIEW ONLY, never merged. The real table screen at a combat moment of a local 4-seat game (preview/combatGame.ts), fed
 * as over the line: the engine is a TableEngine, this phone gets seat 0's view and its patches, and sends rules actions to
 * it as a table game does. Opened at /auth?combat=a|b (app/auth.tsx). `window.__tp` drives it from a script.
 */
import { useMemo, useState } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import i18n from '@/constants/i18n';
import type { ServerMessage } from '@/game/engine';
import type { TableState } from '@/game/types';
import { applyPatch } from '@/game/view';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { ART, CombatGame, MOMENTS } from '@/preview/combatGame';
import type { RulesAction } from '@/rules/engine/live';

import { TableBoard, type BoardGame } from './GoldfishTable';

const none = async () => [];
const nothing = () => {};
const DECK = { name: "Gabo's deck", commanders: [] };
const wire = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

export const combatPreview = (): string | null => (typeof window === 'undefined' || !window.location ? null : new URLSearchParams(window.location.search).get('combat'));

export function CombatPreviewTemp() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const game = useMemo(() => { const lang = params.get('lang'); if (lang && i18n.language !== lang) void i18n.changeLanguage(lang); ART.on = params.get('art') !== '0'; return MOMENTS[params.get('combat') ?? 'b'](); }, [params]);
  const [view, setView] = useState<TableState>(() => wire((game.engine.welcome(0) as Extract<ServerMessage, { t: 'welcome' }>).view));
  const table = useMemo(() => {
    /** One action of any seat, and what this phone hears of it. The refusal, or null. */
    const act = (seat: number, action: RulesAction): string | null => {
      const { messages } = game.engine.handle(seat, { kind: 'rules', action });
      const no = messages.get(seat);
      if (no?.t === 'reject') return no.reason;
      const m = messages.get(0);
      if (m?.t === 'update') { const patch = wire(m.patch); setView((v) => applyPatch(v, patch)); }
      return null;
    };
    // (until() and the helpers of CombatGame go through the same door.)
    game.refusal = act;
    return { act, dispatch: ((e) => (e ? act(0, { kind: 'manual', seat: 0, events: Array.isArray(e) ? e : [e] }) === null : false)) as BoardGame['dispatch'], rules: (a: RulesAction) => { const lag = (window as unknown as { __lag?: number }).__lag; if (lag) { setTimeout(() => act(0, a), lag); return true; } return act(0, a) === null; } };
  }, [game]);
  const board = useMemo<BoardGame>(() => ({ state: view, log: [], canUndo: false, undo: nothing, dispatch: table.dispatch, rules: table.rules }), [view, table]);
  // (`&engine=0`: the rules engine off, the table by hand. `&host=1`: a table game's host.)
  const off = params.get('engine') === '0', host = params.get('host') === '1';
  const base = useMemo<BoardGame>(() => { if (!off) return host ? { ...board, rulesHost: true } : board; const { rules: _, ...rest } = board; return { ...rest, state: { ...view, rules: undefined } as TableState }; }, [board, off, host, view]);
  const { game: wrapped, rules } = useRulesEngine(base, off ? null : game.catalog);
  const insets = useMemo(() => { const [top, bottom] = (params.get('insets') ?? '44,34').split(',').map(Number); return { top, bottom, left: 0, right: 0 }; }, [params]);
  (window as unknown as { __tp: unknown }).__tp = { game, act: table.act, rules, view, rectOf, tapDirect, elementOf: (iid: string) => cardFibers(iid).map(hostOf).find(Boolean) ?? null, find: (seat: number, name: string) => game.field(seat, name), where: () => game.where, asked: (seat: number) => game.asked(seat), after: () => goOnTo(game, 'main2') };
  // (As a table game visits it: the phone away, and back. `&visit=1`.)
  const [here, setHere] = useState(true);
  (window as unknown as { __away: unknown }).__away = setHere;
  const visit = useMemo(() => (params.get('visit') ? { id: 'preview', here } : undefined), [params, here]);
  // (The screen left and opened again: the same game, the table drawn afresh.)
  const [shown, setShown] = useState(true);
  (window as unknown as { __show: unknown }).__show = setShown;
  if (!shown) return null;
  return (
    <SafeAreaInsetsContext.Provider value={insets}>
      <TableBoard visit={visit} game={wrapped} rules={rules} deck={DECK} onExit={nothing} searchTokens={none} seats={{ mySeat: 0, connected: game.t.players.map((p) => p.seat) }} {...(host ? { onEnd: nothing } : {})} />
    </SafeAreaInsetsContext.Provider>
  );
}

/** Everyone passes (and answers with the plain choice) until the damage is dealt and the combat over. */
function goOnTo(game: CombatGame, step: string) { game.until(() => game.t.step === step || !game.snap.overlay.combat); return game.where; }

/* The cards on screen, found through React's own tree: the table puts no ids in the page. */
interface Fiber { memoizedProps: Record<string, unknown> | null; child: Fiber | null; sibling: Fiber | null; return: Fiber | null; stateNode: unknown }
function cardFibers(iid: string): Fiber[] {
  const out: Fiber[] = [];
  for (const el of Array.from(document.querySelectorAll('*'))) {
    const key = Object.keys(el).find((k) => k.startsWith('__reactContainer$'));
    if (!key) continue;
    const top = (el as unknown as Record<string, Fiber & { stateNode: { current: Fiber } }>)[key];
    const stack: Fiber[] = [top.stateNode.current];
    while (stack.length) {
      const f = stack.pop()!;
      const p = f.memoizedProps;
      if (p && typeof p === 'object' && p.iid === iid && typeof p.onTap === 'function') out.push(f);
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
  }
  return out;
}
// (The gesture's own wrapper is `display: contents`: it has no size. The first one that has.)
const hostOf = (f: Fiber | null): HTMLElement | null => { for (let x = f; x; x = x.child) if (x.stateNode instanceof HTMLElement && x.stateNode.getBoundingClientRect().width) return x.stateNode; return null; };
/** Where a card of the board is drawn, and a point of it that nothing covers (null: covered or off screen). */
function rectOf(iid: string) {
  const seen = cardFibers(iid).map((f) => {
    const el = hostOf(f);
    const r = el?.getBoundingClientRect();
    if (!el || !r || r.width < 4) return null;
    for (const fy of [0.5, 0.3, 0.7, 0.15, 0.85]) for (const fx of [0.5, 0.25, 0.75, 0.1, 0.9]) {
      const x = r.x + r.width * fx, y = r.y + r.height * fy;
      const at = document.elementFromPoint(x, y);
      if (at && el.contains(at)) return { x, y, w: r.width, h: r.height, left: r.x, top: r.y, free: true };
    }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, left: r.x, top: r.y, free: false };
  }).filter((r): r is NonNullable<typeof r> => !!r);
  return seen.sort((a, b) => Number(b.free) - Number(a.free) || b.w - a.w)[0] ?? null;
}
/** The tap itself, when a finger can't reach the card. */
function tapDirect(iid: string) { const f = cardFibers(iid)[0]; if (!f) return false; (f.memoizedProps!.onTap as (i: string) => void)(iid); return true; }
