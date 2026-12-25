/**
 * What is asking, for every question sheet (Gabo, 2026-12-12: "choose a target for Selvala" did not say it was
 * the trigger Legolas's Quick Reflexes gave her): the kind (spell, triggered or activated ability), its source
 * and controller, the card that granted the ability when it was granted, and what it will do, in a line.
 */
import type { SeatId, TableState } from '@/game';
import type { RulesSnapshot } from '@/rules/engine/live';
import type { StackItem } from '@/rules/stack/stack';
import { effectWords } from '@/rules/stack/words';

import { doingWords } from './askData';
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
  /** `does` is whole in the app's language: it is shown instead of the card's own English line. */
  said?: boolean;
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
  // In Spanish, when every effect has its words. Someone else's: said of them by name, never "tú".
  const mine = item.controller === viewer;
  const said = item.effects.length ? doingWords({ effects: item.effects, ...(mine ? {} : { actor: 'controller', you: state.players[item.controller]?.name }) }) : null;
  return {
    kind: tw(item.kind === 'spell' ? 'ctx.spell' : item.kind === 'triggered' ? 'ctx.triggered' : 'ctx.activated'),
    item,
    source: item.source.name,
    sourceIid,
    controller: item.controller === viewer ? 'you' : state.players[item.controller]?.name ?? 'a player',
    grantedBy,
    does: said ?? (does || item.text),
    ...(said ? { said: true } : {}),
  };
}

/** A card with this name that this player can see now: on the table, in a graveyard or exile, in a command zone, in their own hand. */
export function seenByName(state: TableState, name: string, viewer: SeatId = 0): string | null {
  for (const p of [...state.players].sort((a, b) => Number(b.seat === viewer) - Number(a.seat === viewer))) {
    for (const z of ['battlefield', 'command', 'hand', 'graveyard', 'exile'] as const) {
      if (z === 'hand' && p.seat !== viewer) continue;
      const hit = p.zones[z].find((iid) => called(state, iid, name) && (!state.cards[iid].faceDown || state.cards[iid].controller === viewer));
      if (hit) return hit;
    }
  }
  return null;
}
function called(state: TableState, iid: string, name: string): boolean {
  const c = state.cards[iid];
  const d = c && state.defs[c.copyOf ?? c.defId];
  return !!d && (d.name === name || !!d.faces?.some((f) => f.name === name));
}

/**
 * The card a question is about when nothing on the stack asks it (a cost of the card being cast, a permanent as it
 * enters, a commander going to the command zone): a tap on it shows the card, as with the others.
 */
export function askedCard(state: TableState, snap: RulesSnapshot, viewer: SeatId = 0): { iid: string; name: string } | null {
  const p = snap.pending;
  if (!p || p.seat !== viewer) return null;
  const q = snap.private[String(viewer)]?.question as { ask?: { p?: Record<string, unknown>; src?: string } } | undefined;
  const said = q?.ask?.p?.card ?? q?.ask?.src;
  const own = p.kind === 'replay' && 'iid' in p.action && 'seat' in p.action && p.action.seat === viewer && typeof p.action.iid === 'string' && state.cards[p.action.iid] ? p.action.iid : null;
  if (typeof said === 'string') {
    const iid = own && called(state, own, said) ? own : seenByName(state, said, viewer);
    if (iid) return { iid, name: said };
  }
  const name = own ? state.defs[state.cards[own].defId]?.name : undefined;
  return own && name ? { iid: own, name } : null;
}

/** One line: "Triggered ability of Selvala (yours), from Legolas's Quick Reflexes: deal damage … ". */
export function contextLine(c: PromptContext): string {
  const whose = c.controller === 'you' ? tw('ctx.yours') : tw('ctx.theirs', { name: c.controller });
  return `${tw('ctx.of', { kind: c.kind, name: c.source, whose })}${c.grantedBy ? tw('ctx.givenBy', { name: c.grantedBy }) : ''}: ${c.does}`;
}
