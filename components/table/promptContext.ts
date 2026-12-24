/**
 * What is asking, for every question sheet (Gabo, 2026-12-12: "choose a target for Selvala" did not say it was
 * the trigger Legolas's Quick Reflexes gave her): the kind (spell, triggered or activated ability), its source
 * and controller, the card that granted the ability when it was granted, and what it will do, in a line.
 */
import type { SeatId, TableState } from '@/game';
import type { RulesSnapshot } from '@/rules/engine/live';
import type { StackItem } from '@/rules/stack/stack';
import { effectWords } from '@/rules/stack/words';

import { tw } from './words';

export interface PromptContext {
  /** "Triggered ability", "Activated ability", "Spell". */
  kind: string;
  /** The stack item that asks (its ability's own printed words are read from the card). */
  item: StackItem;
  source: string;
  /** The source on the table (tap: its details), or null. */
  sourceIid: string | null;
  controller: string;
  /** The card that gave the source this ability ("Legolas's Quick Reflexes"), when it was given. */
  grantedBy: string | null;
  /** What it does, in a line. */
  does: string;
}

export function promptContext(state: TableState, snap: RulesSnapshot, viewer: SeatId = 0): PromptContext | null {
  const p = snap.pending as (RulesSnapshot['pending'] & { itemId?: string }) | undefined;
  if (!p) return null;
  const items = snap.stack.items;
  const item = (p.itemId ? items.find((i) => i.id === p.itemId) : undefined) ?? (p.kind === 'resolve' || p.kind === 'targets' ? items[items.length - 1] : undefined);
  if (!item) return null;
  const sourceIid = item.source.iid && state.cards[item.source.iid] ? item.source.iid : null;
  const nameOf = (iid: string) => state.defs[state.cards[iid]?.defId]?.name ?? null;
  // A quoted ability another card gave it (613.1f): the latest grant with abilities on this source.
  let grantedBy: string | null = null;
  if (item.kind !== 'spell' && item.source.iid) {
    const grants = (snap.overlay.effects ?? []).filter((e) => e.kind === 'grant' && e.iid === item.source.iid && !!(e as { abilities?: unknown[] }).abilities?.length && e.source);
    const last = grants.sort((a, b) => b.seq - a.seq)[0];
    if (last?.source && last.source !== item.source.iid) grantedBy = nameOf(last.source);
  }
  let does = '';
  try {
    does = item.effects.map(effectWords).filter(Boolean).join(', then ');
  } catch {
    does = '';
  }
  return {
    kind: tw(item.kind === 'spell' ? 'ctx.spell' : item.kind === 'triggered' ? 'ctx.triggered' : 'ctx.activated'),
    item,
    source: item.source.name,
    sourceIid,
    controller: item.controller === viewer ? 'you' : state.players[item.controller]?.name ?? 'a player',
    grantedBy,
    does: does || item.text,
  };
}

/** One line: "Triggered ability of Selvala (yours), from Legolas's Quick Reflexes: deal damage … ". */
export function contextLine(c: PromptContext): string {
  const whose = c.controller === 'you' ? tw('ctx.yours') : tw('ctx.theirs', { name: c.controller });
  return `${tw('ctx.of', { kind: c.kind, name: c.source, whose })}${c.grantedBy ? tw('ctx.givenBy', { name: c.grantedBy }) : ''}: ${c.does}`;
}
