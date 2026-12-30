/**
 * Virtual table — one plain line per event for the game log. Uses the
 * state from before the event, so it can name the cards that moved.
 *
 * Phase 1 shows everything to the one player at the table; in multiplayer
 * this takes the viewer into account and never names hidden cards.
 */
import { publicName } from './faceDown';
import { locate } from './core';
import { groupOf } from './tokenGroups';
import { isModalDfc } from '../rules/engine/halves';
import type { CastInfo, LossReason, Step, TableEvent, TableState, ZoneId } from './types';

const ZONE_NAMES: Record<ZoneId, string> = {
  library: 'library',
  hand: 'hand',
  battlefield: 'battlefield',
  graveyard: 'graveyard',
  exile: 'exile',
  command: 'command zone',
};

function cardName(state: TableState, iid: string): string {
  // A face-down card is "Face-down creature N" in the log, for everyone (708).
  return publicName(state, iid);
}

/**
 * Cards in words: hidden ones counted ("3 cards", not "a card, a card, a card"), identical tokens grouped
 * ("3 Egg tokens"); long lists cut after three names unless `all` (a reveal is shown whole, 701.20).
 */
function names(state: TableState, iids: string[], all = false): string {
  const groups: { name: string; n: number; token: boolean }[] = [];
  for (const id of iids) {
    const name = cardName(state, id);
    const token = !!state.cards[id]?.isToken && !state.cards[id]?.faceDown;
    const g = (name === 'a card' || token) ? groups.find((x) => x.name === name && x.token === token) : undefined;
    if (g) g.n += 1;
    else groups.push({ name, n: 1, token });
  }
  const list = groups.map((g) => (g.name === 'a card' ? (g.n === 1 ? 'a card' : `${g.n} cards`) : g.token && g.n > 1 ? `${g.n} ${g.name} tokens` : g.name));
  if (all || list.length <= 3) return list.join(', ');
  return `${list.slice(0, 3).join(', ')} and ${list.length - 3} more`;
}

/** "a Spirit token", "an Egg token" (the article by the sound of the first letter). */
const article = (word: string) => (/^[aeiou]/i.test(word) && !/^(uni|use|usu|eu|one)/i.test(word) ? 'an' : 'a');

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

const STEP_NAMES: Record<Step, string> = {
  untap: 'Untap step', upkeep: 'Upkeep', draw: 'Draw step', main1: 'First main phase',
  beginning_of_combat: 'Beginning of combat', declare_attackers: 'Declare attackers', declare_blockers: 'Declare blockers',
  combat_damage: 'Combat damage', end_of_combat: 'End of combat', main2: 'Second main phase', end: 'End step', cleanup: 'Cleanup',
};
const LOSS_NAMES: Record<LossReason, string> = {
  life: '0 or less life', poison: '10 poison counters', commander_damage: '21 commander damage',
  empty_library: 'drew from an empty library', conceded: 'conceded', card_effect: 'a card says so', other_won: 'another player won it',
};

/** " (Ana)": whose it was, at a table with more than one player (the line's actor may be someone else). */
const whose = (state: TableState, seat: number) => (state.players.length > 1 && state.players[seat] ? ` (${state.players[seat].name})` : '');

/** The line with who acted in front ("Ana: Cast Bear"), unless it already says whom it is about: "Drew 2 cards (Beto)". */
export function withActor(text: string, actor: string | undefined, players: string[]): string {
  if (!text || !actor || text.startsWith(actor) || players.some((p) => text.startsWith(`${p} `) || text.endsWith(` (${p})`) || text.includes(` (${p}) with `))) return text;
  return `${actor}: ${text}`;
}

const isCreature = (state: TableState, iid: string) => {
  const c = state.cards[iid];
  const def = c ? state.defs[c.copyOf ?? c.defId] : undefined;
  return !!c && (c.faceDown || /\bCreature\b/.test(def?.faces?.[c.faceIndex ?? 0]?.typeLine ?? def?.typeLine ?? ''));
};

/** A spell's card, which the table keeps in the zone it was cast from until it leaves the stack. */
const onStack = (t: TableState, iid: string) => !!(t.rules as { overlay?: { spells?: string[] } } | undefined)?.overlay?.spells?.includes(iid);

const outOf = (zone: ZoneId) => `from ${zone === 'exile' ? '' : 'the '}${ZONE_NAMES[zone]}`;

/** "Cast Bear (kicked, from the graveyard)": how a spell was cast, as the line of its cast says it. */
export function castWords(what: string, c: CastInfo, from?: ZoneId): string {
  const bits = [
    c.x !== undefined && `X=${c.x}`,
    c.kicked && (c.kicked > 1 ? `kicked ×${c.kicked}` : 'kicked'),
    c.alt && c.alt,
    c.free && 'without paying its mana cost',
    (c.from ?? from) && (c.from ?? from) !== 'hand' && outOf((c.from ?? from) as ZoneId),
    c.commanderTax ? `tax ${c.commanderTax}` : false,
  ].filter(Boolean);
  return `Cast ${what}${bits.length ? ` (${bits.join(', ')})` : ''}`;
}

/** 701.22a, 701.25a: how many stayed on top. Never which: the others at the table don't know. */
function keptWords(kept: { by: 'scry' | 'surveil'; of: number }, n: number): string {
  const how = `${kept.by === 'scry' ? 'Scry' : 'Surveil'} ${kept.of}`;
  if (n === kept.of) return `${how}: kept ${n === 1 ? 'it' : 'them all'} on top`;
  return `${how}: kept ${n} of the ${kept.of} on top`;
}

/** `was`: where a moved card really was, when `before` is one seat's view (a card in another hand isn't found there). The zone it leaves is public. */
export function describe(before: TableState, event: TableEvent, was?: { zone: ZoneId; seat: number } | null): string {
  switch (event.type) {
    case 'shuffle':
      return 'Shuffled the library';
    case 'draw': {
      // 121.4: only what the library held is drawn; the rest of the draw is a try that failed.
      const n = Math.min(event.count, before.players[event.seat]?.zones.library.length ?? event.count);
      if (n < 1) return `Couldn't draw: the library is empty${whose(before, event.seat)}`;
      const from = event.by && before.cards[event.by] ? names(before, [event.by]) : 'a card';
      return `${n === 1 ? 'Drew a card' : `Drew ${plural(n, 'card')}`}${whose(before, event.seat)}${from === 'a card' ? '' : ` with ${from}`}${n < event.count ? ', and the library is empty' : ''}`;
    }
    case 'mill':
      // 701.17b: as many as the library held.
      return `Milled ${plural(Math.min(event.count, before.players[event.seat]?.zones.library.length ?? event.count), 'card')}${whose(before, event.seat)}`;
    case 'move': {
      const from = event.iids.length > 0 ? locate(before, event.iids[0])?.zone : undefined;
      // Entering face down (manifest, cloak) or cast face down (morph, disguise): nobody reads its name.
      const what = event.faceDown ? (event.iids.length === 1 ? 'a face-down card' : `${event.iids.length} face-down cards`) : names(before, event.iids);
      const tapped = event.entersTapped ? ` (${event.iids.length === 1 ? 'enters' : 'enter'} tapped)` : '';
      // 608.3: a permanent spell that resolves; it was cast before, and said then.
      if (event.resolved && event.to === 'battlefield') {
        const it = event.iids.every((i) => before.cards[i]?.faceDown) ? names(before, event.iids) : what;
        return `${it[0].toUpperCase()}${it.slice(1)} enters the battlefield${event.entersTapped ? ' tapped' : ''}${whose(before, event.seat)}`;
      }
      if (event.cast) return castWords(what, event.cast, from);
      if (event.to === 'battlefield' && from === 'battlefield') return `Moved ${what}`;
      if (event.to === 'battlefield' && event.put) return `Put ${what} onto the battlefield${from && from !== 'hand' ? ` ${outOf(from)}` : ''}${tapped}`;
      if (event.to === 'battlefield' && from === 'hand') return `Played ${what}${tapped}`;
      if (event.to === 'battlefield' && from === 'command') return `Cast ${what} from the command zone`;
      // 601.2a: it leaves the library as it is announced; the line of its cast says where it was cast from.
      if (event.asSpell) return '';
      // 800.4a: a player left the game and their cards with them (nothing is put into a library).
      if (event.leftGame) return from === 'hand' ? `${plural(event.iids.length, 'card')} in hand left the game` : `${what} left the game`;
      if (event.to === 'library') {
        if (event.kept) return keptWords(event.kept, event.iids.length);
        if (event.shuffled) return `Shuffled ${what} into the library`;
        const where = event.where === 'bottom' ? 'bottom' : 'top';
        if (event.random) return `Put ${names(before, [...event.iids].sort((a, b) => cardName(before, a).localeCompare(cardName(before, b))))} on the ${where} of the library in a random order`;
        if (event.under && where === 'top') return `Put ${what} into the library, ${event.under} card${event.under === 1 ? '' : 's'} below the top`;
        return `Put ${what} on the ${where} of the library`;
      }
      const offStack = event.resolved || (!event.again && event.iids.length > 0 && event.iids.every((i) => onStack(before, i)));
      if (event.to === 'graveyard' && event.iids.length) {
        const left = was ?? locate(before, event.iids[0]);
        // 701.9a: from a hand it is a discard, but not a spell leaving the stack (its card waits in the hand).
        if (left?.zone === 'hand' && !offStack) return `Discarded ${what}${whose(before, left.seat)}`;
        if (from === 'battlefield' && event.sacrifice) {
          // Out of a pile of identical tokens: how many of it.
          const pile = before.cards[event.iids[0]]?.isToken ? groupOf(before, event.iids[0]) : [];
          return `${what} ${event.iids.length > 1 ? 'were' : 'was'} sacrificed${pile.length > 1 && event.iids.every((i) => pile.includes(i)) ? ` (${event.iids.length} of ${pile.length})` : ''}`;
        }
        if (from === 'battlefield' && event.iids.every((i) => isCreature(before, i))) return `${what} died`;
      }
      if (event.discarded) return `Discarded ${what}${whose(before, (was ?? locate(before, event.iids[0]))?.seat ?? event.seat)} → ${ZONE_NAMES[event.to]}`;
      // 608.2n, 701.5a: a spell leaving the stack; the table kept its card where it was cast from.
      if (offStack) return `${what}: stack → ${ZONE_NAMES[event.to]}`;
      // (A card cast from exile, or let go from there, that an effect exiles instead of letting it go to the graveyard.)
      if (from === event.to && event.to === 'exile') return `${what} ${event.iids.length > 1 ? 'stay' : 'stays'} in exile`;
      if (from) return `${what}: ${ZONE_NAMES[from]} → ${ZONE_NAMES[event.to]}`;
      return `${what} → ${ZONE_NAMES[event.to]}`;
    }
    case 'tap':
      if (event.enters && event.tapped) return event.told ? '' : `${names(before, event.iids)} ${event.iids.length > 1 ? 'enter' : 'enters'} tapped`;
      return `${event.tapped ? 'Tapped' : 'Untapped'} ${names(before, event.iids)}`;
    case 'put_back':
      return `Put back ${event.cards.map(({ card }) => (card.faceDown ? 'a face-down card' : before.defs[card.copyOf ?? card.defId]?.name ?? 'a card')).join(', ')} as before`;
    case 'untap_all':
      return 'Untapped everything';
    case 'flip':
      // Turned face up, it's public: say what it was (708.8).
      if (!event.faceDown && before.cards[event.iid]?.faceDown) return `Turned ${cardName(before, event.iid)} face up: ${before.defs[before.cards[event.iid].defId]?.name ?? 'a card'}`;
      // Turned face down (a morph cast from the hand): nobody else reads what it was.
      if (event.faceDown) return before.cards[event.iid]?.faceDown ? `Turned ${cardName(before, event.iid)} face down` : 'Turned a card face down';
      return `Turned ${cardName(before, event.iid)} face up`;
    case 'transform': {
      // 712.9: a modal double-faced card played as its back face enters with that face up; it doesn't transform (701.27a). Named by the face, true either way.
      const card = before.cards[event.iid];
      const def = card ? before.defs[card.copyOf ?? card.defId] : undefined;
      if (card && !card.faceDown && def?.faces && def.faces.length > 1 && (event.enters || isModalDfc(def))) return `${cardName(before, event.iid)}: ${def!.faces![card.faceIndex === 0 ? 1 : 0].name} is face up`;
      return `Transformed ${cardName(before, event.iid)}`;
    }
    case 'counter': {
      const sign = event.delta > 0 ? '+' : '−';
      return `${sign}${Math.abs(event.delta)} ${event.kind} on ${cardName(before, event.iid)}`;
    }
    case 'attach':
      return event.to
        ? `Attached ${cardName(before, event.iid)} to ${cardName(before, event.to)}`
        : `Unattached ${cardName(before, event.iid)}`;
    case 'arrange':
      return `Moved ${cardName(before, event.iid)}`;
    case 'token_create':
      // 114.5: an emblem is not a token.
      if (event.emblem) return `${before.players[event.seat]?.name ?? 'A player'}: got ${/emblem$/i.test(event.def.name) ? `${article(event.def.name)} ${event.def.name}` : `the emblem ${event.def.name}`}`;
      // 608.3f, 111.13: a copy of a permanent spell becomes a token as it resolves: nobody created one.
      if (event.notCreated) return `${event.def.name}: the copy became a token${whose(before, event.seat)}`;
      return `${event.count === 1 ? `Created ${article(event.def.name)} ${event.def.name} token` : `Created ${event.count} ${event.def.name} tokens`}${event.tapped ? ' (tapped)' : ''}${whose(before, event.seat)}`;
    case 'token_art':
      return ''; // looks only: no log line
    case 'copy':
      return `Copied ${cardName(before, event.iid)}`;
    case 'top_revealed':
      return event.on ? 'Playing with the top card revealed' : 'Stopped revealing the top card';
    case 'hand_shown':
      return event.to.length
        ? `Shows their hand to ${event.to.map((s) => before.players[s]?.name ?? 'a player').join(', ')}`
        : 'Stopped showing their hand';
    case 'begin_turn':
      return `Turn ${before.turn + 1} begins`;
    case 'step':
      return STEP_NAMES[event.step];
    case 'reveal':
      return `Revealed ${names(before, event.iids, true)}`;
    case 'become_copy':
      return event.of === null
        ? `${before.defs[before.cards[event.iid]?.defId ?? '']?.name ?? cardName(before, event.iid)} is no longer a copy` // its own name again (707.2)
        : `${cardName(before, event.iid)} became a copy of ${before.defs[event.of]?.name ?? 'a card'}`;
    case 'search_library': {
      if (!event.found.length) return 'Searched their library and found nothing';
      const shown = event.found.filter((f) => event.reveal || (f.to !== 'hand' && f.to !== 'library'));
      const where = [...new Set(event.found.map((f) => `${ZONE_NAMES[f.to]}${f.tapped && f.to === 'battlefield' ? ' tapped' : ''}`))].join(' and ');
      return shown.length === event.found.length
        ? `Searched their library for ${names(before, event.found.map((f) => f.iid))} (to ${where})`
        : `Searched their library and put ${plural(event.found.length, 'card')} into their ${where}`;
    }
    case 'control':
      return `${before.players[event.controller]?.name ?? 'A player'} now controls ${cardName(before, event.iid)}`;
    case 'choose':
      return event.key === 'level'
        ? `${cardName(before, event.iid)} is now level ${event.value}`
        // A card chosen or remembered (a source, the card it was exiled with) is said by name, never by its id.
        : event.value === null ? (event.key === 'suspected' ? `${cardName(before, event.iid)} is no longer suspected` : '') : chosenWords(before, event.key, event.iid, before.cards[event.value] ? cardName(before, event.value) : /^c\d+$/.test(event.value) ? 'a card' : event.value);
    case 'phase':
      return `${names(before, event.iids)} phased ${event.out ? 'out' : 'in'}`;
    case 'goad':
      return `${event.end ? 'No longer goaded:' : 'Goaded'} ${event.iids.map((i) => cardName(before, i)).join(', ')}`;
    case 'monstrous':
      return event.off ? `${cardName(before, event.iid)} is no longer monstrous` : `${cardName(before, event.iid)} became monstrous`;
    case 'designation':
      return before.players.length > 1 && before.players[event.seat]
        ? `${before.players[event.seat].name} ${event.which === 'monarch' ? 'became the monarch' : 'took the initiative'}`
        : event.which === 'monarch' ? 'Became the monarch' : 'Took the initiative';
    case 'venture':
      return `Ventured into ${event.dungeon}: ${event.room}`;
    case 'dungeon_completed':
      return `Completed ${before.players[event.seat]?.dungeon?.name ?? 'a dungeon'}`;
    case 'player_lost':
      return before.players.length > 1 && before.players[event.seat]
        ? `${before.players[event.seat].name} ${event.reason === 'conceded' ? 'conceded' : `lost the game (${LOSS_NAMES[event.reason]})`}`
        : event.reason === 'conceded' ? 'Conceded' : `Lost the game (${LOSS_NAMES[event.reason]})`;
    case 'life':
      // Whose life, when the table has more than one player (the line's actor may be someone else).
      if (event.delta === 0) return '';
      return `Life ${event.delta > 0 ? '+' : '−'}${Math.abs(event.delta)}${before.players.length > 1 && before.players[event.seat] ? ` (${before.players[event.seat].name})` : ''}`;
    case 'player_counter':
      return `${event.kind[0].toUpperCase()}${event.kind.slice(1)} counters ${event.delta > 0 ? '+' : '−'}${Math.abs(event.delta)}${before.players.length > 1 && before.players[event.seat] ? ` (${before.players[event.seat].name})` : ''}`;
    case 'poison':
      return `Poison ${event.delta > 0 ? '+' : '−'}${Math.abs(event.delta)}${whose(before, event.seat)}`;
    case 'commander_damage': {
      // 708.5: a commander that is face down on the battlefield isn't named (with two commanders, nobody learns which it is).
      const owner = Number(event.commander.slice(0, event.commander.indexOf(':'))), defId = event.commander.slice(event.commander.indexOf(':') + 1);
      const field = before.players.flatMap((p) => p.zones.battlefield).map((i) => before.cards[i]).filter((c) => c && c.owner === owner);
      const hidden = !field.some((c) => !c.faceDown && c.defId === defId) && field.some((c) => c.faceDown && c.commander);
      const name = hidden ? 'a face-down commander' : before.defs[defId]?.name ?? 'a commander';
      return `${before.players[event.to]?.name ?? 'A player'}: commander damage from ${name} ${event.delta > 0 ? '+' : '−'}${Math.abs(event.delta)}`;
    }
    case 'mulligan':
      return 'Took a mulligan';
    case 'keep': {
      // 103.5, 103.5c: how many cards the hand will have, for whoever counts them later.
      const p = before.players[event.seat];
      if (!p?.mulligans) return 'Kept the hand';
      const size = Math.max(0, p.zones.hand.length - (p.mulligans - 1));
      return `Kept the hand: ${plural(size, 'card')} after ${plural(p.mulligans, 'mulligan')} (the first is free)`;
    }
    case 'rules':
      return '';
    case 'starting_player':
      return startingPlayerWords(before, event);
    case 'dice':
      return event.pick ? `Picked at random: ${event.result} of ${event.sides}` : event.sides === 2
        ? `Flipped a coin: ${event.result === 1 ? 'heads' : 'tails'}`
        : `Rolled a d${event.sides}: ${event.result}`;
    case 'next_turn':
      return `Turn ${before.turn + 1}: untapped and drew`;
    case 'look_top':
      return `Looked at the top ${plural(event.count, 'card')} of the library`;
    case 'search':
      return 'Searched the library';
    case 'hand_note':
      return event.text;
    case 'commander_casts': {
      const was = before.players[event.seat]?.commanderCasts[event.defId] ?? 0;
      const now = Math.max(0, was + event.delta);
      return `Commander tax of ${before.defs[event.defId]?.name ?? 'a commander'} set by hand: ${2 * now}${before.players.length > 1 && before.players[event.seat] ? ` (${before.players[event.seat].name})` : ''}`;
    }
  }
}

const STATED_MARKS: Record<string, string> = {
  suspected: 'is suspected', renowned: 'becomes renowned', ringBearer: 'is the Ring-bearer', prepared: 'becomes prepared', saddled: 'is saddled', exerted: 'is exerted',
};
const SILENT_MARKS = new Set(['castBy', 'exertedBy', 'foretoldTurn', 'bestowed', 'unattached', 'makerLeft']);

/** What the engine noted on a card: a choice made for it, or the card it was exiled with / made by (never an id). */
function chosenWords(state: TableState, key: string, iid: string, value: string): string {
  if (key === 'exiledWith') return `${cardName(state, iid)} is exiled with ${value}`;
  if (key === 'createdWith') return `${cardName(state, iid)} was made by ${value}`;
  const card = cardName(state, iid);
  // A mark that means something said plainly; the engine's own bookkeeping isn't said (the action has its own line).
  const said = STATED_MARKS[key];
  if (said) return value === '' ? '' : `${card} ${said}`;
  if (SILENT_MARKS.has(key) || /^door\d+$/.test(key) || /^(exhaust|power-?up)/i.test(key)) return '';
  // A chosen player is said by name, never by seat number.
  if (key === 'player' || key === 'players' || key === 'protector') {
    const who = value.split(',').map((v) => (/^\d+$/.test(v) ? state.players[Number(v)]?.name : undefined) ?? v).join(' and ');
    return key === 'protector' ? `${who} protects ${card}` : `Chose ${who} for ${card}`;
  }
  return `Chose ${value} for ${card}`;
}

/**
 * The roll for who goes first, in plain words: "Ana goes first. Rolls: Ana 17, Gabo 12."
 * A tie for the highest shows each round ("Tie, rolled again: …").
 */
export function startingPlayerWords(state: TableState, event: Extract<TableEvent, { type: 'starting_player' }>): string {
  const name = (seat: number) => state.players[seat]?.name ?? `Seat ${seat + 1}`;
  const round = (r: [number, number][]) => [...r].sort((a, b) => b[1] - a[1]).map(([seat, n]) => `${name(seat)} ${n}`).join(', ');
  const rounds = event.rounds.map((r, i) => (i === 0 ? `Rolls: ${round(r)}.` : `Tie, rolled again: ${round(r)}.`));
  return [`${name(event.seat)} goes first.`, ...rounds].join(' ');
}
