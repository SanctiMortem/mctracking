/** Log truth: a line of the log says what really happened, to the right object, in the right number. */
import { describe } from '@/game/describe';
import { locate } from '@/game/core';
import type { TableEvent, TableState } from '@/game/types';
import { computeChars } from '@/rules/engine/characteristics';
import { byHand, nameIn, snap, type Check, type Report, type Step } from './types';

const zoneOf = (t: TableState, iid: string) => { try { return locate(t, iid)?.zone ?? null; } catch { return null; } };

/** What an event's line claims that the table doesn't bear out: `t` the table before it, `next` after it, `moved` what the same step moved before (a countered spell's card has left the stack). */
function lineOf(t: TableState, e: TableEvent, next: TableState, say: Report, moved: ReadonlySet<string>): void {
  const seat = (n: number) => t.players[n]?.name ?? `seat ${n}`;
  switch (e.type) {
    case 'tap': {
      const no = e.iids.filter((x) => t.cards[x]?.tapped === e.tapped);
      if (no.length) say(e.tapped ? 'already tapped' : 'already untapped', `says ${e.tapped ? 'tapped' : 'untapped'} of ${no.map((x) => nameIn(t, x)).join(', ')}, already so (701.26)`);
      return;
    }
    case 'draw': {
      const n = t.players[e.seat]?.zones.library.length ?? 0;
      const said = Number(/^Drew (\d+)/.exec(describe(t, e))?.[1] ?? (/^Drew a card/.test(describe(t, e)) ? 1 : 0));
      if (said > n) say('drew more than there was', `says ${seat(e.seat)} drew ${said}, the library held ${n} (121.4)`);
      if (e.count <= 0) say('drew none', `a draw of ${e.count}`);
      return;
    }
    case 'mill': if (!(t.players[e.seat]?.zones.library.length) || e.count <= 0) say('milled none', `says ${seat(e.seat)} milled, and nothing was`); return;
    case 'counter': {
      const was = t.cards[e.iid]?.counters[e.kind] ?? 0, now = next.cards[e.iid]?.counters[e.kind] ?? 0;
      if (now - was !== e.delta) say('counters by another number', `says ${e.delta} ${e.kind} on ${nameIn(t, e.iid)}, it went from ${was} to ${now}`);
      if (!e.delta) say('no counters', `a line for 0 ${e.kind} counters on ${nameIn(t, e.iid)}`);
      return;
    }
    case 'poison': case 'player_counter': {
      const of = (x: TableState) => (e.type === 'poison' ? x.players[e.seat].poison : x.players[e.seat].counters?.[e.kind] ?? 0);
      if (of(next) - of(t) !== e.delta || !e.delta) say('counters of a player by another number', `says ${e.delta} ${e.type === 'poison' ? 'poison' : e.kind} for ${seat(e.seat)}, it went from ${of(t)} to ${of(next)}`);
      return;
    }
    case 'life': if (next.players[e.seat].life - t.players[e.seat].life !== e.delta) say('life by another number', `says ${e.delta} life for ${seat(e.seat)}`); return;
    case 'control': if (t.cards[e.iid]?.controller === e.controller) say('control that didn\'t change', `says ${seat(e.controller)} now controls ${nameIn(t, e.iid)}, who already did`); return;
    case 'attach': {
      const was = t.cards[e.iid]?.attachedTo ?? null, now = next.cards[e.iid]?.attachedTo ?? null;
      if (was === now) say('attached where it was', `says ${nameIn(t, e.iid)} was ${e.to ? 'attached' : 'unattached'}, nothing changed (701.3b)`);
      else if (e.to && now !== e.to) say('attached to something else', `says attached to ${nameIn(t, e.to)}, it is on ${now ? nameIn(t, now) : 'nothing'}`);
      return;
    }
    case 'become_copy': {
      const a = t.cards[e.iid], b = next.cards[e.iid];
      // (A copy of the same card once more is said as it is.)
      if (e.of === null && a && b && a.copyOf === b.copyOf && a.faceIndex === b.faceIndex) say('a copy that changed nothing', `says ${nameIn(t, e.iid)} ${e.of === null ? 'is no longer a copy' : 'became a copy'}, nothing changed`);
      return;
    }
    // (Goaded again by the same player adds nothing, 701.15d, and lasts longer: true as said.)
    case 'monstrous': if (!!t.cards[e.iid]?.monstrous === !e.off) say('monstrous already', `says ${nameIn(t, e.iid)} became monstrous again (701.37a)`); return;
    case 'designation': if (t[e.which] === e.seat) say('a designation already held', `says ${seat(e.seat)} became the ${e.which}, who already was`); return;
    case 'flip': if (t.cards[e.iid]?.faceDown === e.faceDown) say('turned as it was', `says ${nameIn(t, e.iid)} was turned ${e.faceDown ? 'down' : 'up'}, already so`); return;
    // (The same colour chosen again is a new choice, and lasts longer: true as said.)
    case 'phase': { const no = e.iids.filter((x) => (zoneOf(t, x) === 'battlefield') !== e.out); if (no.length) say('phased as it was', `says phased ${e.out ? 'out' : 'in'} of ${no.map((x) => nameIn(t, x)).join(', ')}`); return; }
    case 'token_create': if (e.count < 1) say('no tokens', `a line for ${e.count} tokens`); return;
    case 'move': {
      // The zone a line says a card leaves is the one it leaves (a spell's card waits in the zone it was cast from, 405.1).
      const says = /: (\w+) → /.exec(describe(t, e))?.[1], spells = snap(t)?.overlay.spells ?? [];
      const really = e.iids.map((x) => (e.resolved || (!e.again && spells.includes(x) && !moved.has(x)) ? 'stack' : zoneOf(t, x))).filter(Boolean);
      if (says && really.length && !really.includes(says as never)) say(`said to leave the ${says}`, `"${describe(t, e)}", but it was in: ${really.join(', ')}`);
      if (!e.iids.length) say('nothing moved', `a line for a move of nothing to ${e.to}`);
      const stay = e.to === 'library' || e.positions ? [] : e.iids.filter((x) => zoneOf(t, x) === e.to && !!next.cards[x]);
      if (stay.length && !e.asSpell && !e.resolved && !e.cast) say(`moved where it was (${e.to})`, `says ${stay.map((x) => nameIn(t, x)).join(', ')} moved to ${e.to}, already there`);
      // One line for all of them names the zone the first one leaves.
      const from = new Set(e.iids.map((x) => zoneOf(t, x)));
      if (from.size > 1 && !e.leftGame) say('one line for several zones', `one line for cards that left ${[...from].join(' and ')}: "${describe(t, e)}"`);
      return;
    }
  }
}

export const logTruth: Check = {
  name: 'log truth',
  asserts: 'every line of the log about an object or a player matches the change that event made: nothing is announced that did not happen, and the number is the real one',
  rules: '701.26, 121.4, 122.1, 701.3b, 701.21a',
  run: (s, say) => { if (byHand(s.action)) return;
    const moved = new Set<string>();
    s.events.forEach((e, k) => {
      lineOf(s.tables[k], e, s.tables[k + 1], say, moved);
      if (e.type === 'move' && !e.cast) e.iids.forEach((x) => moved.add(x));
      // A card put on top of a library and shuffled away by the next event was shuffled in: nobody ever saw it on top.
      // (Cards of that library put back in some order, which a player may then shuffle, were there.)
      const next = s.events.slice(k + 1).find((x) => x.type !== 'rules');
      if (e.type === 'move' && e.to === 'library' && next?.type === 'shuffle' && e.iids.every((x) => zoneOf(s.tables[k], x) !== 'library') && !/^Shuffled/.test(describe(s.tables[k], e)) && e.iids.every((x) => s.after.cards[x]?.owner === next.seat)) say('said to be put there, and shuffled at once', `"${describe(s.tables[k], e)}", then that library is shuffled`);
    }); },
};

/** A permanent that entered and was at once tapped and untapped again: the replaced event was logged beside the one that replaced it. */
export const noGhosts: Check = {
  name: 'no replaced event logged',
  asserts: 'an event that a replacement effect changed is not in the log beside what happened instead: no permanent is tapped and untapped, changed and changed back, within one batch of events',
  rules: '614.6',
  run: (s, say) => {
    if (byHand(s.action)) return;
    const last = new Map<string, { k: number; v: string }>();
    s.events.forEach((e, k) => {
      if (e.type === 'step' || e.type === 'begin_turn') { last.clear(); return; }
      const now: [string, string, string][] = e.type === 'tap' ? e.iids.map((x) => [x, 'tapped', String(e.tapped)]) : e.type === 'transform' ? [[e.iid, 'face', String(s.tables[k + 1].cards[e.iid]?.faceIndex)]] : [];
      for (const [x, what, v] of now) {
        const was = last.get(`${x}|${what}`);
        // (Side by side: something that resolves in between may well turn it back.)
        if (was && was.v !== v && k - was.k <= 2 && s.now && s.was && s.now.stack.history.at(-1)?.item.id === s.was.stack.history.at(-1)?.item.id) say(`${what} and back`, `${nameIn(s.after, x)}: ${what} changed and changed back in one go`);
        last.set(`${x}|${what}`, { k, v });
      }
    });
  },
};

/** Nothing leaves the stack, and nobody loses, without the record saying how. */
export const nothingSilent: Check = {
  name: 'nothing happens unsaid',
  asserts: 'an item that left the stack is in its history with what became of it; a permanent destroyed had no indestructible; a card of a public zone never disappears',
  rules: '405.1, 608.2n, 702.12b',
  run: (s, say) => {
    if (!s.was || !s.now) return;
    if (!byHand(s.action) && s.action!.kind !== 'cancel' && s.action!.kind !== 'start') {
      const still = new Set([...s.now.stack.items, ...s.now.stack.pendingTriggers].map((i) => i.id)), told = new Set(s.now.stack.history.map((h) => h.item.id));
      const left = new Set(s.events.flatMap((e) => (e.type === 'player_lost' ? [e.seat] : [])));
      if (s.now.stack.history.length < 30) for (const i of s.was.stack.items) if (!still.has(i.id) && !told.has(i.id) && !left.size) say('left the stack unsaid', `${i.source.name} (${i.text}) is no longer on the stack and its history doesn't say why`);
    }
    s.events.forEach((e, k) => {
      if (e.type !== 'move' || !e.destroy) return;
      const t = s.tables[k], chars = computeChars({ table: t, overlay: (snap(t) ?? s.was!).overlay }, s.behaviourOf);
      const no = e.iids.filter((x) => chars.of(x)?.keywords.includes('indestructible'));
      if (no.length && k === 0) say('destroyed though indestructible', `${no.map((x) => nameIn(t, x)).join(', ')} destroyed (702.12b)`);
    });
    for (const [iid, c] of Object.entries(s.before.cards)) if (!s.after.cards[iid] && !c.isToken && !s.after.hiddenIds && !c.copyOf) say('a card is gone', `${nameIn(s.before, iid)} is nowhere`);
  },
};

export const stepOf = (s: Omit<Step, 'was' | 'now'>): Step => ({ ...s, was: snap(s.before), now: snap(s.after) });
