/**
 * Keyword actions (701) while a stack item resolves: the engine works out what happens and
 * asks the player for the choices the rules give them (which permanents to proliferate,
 * what to discard when conniving, whether an explored card goes to the graveyard).
 *
 * Each action produces ordinary table events (tokens, counters, draws, moves) plus a
 * `keyword_action` game event, for "whenever you proliferate / a creature you control
 * explores". Anything it can't do exactly goes to `manual`.
 */
import { publicName } from '@/game/faceDown';
import { askKey } from '../stack/ask';
import type { SeatId } from '@/game/types';
import type { Effect, ObjectSpec } from '../behaviour/types';
import { customTokenDef } from '@/game/actions';
import { EARTHBEND_TARGET, spellAsCast, type KeywordHelpers } from '../stack/resolve';
import { cardFront } from './halves';
import { defIdOf, objInfo } from './objects';
import { armyTokenDef, predefinedTokenDef } from './tokens';
import { dungeonNamed, dungeons, isLastRoom } from './designations';
import { bearerOf, RING_ACTION, ringEmblem, ringOf } from './ring';
import { isPrepared, prepareSpellOf } from './prepared';
import { keywordAbilityAction } from './keywordAbilities';

type KeywordEffect = Extract<Effect, { kind: 'keyword_action' }>;

const isLandCard = (h: KeywordHelpers, iid: string) => {
  const c = h.table.cards[iid];
  const d = c && h.table.defs[defIdOf(c)];
  // A card's characteristics in the library are its front face's (711.4a / 712.8a).
  const tl = cardFront(d).typeLine;
  return /\bland\b/i.test(tl.split(' — ')[0]);
};
/** Has this subtype now (after layers when the caller gave them; the resolver's own matcher ignores subtypes). */
const hasSubtype = (h: KeywordHelpers, iid: string, sub: string) => {
  const c = h.table.cards[iid];
  const tl = h.ctx.charsOf?.(iid)?.typeLine ?? (c && objInfo(h.table, iid)?.typeLine) ?? '';
  return (tl.split(' — ')[1] ?? '').split(' ').some((x) => x.toLowerCase() === sub.toLowerCase());
};
const nameOf = (h: KeywordHelpers, iid: string) => publicName(h.table, iid, 'that card');
const seatName = (h: KeywordHelpers, seat: SeatId) => h.table.players[seat]?.name ?? 'A player';

/** The Army tokens a resolution's amass made so far (they aren't on the table until it ends). */
const armiesMade = new WeakMap<object, { seat: SeatId; iid: string; type: string }[]>();

/**
 * 701.44d, 701.50c: several permanents explore or connive "at the same time": players in APNAP order,
 * each choosing which of theirs goes first (what each gets depends on it).
 */
function inChosenOrder(h: KeywordHelpers, iids: string[], verb: string): string[] {
  const n = h.table.players.length;
  const seats = [...new Set(iids.map((x) => h.table.cards[x]?.controller ?? h.me))].sort((a, b) => ((a - h.table.activeSeat + n) % n) - ((b - h.table.activeSeat + n) % n));
  return seats.flatMap((seat) => {
    const mine = iids.filter((x) => (h.table.cards[x]?.controller ?? h.me) === seat);
    if (mine.length < 2) return mine;
    const a = h.ask({ kind: 'order_items', first: true, seat, items: mine.map((x) => ({ id: x, label: nameOf(h, x) })), text: `${seatName(h, seat)}: ${verb} — in which order? (the first goes first)`, ask: askKey('orderCards', { verb }) });
    const order = Array.isArray(a) ? (a as string[]).filter((x) => mine.includes(x)) : [];
    return [...order, ...mine.filter((x) => !order.includes(x))];
  });
}

/** "Elves" → "Elf", "Zombies" → "Zombie" (the Army's creature type, 701.47a). */
export function singularType(plural: string): string {
  const special: Record<string, string> = { Elves: 'Elf', Dwarves: 'Dwarf', Wolves: 'Wolf', Sphinxes: 'Sphinx', Foxes: 'Fox' };
  return special[plural] ?? plural.replace(/s$/, '');
}

export function keywordAction(e: KeywordEffect, i: number, h: KeywordHelpers): void {
  const name = e.name.toLowerCase();
  const times = e.amount !== undefined ? h.amount(e.amount) : e.param && /^\d+$/.test(e.param) ? Number(e.param) : 1;
  if (times === null) return h.manual(`${name} (how many?)`);
  const who = h.players(e.who ?? 'you', i);
  const self: ObjectSpec = { quantifier: 'this' };

  switch (name) {
    // 702.85a: exile cards from the top of your library until you exile a nonland card whose mana value
    // is less than this spell's; you may cast it without paying its mana cost; then put all the exiled
    // cards that weren't cast on the bottom of your library in a random order (not the graveyard).
    // 'exile_until_cast': the same procedure for another card's wording ("exile cards from the top of your
    // library until you exile a legendary nonland card with lesser mana value; you may cast it without
    // paying its mana cost; put the rest on the bottom in a random order"): `amount` is the mana value
    // to stay under, `what` an extra description the card must fit. Not the keyword: nothing "cascades".
    case 'exile_until_cast':
    case 'cascade': {
      const mvOf = (iid: string | null | undefined): number | null => {
        const c = iid ? h.table.cards[iid] : undefined;
        const d = c ? h.table.defs[defIdOf(c)] : undefined;
        if (!d) return null;
        const own = objInfo(h.table, iid!)?.manaValue;
        if (typeof own === 'number') return own;
        if (typeof d.manaValue === 'number') return d.manaValue;
        // 202.3: from the mana cost (X is 0 off the stack; {2/W} counts 2); a card with no cost is 0.
        const cost = d.faces?.[0] && 'manaCost' in d.faces[0] ? (d.faces[0] as { manaCost?: string }).manaCost ?? d.manaCost : d.manaCost;
        return [...(cost ?? '').matchAll(/\{([^}]+)\}/g)].reduce((t, [, sym]) => t + (/^\d+$/.test(sym) ? Number(sym) : sym === 'X' ? 0 : /^2\//.test(sym) ? 2 : 1), 0);
      };
      const src = h.item.source.iid;
      // 702.85a: "this spell's mana value": of the half or face cast, X and all (202.3e, 709.3b), as it last was if it has left the stack.
      const castValue = (iid: string) => {
        const mine = h.ctx.stackItems?.filter((x) => x.kind === 'spell' && x.source.iid === iid) ?? [];
        // (The copy cast of a prepared permanent's spell, 723.3c, is its own spell: never the permanent's mana value.)
        const spell = mine.find((x) => !x.copy) ?? mine[0];
        return (spell && spellAsCast(h.table, spell)?.manaValue) ?? h.item.context?.lki?.manaValue;
      };
      const mv = name === 'exile_until_cast' ? (e.amount !== undefined ? h.amount(e.amount) : null) : src ? castValue(src) ?? objInfo(h.table, src)?.manaValue ?? mvOf(src) : null;
      if (mv === null || mv === undefined) return h.manual(name === 'cascade' ? 'cascade (the spell\'s mana value is unknown)' : 'exile cards from the top of your library until one fits (the mana value to stay under is unknown)');
      const label = name === 'cascade' ? 'cascade' : h.item.source.name;
      const lib = h.library[h.me] ?? [];
      let k = 0;
      let hit: string | null = null;
      for (; k < lib.length; k++) {
        if (isLandCard(h, lib[k])) continue;
        const v = mvOf(lib[k]);
        if (v === null) return h.manual('cascade (a card\'s mana value is unknown)');
        if (name === 'exile_until_cast' && e.what && !h.fits(lib[k], { ...e.what, quantifier: 'a', noun: undefined, zone: 'library', controller: undefined }, h.me)) continue;
        if (v < mv) { hit = lib[k]; k++; break; }
      }
      const exiled = lib.slice(0, k);
      h.library[h.me] = lib.slice(k);
      if (name === 'cascade') h.keywordEvent(h.me, 'cascade');
      if (!exiled.length) return;
      // Exiled face up: everyone sees them (the list is the question's words and the log's).
      h.out.tableEvents.push({ type: 'reveal', seat: h.me, iids: exiled });
      h.moveEach(exiled, 'exile');
      // "As you cascade, you may put a land card from among the exiled cards onto the battlefield tapped":
      // after the last card is exiled, before deciding whether to cast (one land for each permanent that says so).
      const put: string[] = [];
      for (const extra of name === 'cascade' ? h.ctx.rules?.cascadePuts?.(h.me) ?? [] : []) {
        const lands = exiled.filter((x) => !put.includes(x) && x !== hit && h.fits(x, { ...extra.put, quantifier: 'a', noun: undefined, zone: 'exile', controller: undefined }, h.me));
        if (!lands.length) continue;
        const a = h.ask({ kind: 'choose_objects', seat: h.me, among: lands, min: 0, max: 1, none: 'No land', text: `${seatName(h, h.me)}: ${extra.source} — cascade exiled ${lands.length === 1 ? nameOf(h, lands[0]) : `${lands.length} land cards`}: put one onto the battlefield${extra.tapped ? ' tapped' : ''}?`, ask: askKey(`${lands.length === 1 ? 'cascadeLand' : 'cascadeLands'}${extra.tapped ? 'Tapped' : ''}`, { source: extra.source, x: lands.length === 1 ? nameOf(h, lands[0]) : lands.length }) });
        if (a === undefined) { h.manual(`${extra.source}: you may put a land card from among the exiled cards onto the battlefield${extra.tapped ? ' tapped' : ''}`); continue; }
        const land = (a as string[]).find((x) => lands.includes(x));
        if (!land) continue;
        put.push(land);
        h.moveEach([land], 'battlefield');
        if (extra.tapped) h.out.tableEvents.push({ type: 'tap', seat: h.me, iids: [land], tapped: true, enters: true });
      }
      let cast = false;
      // 101.2, 601.2c: a card that can't be cast isn't offered, only said (one a land just put there could be the target of still is).
      const no = hit && !put.length ? h.ctx.cantCast?.(h.me, hit) : null;
      if (hit && no) h.say(`${label}: ${nameOf(h, hit)} can't be cast (${no})`);
      else if (hit) {
        const others = exiled.filter((x) => x !== hit && !put.includes(x)).map((x) => nameOf(h, x));
        const a = h.ask({ kind: 'choose_objects', seat: h.me, among: [hit], min: 0, max: 1, none: "Don't cast it",
          text: `${seatName(h, h.me)}: ${label} (mana value less than ${mv}) exiled ${exiled.length} card${exiled.length > 1 ? 's' : ''}${others.length ? ` (${others.join(', ')}, then ${nameOf(h, hit)})` : ''}: cast ${nameOf(h, hit)} without paying its mana cost? The rest go to the bottom of your library in a random order.`, ask: askKey(others.length ? 'cascadeThen' : 'cascade', { source: label, mv, n: exiled.length, card: nameOf(h, hit), ...(others.length ? { others: others.join(', ') } : {}) }), casts: { [hit]: 'exile' } });
        if (a === undefined) return h.manual(`${label}: you may cast ${nameOf(h, hit)} without paying its mana cost; the other exiled cards go to the bottom in a random order`);
        cast = (a as string[]).includes(hit);
        if (cast) (h.out.casts ??= []).push({ seat: h.me, iid: hit, info: { free: true, from: 'exile' }, ...(name === 'cascade' ? { otherwise: 'bottom_random' as const, mvMax: mv - 1 } : {}) });
      }
      // (Without the word "cascade", a card found but not cast isn't one of "the rest": it stays exiled.)
      const rest = exiled.filter((x) => !((cast || name !== 'cascade') && x === hit) && !put.includes(x));
      if (rest.length) (h.out.bottomRandom ??= []).push({ seat: h.me, iids: rest });
      return;
    }

    // 702.75a: look at the top N, exile one face down (linked to this permanent: only it can play it, and
    // only its owner sees it), the rest on the bottom in a random order.
    case 'hideaway': {
      const src = h.item.source.iid;
      const lib = h.library[h.me] ?? [];
      const top = lib.slice(0, times);
      if (!top.length) return;
      let pick = top[0];
      if (top.length > 1) {
        const a = h.ask({ kind: 'choose_objects', seat: h.me, among: top, min: 1, max: 1, text: `${seatName(h, h.me)}: hideaway — exile one face down under ${src ? nameOf(h, src) : 'it'} (the rest go to the bottom in a random order)`, ask: askKey(src ? 'hideaway' : 'hideawayIt', src ? { card: nameOf(h, src) } : undefined) });
        if (a === undefined) return h.manual(`hideaway ${times}: look at the top ${times}, exile one face down, the rest on the bottom in a random order`);
        pick = (a as string[]).find((x) => top.includes(x)) ?? top[0];
      }
      h.library[h.me] = lib.slice(top.length);
      // One move, face down: nobody else (the log included) reads it.
      h.out.tableEvents.push({ type: 'move', seat: h.me, iids: [pick], to: 'exile', faceDown: true });
      h.moved[pick] = 'exile';
      // (A second instance of hideaway on the same permanent: its card is linked as one more card exiled with it, 607.2a.)
      // (400.7: nothing with its id now is the permanent this ability came from.)
      if (src && h.zoneNow(src) === 'gone') h.manual('hideaway: the permanent it was exiled with is gone, so nothing lets you play that card');
      const first = src && h.zoneNow(src) !== 'gone' ? h.ctx.overlay?.hidden?.[src] : undefined;
      if (src && first && first !== pick && h.table.players.some((p) => p.zones.exile.includes(first))) h.out.overlayEvents.push({ type: 'exiled_with', source: src, iids: [pick] });
      else if (src && h.zoneNow(src) !== 'gone') h.out.overlayEvents.push({ type: 'hidden', source: src, iid: pick });
      const rest = top.filter((x) => x !== pick);
      if (rest.length) (h.out.bottomRandom ??= []).push({ seat: h.me, iids: rest });
      h.keywordEvent(h.me, 'hideaway');
      return;
    }

    // 701.16: create a Clue token. "Investigate twice" is two investigations.
    case 'investigate': {
      if (!who) return h.manual('investigate (who?)');
      for (const seat of who) {
        h.mintTokens(seat, predefinedTokenDef('Clue')!, times);
        for (let k = 0; k < times; k++) h.keywordEvent(seat, 'investigate');
      }
      return;
    }

    // 701.34: choose any number of permanents and/or players that have a counter; give each one
    // more of each kind already there.
    case 'proliferate': {
      for (let k = 0; k < times; k++) proliferate(h);
      return;
    }

    // 701.36: create a token that's a copy of a creature token you control.
    case 'populate': {
      for (let k = 0; k < times; k++) {
        // (Every battlefield list: a token you took control of sits in its owner's.)
        const tokens = h.table.players.flatMap((p) => p.zones.battlefield).filter((iid) =>
          h.zoneNow(iid) === 'battlefield' && h.table.cards[iid].isToken && h.table.cards[iid].controller === h.me
          && h.fits(iid, { quantifier: 'a', types: ['creature'] }, h.me));
        // 608.2c: a token this same resolution made a moment ago is one of them (it isn't on the table yet, so it is offered by name).
        const made = h.madeNow({ quantifier: 'a', types: ['creature'], controller: 'you' }, h.me).filter((m) => !tokens.includes(m.iid));
        const known = made.filter((m, at) => made.findIndex((x) => x.name === m.name) === at);
        tokens.push(...known.map((m) => m.iid));
        // 701.36b: nothing to copy, nothing happens; said, or it looks as if the card didn't work.
        if (!tokens.length) return h.say(`${h.item.source.name}: ${seatName(h, h.me)} has no creature token to copy, so populate does nothing (701.36b)`);
        let pick = tokens[0];
        if (tokens.length > 1) {
          const text = `${seatName(h, h.me)}: populate — choose a creature token to copy`, ask = askKey('populate');
          const a = h.ask(known.length ? { kind: 'choose_option', seat: h.me, options: tokens.map((x) => known.find((m) => m.iid === x)?.name ?? nameOf(h, x)), text, ask } : { kind: 'choose_objects', seat: h.me, among: tokens, min: 1, max: 1, text, ask });
          if (a === undefined) return h.manual('populate: choose a creature token you control and copy it');
          pick = (Array.isArray(a) ? (a as string[]).find((x) => tokens.includes(x)) : tokens[Number(a)]) ?? tokens[0];
        }
        h.copyToken(h.me, pick);
        h.keywordEvent(h.me, 'populate');
      }
      return;
    }

    // 701.46: if it has no +1/+1 counters, put N on it.
    case 'adapt': {
      const iids = h.objects(e.what ?? self, i);
      if (iids === null) return h.manual(`adapt ${times}`);
      for (const iid of iids) {
        if (h.countersNow(iid, '+1/+1') === 0) h.out.tableEvents.push({ type: 'counter', seat: h.me, iid, kind: '+1/+1', delta: times });
        h.keywordEvent(h.me, 'adapt', iid);
      }
      return;
    }

    // 702.112a: renown N as it resolves: if it isn't renowned, N +1/+1 counters and it becomes renowned (702.112b:
    // kept as `chosen.renowned`, cleared when it leaves the battlefield).
    case 'renown': {
      const iids = h.objects(e.what ?? self, i);
      if (iids === null) return h.manual(`renown ${times}`);
      for (const iid of iids) {
        if (h.zoneNow(iid) !== 'battlefield' || h.table.cards[iid].chosen?.renowned || h.out.tableEvents.some((ev) => ev.type === 'choose' && ev.iid === iid && ev.key === 'renowned' && ev.value)) continue;
        h.out.tableEvents.push({ type: 'counter', seat: h.me, iid, kind: '+1/+1', delta: times });
        h.out.tableEvents.push({ type: 'choose', seat: h.me, iid, key: 'renowned', value: '1' });
        h.keywordEvent(h.me, 'renown', iid);
      }
      return;
    }

    // 701.37: if it isn't monstrous, put N +1/+1 counters on it and it becomes monstrous.
    case 'monstrosity': {
      const iids = h.objects(e.what ?? self, i);
      if (iids === null) return h.manual(`monstrosity ${times}`);
      for (const iid of iids) {
        if (h.table.cards[iid].monstrous || h.out.tableEvents.some((ev) => ev.type === 'monstrous' && ev.iid === iid)) continue;
        h.out.tableEvents.push({ type: 'counter', seat: h.me, iid, kind: '+1/+1', delta: times });
        h.out.tableEvents.push({ type: 'monstrous', seat: h.me, iid });
        h.keywordEvent(h.me, 'monstrosity', iid);
      }
      return;
    }

    // 701.47: if you don't control an Army, create a 0/0 black <Type> Army; then put N +1/+1
    // counters on an Army you control. If it isn't a <Type>, it becomes one as well.
    case 'amass': {
      if (!who) return h.manual(`amass ${e.param ?? ''} ${times}`);
      const type = singularType(e.param ?? 'Zombies');
      for (const seat of who) {
        const armies = h.table.players.flatMap((p) => p.zones.battlefield).filter((iid) =>
          h.zoneNow(iid) === 'battlefield' && h.table.cards[iid].controller === seat && h.fits(iid, { quantifier: 'a', types: ['creature'] }, seat) && hasSubtype(h, iid, 'Army'));
        // 701.47a: the Army an earlier amass of this same resolution made is there for the next one.
        const made = armiesMade.get(h.out) ?? [];
        armies.push(...made.filter((x) => x.seat === seat).map((x) => x.iid));
        let army: string;
        if (!armies.length) { army = h.mintTokens(seat, armyTokenDef(type), 1)[0]; armiesMade.set(h.out, [...made, { seat, iid: army, type }]); }
        else if (armies.length === 1) army = armies[0];
        else {
          const a = h.ask({ kind: 'choose_objects', seat, among: armies, min: 1, max: 1, text: `${seatName(h, seat)}: amass — choose an Army`, ask: askKey('amassArmy') });
          if (a === undefined) { h.manual(`amass ${type}s ${times}: put the counters on an Army you control`); continue; }
          army = (a as string[]).find((x) => armies.includes(x)) ?? armies[0];
        }
        h.out.tableEvents.push({ type: 'counter', seat, iid: army, kind: '+1/+1', delta: times });
        if (armies.includes(army) && !made.some((x) => x.iid === army && x.type === type) && !hasSubtype(h, army, type)) {
          h.out.overlayEvents.push({ type: 'effect', effect: { kind: 'becomes', iid: army, until: 'permanent', by: seat, turn: h.table.turn, source: h.item.source.iid, addSubtypes: [type] } });
        }
        h.keywordEvent(seat, 'amass', armies.includes(army) ? army : undefined);
      }
      return;
    }

    // 701.50: its controller draws N, then discards N; for each nonland card discarded, put a
    // +1/+1 counter on it. A permanent that left the battlefield still connives (701.50c).
    case 'connive': {
      let iids = h.objects(e.what ?? self, i);
      if (iids === null) return h.manual('connive (choose which creature)');
      if (!iids.length && (e.what ?? self).quantifier === 'this' && h.item.source.iid) iids = [h.item.source.iid];
      if (times <= 0) return; // 701.50e: conniving 0 is no event at all
      for (const iid of inChosenOrder(h, iids, 'connive')) connive(h, iid, times);
      return;
    }

    // 701.44: reveal the top card; a land goes to your hand; otherwise put a +1/+1 counter on the
    // creature, and you may put the card into your graveyard.
    case 'explore': {
      let iids = h.objects(e.what ?? self, i);
      if (iids === null) return h.manual('explore (choose which creature)');
      if (!iids.length && (e.what ?? self).quantifier === 'this' && h.item.source.iid) iids = [h.item.source.iid];
      for (const iid of inChosenOrder(h, iids, 'explore')) for (let k = 0; k < times; k++) explore(h, iid);
      return;
    }

    // 701.15: goaded until your next turn; it attacks each combat if able, and a player other than you if able.
    case 'goad': {
      const iids = h.objects(e.what ?? self, i);
      if (iids === null) return h.manual('goad (choose which creatures)');
      if (e.duration && e.duration !== 'until_your_next_turn') h.manual(`goaded ${e.duration.replace(/_/g, ' ')}: the table ends it at your next turn; keep it by hand after that`);
      const on = iids.filter((x) => h.zoneNow(x) === 'battlefield');
      if (on.length) h.out.tableEvents.push({ type: 'goad', seat: h.me, iids: on });
      for (const x of on) h.keywordEvent(h.me, 'goad', x);
      return;
    }

    // 723.3a: "this creature becomes prepared": the designation, only with a prepare spell and when it isn't prepared already.
    case 'prepared': {
      const src = h.item.source.iid;
      const c = src ? h.table.cards[src] : undefined;
      if (!src || !c || h.zoneNow(src) !== 'battlefield' || isPrepared(c) || !prepareSpellOf(h.table.defs[c.copyOf ?? c.defId])) return;
      h.out.tableEvents.push({ type: 'choose', seat: c.controller, iid: src, key: 'prepared', value: '1' });
      return;
    }

    // 726: the monarch draws at their end step; combat damage to them takes it (rules/engine/designations.ts).
    case 'monarch':
    case 'initiative': {
      if (!who || who.length !== 1) return h.manual(`${name === 'monarch' ? 'become the monarch' : 'take the initiative'} (who?)`);
      const seat = who[0];
      // You can't become the monarch while you are (724.4); taking the initiative again still ventures (725.2).
      if (name === 'monarch' && h.table.monarch === seat) return;
      h.out.tableEvents.push({ type: 'designation', seat, which: name });
      h.keywordEvent(seat, name);
      return;
    }

    // 701.40: the top card of your library onto the battlefield face down as a 2/2 creature.
    // 701.62 manifest dread: look at the top two, manifest one, put the other into your graveyard.
    // 701.58: cloak is manifest, and the face-down permanent has ward {2}.
    case 'cloak': {
      if (!who) return h.manual('cloak (who?)');
      for (const seat of who) for (let k = 0; k < times; k++) manifest(h, seat, false, 'cloak');
      return;
    }
    case 'manifest':
    case 'manifest dread': {
      if (!who) return h.manual(`${name} (who?)`);
      // "Manifest a card from your hand" (701.40e): the card the player picks, not the top of the library.
      if (name === 'manifest' && e.what?.zone === 'hand') {
        // "Each manifest two cards from their hands": one at a time (701.40e), as many as the hand has.
        for (const seat of who) for (let k = 0; k < (times ?? 1); k++) {
          const hand = h.cardsIn(seat, 'hand');
          if (!hand.length) break;
          const a = hand.length === 1 ? hand : h.ask({ kind: 'choose_objects', seat, among: hand, min: 1, max: 1, text: `${seatName(h, seat)}: manifest a card from your hand${(times ?? 1) > 1 ? ` (${k + 1} of ${times})` : ''} (it enters face down as a 2/2 creature)`, ask: askKey((times ?? 1) > 1 ? 'manifestHandOf' : 'manifestHand', (times ?? 1) > 1 ? { k: k + 1, of: times ?? 1 } : undefined) });
          if (a === undefined) { h.manual('manifest a card from your hand: put it onto the battlefield face down'); break; }
          const pick = (a as string[]).find((x) => hand.includes(x)) ?? hand[0];
          h.out.tableEvents.push({ type: 'move', seat, iids: [pick], to: 'battlefield', faceDown: true });
          h.out.overlayEvents.push({ type: 'cast_info', iid: pick, info: { faceDown: 'manifest' } });
          h.moved[pick] = 'battlefield';
          h.keywordEvent(seat, 'manifest', pick);
        }
        return;
      }
      for (const seat of who) for (let k = 0; k < times; k++) manifest(h, seat, name === 'manifest dread');
      return;
    }

    // 701.49: move to the next room (the player picks the path); not in a dungeon, enter one.
    // "Venture into Undercity" (the initiative) can only enter Undercity; plain venturing can't.
    case 'venture': {
      if (!who) return h.manual('venture into the dungeon (who?)');
      for (const seat of who) for (let k = 0; k < times; k++) venture(h, seat, e.param === 'Undercity');
      return;
    }

    // 704.5t: the last room's ability has resolved; the dungeon is completed and leaves the game.
    case 'complete_dungeon': {
      const p = h.table.players[h.me];
      if (p.dungeon && isLastRoom(p.dungeon.name, p.dungeon.room)) {
        h.out.tableEvents.push({ type: 'dungeon_completed', seat: h.me });
        h.keywordEvent(h.me, 'complete_dungeon');
      }
      return;
    }

    // 701.66a: target land you control becomes a 0/0 land creature with haste in addition to its other
    // types; put N +1/+1 counters on it; when it dies or is put into exile, return it to the battlefield
    // tapped under your control.
    case 'earthbend': {
      const lands = h.objects(e.what ?? EARTHBEND_TARGET, i);
      if (lands === null) return h.manual(`earthbend ${times}: choose a land you control`);
      for (const land of lands) {
        if (h.zoneNow(land) !== 'battlefield') continue;
        h.out.overlayEvents.push({ type: 'effect', effect: { kind: 'becomes', iid: land, until: 'permanent', by: h.me, turn: h.table.turn, source: h.item.source.iid, addTypes: ['land', 'creature'], power: 0, toughness: 0, keywords: ['haste'] } });
        if (times > 0) h.out.tableEvents.push({ type: 'counter', seat: h.me, iid: land, kind: '+1/+1', delta: times });
        h.out.overlayEvents.push({ type: 'delayed_add', delayed: {
          id: `${h.item.id}:earthbend:${land}:${h.out.overlayEvents.length}`, controller: h.me, source: land, sourceName: nameOf(h, land),
          event: { on: 'leaves', what: { quantifier: 'this' }, to: ['graveyard', 'exile'] },
          effects: [{ kind: 'move', what: { quantifier: 'that' }, to: 'battlefield', tapped: true, underControlOf: 'you' }],
          objects: [land], turn: h.table.turn, ...(h.table.step ? { step: h.table.step } : {}),
        } });
        h.keywordEvent(h.me, 'earthbend', land);
      }
      return;
    }

    // 701.68a: put N -1/-1 counters on a creature you control (your choice; no creature, no blight).
    case 'blight': {
      if (!who) return h.manual(`blight ${times} (who?)`);
      for (const seat of who) {
        const mine = h.table.players.flatMap((p) => p.zones.battlefield).filter((iid) => h.zoneNow(iid) === 'battlefield' && h.table.cards[iid].controller === seat && h.fits(iid, { quantifier: 'a', types: ['creature'] }, seat));
        if (!mine.length) continue;
        let pick = mine[0];
        if (mine.length > 1) {
          const a = h.ask({ kind: 'choose_objects', seat, among: mine, min: 1, max: 1, text: `${seatName(h, seat)}: blight ${times} — put ${times} -1/-1 counter${times === 1 ? '' : 's'} on a creature you control`, ask: askKey('blight', { n: times }) });
          if (a === undefined) { h.manual(`${seatName(h, seat)} blights ${times}: -1/-1 counters on a creature they control`); continue; }
          pick = (a as string[]).find((x) => mine.includes(x)) ?? mine[0];
        } else h.tellForced(seat, mine);
        if (times > 0) h.out.tableEvents.push({ type: 'counter', seat, iid: pick, kind: '-1/-1', delta: times });
        h.keywordEvent(seat, 'blight', pick);
      }
      return;
    }

    // 701.57a: exile from the top until a nonland card with mana value N or less; you may cast it without
    // paying its mana cost; if you don't, it goes to your hand; the rest on the bottom in a random order.
    case 'discover': {
      const lib = h.library[h.me] ?? [];
      let k = 0;
      let hit: string | null = null;
      for (; k < lib.length; k++) {
        if (isLandCard(h, lib[k])) continue;
        const v = objInfo(h.table, lib[k])?.manaValue;
        if (v === undefined) return h.manual(`discover ${times} (a card's mana value is unknown)`);
        if (v <= times) { hit = lib[k]; k++; break; }
      }
      const exiled = lib.slice(0, k);
      h.library[h.me] = lib.slice(k);
      h.keywordEvent(h.me, 'discover');
      if (!exiled.length) return;
      h.out.tableEvents.push({ type: 'reveal', seat: h.me, iids: exiled });
      h.moveEach(exiled, 'exile');
      const no = hit ? h.ctx.cantCast?.(h.me, hit) : null;
      if (hit && no) { h.say(`Discover: ${nameOf(h, hit)} can't be cast (${no}): it goes to its owner's hand`); h.moveEach([hit], 'hand'); }
      else if (hit) {
        // The cards exiled on the way: everybody saw them before this is answered (701.57a), as with cascade.
        const others = exiled.filter((x) => x !== hit).map((x) => nameOf(h, x)).join(', ');
        const a = h.ask({ kind: 'choose_objects', seat: h.me, among: [hit], min: 0, max: 1, none: 'Put it into your hand',
          text: `${seatName(h, h.me)}: discover ${times} exiled ${others ? `${others}, then ` : ''}${nameOf(h, hit)}: cast ${nameOf(h, hit)} without paying its mana cost? (Otherwise it goes to your hand.)`, ask: askKey(others ? 'discoverThen' : 'discover', { x: times, card: nameOf(h, hit), others }) });
        if (a === undefined) return h.manual(`discover ${times}: cast ${nameOf(h, hit)} without paying its mana cost, or put it into your hand; the other exiled cards go to the bottom in a random order`);
        if ((a as string[]).includes(hit)) (h.out.casts ??= []).push({ seat: h.me, iid: hit, info: { free: true, from: 'exile' }, otherwise: 'hand', mvMax: times });
        else h.moveEach([hit], 'hand');
      }
      const rest = exiled.filter((x) => x !== hit);
      if (rest.length) (h.out.bottomRandom ??= []).push({ seat: h.me, iids: rest });
      return;
    }

    // 701.70a: draw a card, then discard a card; if it was a nonland card, create a 1/1 white Human Soldier.
    case 'recruit': {
      if (!who) return h.manual('recruit (who?)');
      for (const seat of who) {
        for (let k = 0; k < times; k++) {
          const drawn = h.library[seat].slice(0, 1);
          h.out.tableEvents.push({ type: 'draw', seat, count: 1 });
          for (const x of drawn) h.moved[x] = 'hand';
          h.library[seat] = h.library[seat].slice(1);
          const hand = h.cardsIn(seat, 'hand');
          if (!hand.length) continue;
          let gone = hand[0];
          if (hand.length > 1) {
            const a = h.ask({ kind: 'choose_objects', seat, among: hand, min: 1, max: 1, text: `${seatName(h, seat)}: recruit — discard a card (a nonland card makes a 1/1 Human Soldier)`, ask: askKey('recruit') });
            if (a === undefined) { h.manual(`${seatName(h, seat)} recruits: discard a card; if it's a nonland card, create a 1/1 white Human Soldier`); continue; }
            gone = (a as string[]).find((x) => hand.includes(x)) ?? hand[0];
          }
          h.moveEach([gone], 'graveyard');
          if (!isLandCard(h, gone)) h.mintTokens(seat, customTokenDef({ name: 'Human Soldier', power: '1', toughness: '1', colors: ['W'], typeLine: 'Token Creature — Human Soldier' }), 1);
          h.keywordEvent(seat, 'recruit');
        }
      }
      return;
    }

    // 701.39a: put N +1/+1 counters on the creature you control with the least toughness (your choice among ties).
    case 'bolster': {
      if (!who) return h.manual(`bolster ${times} (who?)`);
      for (const seat of who) {
        const mine = h.table.players.flatMap((p) => p.zones.battlefield).filter((iid) => h.zoneNow(iid) === 'battlefield' && h.table.cards[iid].controller === seat && h.fits(iid, { quantifier: 'a', types: ['creature'] }, seat));
        if (!mine.length) continue;
        const tough = (iid: string) => h.ctx.charsOf?.(iid)?.toughness ?? 0;
        const least = Math.min(...mine.map(tough));
        const lowest = mine.filter((x) => tough(x) === least);
        let pick = lowest[0];
        if (lowest.length > 1) {
          const a = h.ask({ kind: 'choose_objects', seat, among: lowest, min: 1, max: 1, text: `${seatName(h, seat)}: bolster ${times} — which of your creatures with the least toughness?`, ask: askKey('bolster', { x: times }) });
          if (a === undefined) { h.manual(`bolster ${times}: counters on your creature with the least toughness`); continue; }
          pick = (a as string[]).find((x) => lowest.includes(x)) ?? lowest[0];
        }
        h.out.tableEvents.push({ type: 'counter', seat, iid: pick, kind: '+1/+1', delta: times });
        h.keywordEvent(seat, 'bolster', pick);
      }
      return;
    }

    // 720.3a: a Case becomes solved; 701.64a: a permanent becomes harnessed. Kept on the permanent until it leaves
    // the battlefield (not copied, 720.3b, 701.64b): what works only then asks for it (702.169, 702.186).
    case 'solve':
    case 'harness': {
      const key = name === 'solve' ? 'solved' : 'harnessed';
      const iids = h.objects(e.what ?? self, i);
      if (iids === null) return h.manual(`${name} (which permanent)`);
      for (const iid of iids) {
        if (h.zoneNow(iid) !== 'battlefield' || h.table.cards[iid].chosen?.[key]) continue;
        h.out.tableEvents.push({ type: 'choose', seat: h.me, iid, key, value: '1' });
        h.say(`${nameOf(h, iid)} is ${key}`);
        h.keywordEvent(h.me, name, iid);
      }
      return;
    }

    // 701.54: the emblem first (once a game), then a creature you control is chosen as your Ring-bearer. It has tempted
    // you even if you control no creature (701.54d).
    case RING_ACTION: {
      if (!who) return h.manual('the Ring tempts a player (who?)');
      for (const seat of who) for (let k = 0; k < times; k++) {
        if (!ringOf(h.table, seat) && !h.out.overlayEvents.some((ev) => ev.type === 'ring_tempted' && ev.seat === seat)) h.out.tableEvents.push({ type: 'token_create', seat, def: ringEmblem(), count: 1, emblem: true });
        h.out.overlayEvents.push({ type: 'ring_tempted', seat });
        // 608.2c: the creatures there now, one this same spell or ability just made or returned included.
        const now = h.out.tableEvents.length ? h.ctx.boardSoFar?.(h.out.tableEvents, h.out.overlayEvents) : undefined;
        const board = now?.table ?? h.table;
        const mine = board.players.flatMap((p) => p.zones.battlefield).filter((iid) => (now ? now.charsOf(iid)?.controller === seat && /\bcreature\b/i.test(now.charsOf(iid)!.typeLine) : h.zoneNow(iid) === 'battlefield' && h.table.cards[iid].controller === seat && h.fits(iid, { quantifier: 'a', types: ['creature'] }, seat)));
        let pick: string | undefined = mine[0];
        if (mine.length > 1) {
          const a = h.ask({ kind: 'choose_objects', seat, among: mine, min: 1, max: 1, text: `${seatName(h, seat)}: the Ring tempts you — which creature is your Ring-bearer?`, ask: askKey('ringBearer') });
          if (a === undefined) { h.manual(`${seatName(h, seat)} chooses a creature as their Ring-bearer`); continue; }
          pick = (a as string[]).find((x) => mine.includes(x)) ?? mine[0];
        }
        if (pick) {
          const events = h.out.tableEvents;
          const was = [bearerOf(h.table, seat), ...events.flatMap((ev) => (ev.type === 'choose' && ev.key === 'ringBearer' && ev.value ? [ev.iid] : []))]
            .filter((x): x is string => !!x && x !== pick && h.table.cards[x]?.controller === seat && h.zoneNow(x) === 'battlefield');
          for (const x of new Set(was)) events.push({ type: 'choose', seat, iid: x, key: 'ringBearer', value: null });
          events.push({ type: 'choose', seat, iid: pick, key: 'ringBearer', value: 'yes' });
          h.say(`${board.cards[pick] ? publicName(board, pick) : nameOf(h, pick)} is ${seatName(h, seat)}'s Ring-bearer`);
        } else h.say(`the Ring tempts ${seatName(h, seat)}, who controls no creature`);
        h.keywordEvent(seat, RING_ACTION, pick);
      }
      return;
    }

    // 701.60: the creature becomes suspected (menace and "can't block") until it leaves or is told otherwise.
    case 'suspect': {
      const iids = h.objects(e.what ?? self, i);
      if (iids === null) return h.manual('suspect (choose which creature)');
      for (const iid of iids) {
        if (h.zoneNow(iid) !== 'battlefield' || h.table.cards[iid].chosen?.suspected) continue; // 701.60d
        h.out.tableEvents.push({ type: 'choose', seat: h.me, iid, key: 'suspected', value: 'yes' });
        h.keywordEvent(h.me, 'suspect', iid);
      }
      return;
    }

    // 701.43a: exert — it won't untap during its controller's next untap step (noted on the permanent,
    // with the turn, for "if it hasn't been exerted this turn").
    case 'exert': {
      const iids = h.objects(e.what ?? self, i);
      if (iids === null) return h.manual('exert (choose which permanent)');
      for (const iid of iids) {
        if (h.zoneNow(iid) !== 'battlefield') continue;
        h.out.tableEvents.push({ type: 'choose', seat: h.me, iid, key: 'exerted', value: String(h.table.turn) }, { type: 'choose', seat: h.me, iid, key: 'exertedBy', value: String(h.me) });
        h.keywordEvent(h.me, 'exert', iid);
      }
      return;
    }
    // 702.170c-d: "it becomes plotted": a card in exile its owner may cast without paying its mana cost, in their own
    // main phase with an empty stack, on a later turn (the engine checks all three as it is cast).
    case 'plot': {
      // ("Exile target spell. It becomes plotted": the card this resolution just exiled.)
      const exiled = (xs: string[]) => xs.filter((x) => h.zoneNow(x) === 'exile' && !h.table.cards[x]?.isToken);
      const said = exiled((e.what ? h.objects(e.what, i) : null) ?? []);
      const iids = said.length ? said : exiled(Object.keys(h.moved));
      if (!iids.length) return h.manual(`plot${e.rule ? ` (${e.rule})` : ''} — do it by hand`);
      for (const x of iids) {
        h.out.overlayEvents.push({ type: 'may_play', grant: { iids: [x], seat: h.table.cards[x].owner, mode: 'cast', until: 'rest_of_game', by: h.me, turn: h.table.turn, free: true, plotted: true, zone: 'exile' } });
        h.manual(`${nameOf(h, x)} is plotted: its owner (${h.table.players[h.table.cards[x].owner]?.name}) may cast it from exile without paying its mana cost, in their own main phase with an empty stack, on a later turn — the engine checks that as it is cast (702.170d)`);
      }
      return;
    }
    // 702.189b: a firebending ability resolved: its controller firebended (the mana was added just before).
    case 'firebend': h.keywordEvent(h.me, 'firebend'); return;
    // 702.171a: saddle — the Mount becomes saddled until end of turn (noted with the turn it holds for).
    case 'saddle': {
      const iids = h.objects(e.what ?? self, i);
      if (iids === null) return h.manual('saddle (which Mount)');
      for (const iid of iids) {
        if (h.zoneNow(iid) !== 'battlefield') continue;
        h.out.tableEvents.push({ type: 'choose', seat: h.me, iid, key: 'saddled', value: String(h.table.turn) });
        h.keywordEvent(h.me, 'saddle', iid);
      }
      return;
    }
    // "It's no longer suspected" (701.60c: it loses menace and "can't block" with the designation).
    case 'unsuspect': {
      const iids = h.objects(e.what ?? self, i);
      if (iids === null) return h.manual('it is no longer suspected (choose which creature)');
      for (const iid of iids) if (h.table.cards[iid]?.chosen?.suspected) h.out.tableEvents.push({ type: 'choose', seat: h.me, iid, key: 'suspected', value: null });
      return;
    }

    // 701.65a: exile them; for as long as each stays exiled, its owner may cast it for {2} rather than its mana cost.
    case 'airbend': {
      const stackTargets = (h.legal[`t${i}`] ?? []).filter((t) => 'stackId' in t);
      const iids = (h.objects(e.what ?? self, i) ?? []).filter((x) => h.zoneNow(x) === 'battlefield');
      // A spell: it leaves the stack for exile (not countered); its card gets the same permission. A copy just ceases to exist.
      const spells: string[] = [];
      for (const t of stackTargets) {
        const it = 'stackId' in t ? h.ctx.stackItems?.find((x) => x.id === t.stackId) : undefined;
        if (!it) continue;
        h.out.stackEvents.push({ type: 'counter', id: it.id, by: h.me, exiled: true });
        const card = it.kind === 'spell' && !it.copy ? it.source.iid : null;
        if (card && h.table.cards[card] && h.zoneNow(card) !== 'battlefield') { h.out.tableEvents.push({ type: 'move', seat: h.table.cards[card].owner, iids: [card], to: 'exile', resolved: true }); h.moved[card] = 'exile'; spells.push(card); }
      }
      if (!iids.length && !spells.length) { if (!stackTargets.length && h.objects(e.what ?? self, i) === null) h.manual('airbend (choose what)'); return; }
      const cards = [...iids.filter((x) => !h.table.cards[x].isToken), ...spells];
      h.moveEach(iids, 'exile');
      for (const x of cards) h.out.overlayEvents.push({ type: 'may_play', grant: { iids: [x], seat: h.table.cards[x].owner, mode: 'cast', until: 'rest_of_game', by: h.me, turn: h.table.turn, cost: '{2}', zone: 'exile' } });
      h.keywordEvent(h.me, 'airbend');
      return;
    }

    default:
      // Keyword abilities' own resolutions (myriad, champion, cumulative upkeep…): rules/engine/keywordAbilities.ts.
      if (keywordAbilityAction(e, i, h)) return;
      return h.manual(`${e.name}${e.param ? ` ${e.param}` : ''}${e.amount !== undefined && times !== 1 ? ` ${times}` : ''}${e.rule ? ` (${e.rule})` : ''} — do it by hand`);
  }
}

function proliferate(h: KeywordHelpers) {
  const kinds = (iid: string): string[] => {
    const all = new Set<string>(Object.keys(h.table.cards[iid].counters));
    for (const ev of h.out.tableEvents) if (ev.type === 'counter' && ev.iid === iid) all.add(ev.kind);
    return [...all].filter((k) => h.countersNow(iid, k) > 0);
  };
  const permanents = h.table.players.flatMap((p) => p.zones.battlefield).filter((iid) => h.zoneNow(iid) === 'battlefield' && kinds(iid).length);
  // 701.34a: players with counters too: poison, and the kinds the table keeps by name (energy, experience, rad…).
  const playerKinds = (seat: number): string[] => {
    const p = h.table.players[seat];
    const now = (kind: string) => (kind === 'poison' ? p.poison : p.counters?.[kind] ?? 0)
      + h.out.tableEvents.reduce((k, ev) => k + (ev.seat === seat && ((kind === 'poison' && ev.type === 'poison') || (ev.type === 'player_counter' && ev.kind === kind)) ? (ev as { delta: number }).delta : 0), 0);
    const all = new Set<string>(['poison', ...Object.keys(p.counters ?? {})]);
    for (const ev of h.out.tableEvents) if (ev.type === 'player_counter' && ev.seat === seat) all.add(ev.kind);
    return [...all].filter((k) => now(k) > 0);
  };
  const poisoned = h.table.players.filter((p) => !p.lost && playerKinds(p.seat).length).map((p) => `p${p.seat}`);
  const among = [...permanents, ...poisoned];
  h.keywordEvent(h.me, 'proliferate');
  if (!among.length) return;
  const a = h.ask({ kind: 'choose_objects', seat: h.me, among, min: 0, max: among.length, text: `${seatName(h, h.me)}: proliferate — choose any number of permanents and players with counters`, ask: askKey('proliferate') });
  if (a === undefined) return h.manual('proliferate: choose permanents and players with counters; each gets one more of each kind');
  for (const x of a as string[]) {
    if (!among.includes(x)) continue;
    if (/^p\d+$/.test(x)) {
      const seat = Number(x.slice(1));
      for (const kind of playerKinds(seat)) h.out.tableEvents.push(kind === 'poison' ? { type: 'poison', seat, delta: 1, by: h.me } : { type: 'player_counter', seat, kind, delta: 1, by: h.me });
      continue;
    }
    for (const kind of kinds(x)) h.out.tableEvents.push({ type: 'counter', seat: h.me, iid: x, kind, delta: 1 });
  }
}

function connive(h: KeywordHelpers, iid: string, n: number) {
  const seat = h.table.cards[iid]?.controller ?? h.me;
  const drawn = h.library[seat].slice(0, n);
  h.out.tableEvents.push({ type: 'draw', seat, count: n });
  for (const x of drawn) h.moved[x] = 'hand';
  h.library[seat] = h.library[seat].slice(n);
  const hand = h.cardsIn(seat, 'hand');
  let gone: string[];
  if (hand.length <= n) gone = hand;
  else {
    const a = h.ask({ kind: 'choose_objects', seat, among: hand, min: n, max: n, text: `${seatName(h, seat)}: connive — discard ${n}`, ask: askKey('connive', { n }) });
    if (a === undefined) {
      h.manual(`${seatName(h, seat)} connives: discard ${n}, then put a +1/+1 counter on ${nameOf(h, iid)} for each nonland card discarded`);
      h.keywordEvent(seat, 'connive', iid);
      return;
    }
    gone = (a as string[]).filter((x) => hand.includes(x)).slice(0, n);
  }
  h.moveEach(gone, 'graveyard');
  const nonland = gone.filter((x) => !isLandCard(h, x)).length;
  if (nonland && h.zoneNow(iid) === 'battlefield') h.out.tableEvents.push({ type: 'counter', seat, iid, kind: '+1/+1', delta: nonland });
  h.keywordEvent(seat, 'connive', iid);
}

function explore(h: KeywordHelpers, iid: string) {
  const seat = h.table.cards[iid]?.controller ?? h.me;
  const top = h.library[seat][0];
  const onField = () => h.zoneNow(iid) === 'battlefield';
  if (top) h.out.tableEvents.push({ type: 'reveal', seat, iids: [top] });
  if (top && isLandCard(h, top)) {
    h.moveEach([top], 'hand');
    h.library[seat] = h.library[seat].slice(1);
  } else {
    // Nothing revealed (empty library) counts as "not a land" (701.44a).
    if (onField()) h.out.tableEvents.push({ type: 'counter', seat, iid, kind: '+1/+1', delta: 1 });
    if (top) {
      const a = h.ask({ kind: 'may', seat, text: `${seatName(h, seat)}: explore — put ${nameOf(h, top)} into your graveyard? If you don't, it stays on top of your library.`, ask: askKey('exploreStay', { card: nameOf(h, top) }) });
      if (a === undefined) h.manual(`explore: you may put ${nameOf(h, top)} into your graveyard`);
      else if (a) { h.moveEach([top], 'graveyard'); h.library[seat] = h.library[seat].slice(1); }
    }
  }
  h.keywordEvent(seat, 'explore', iid);
}

function venture(h: KeywordHelpers, seat: SeatId, undercity: boolean) {
  // Where the marker is, counting moves this item already made.
  const moves = h.out.tableEvents.filter((ev) => ev.seat === seat && (ev.type === 'venture' || ev.type === 'dungeon_completed'));
  const lastMove = moves[moves.length - 1];
  const at = lastMove ? (lastMove.type === 'venture' ? { name: lastMove.dungeon, room: lastMove.room } : undefined) : h.table.players[seat].dungeon;
  const enter = (name: string, room: string) => {
    h.out.tableEvents.push({ type: 'venture', seat, dungeon: name, room });
    (h.out.gameEvents ??= []).push({ kind: 'room', seat, dungeon: name, room });
    h.keywordEvent(seat, 'venture');
  };
  if (at && !isLastRoom(at.name, at.room)) {
    const room = dungeonNamed(at.name)?.rooms.find((r) => r.name === at.room);
    if (!room) return h.manual(`venture: move on in ${at.name} by hand`);
    let next = room.leadsTo[0];
    if (room.leadsTo.length > 1) {
      const a = h.ask({ kind: 'choose_option', seat, options: room.leadsTo, text: `${seatName(h, seat)}: venture — which room next in ${at.name}?`, ask: askKey('ventureRoom', { dungeon: at.name }) });
      if (a === undefined) return h.manual(`venture: choose the next room of ${at.name} (${room.leadsTo.join(' or ')})`);
      next = room.leadsTo[a as number] ?? next;
    }
    return enter(at.name, next);
  }
  // On the last room (its ability still on the stack): that dungeon is done; start a new one (701.49c).
  if (at) h.out.tableEvents.push({ type: 'dungeon_completed', seat });
  const choices = dungeons.filter((d) => (undercity ? d.undercityOnly : !d.undercityOnly));
  let pick = choices[0];
  if (choices.length > 1) {
    const a = h.ask({ kind: 'choose_option', seat, options: choices.map((d) => d.name), text: `${seatName(h, seat)}: venture — choose a dungeon`, ask: askKey('ventureDungeon') });
    if (a === undefined) return h.manual(`venture: choose a dungeon (${choices.map((d) => d.name).join(', ')}) and enter its first room`);
    pick = choices[a as number] ?? pick;
  }
  enter(pick.name, pick.rooms[0].name);
}

function manifest(h: KeywordHelpers, seat: SeatId, dread: boolean, as: 'manifest' | 'cloak' = 'manifest') {
  const top = h.library[seat].slice(0, dread ? 2 : 1);
  if (!top.length) { if (dread) h.keywordEvent(seat, 'manifest dread'); return; } // 701.62b: done, even with nothing to do
  let pick = top[0];
  if (dread && top.length > 1) {
    const a = h.ask({ kind: 'choose_objects', seat, among: top, min: 1, max: 1, text: `${seatName(h, seat)}: manifest dread — choose the card to manifest (the other goes to your graveyard)`, ask: askKey('manifestDread') });
    if (a === undefined) return h.manual('manifest dread: look at the top two cards, put one onto the battlefield face down as a 2/2 creature and the other into your graveyard');
    pick = (a as string[]).find((x) => top.includes(x)) ?? top[0];
  }
  h.out.tableEvents.push({ type: 'move', seat, iids: [pick], to: 'battlefield', faceDown: true });
  // How it went face down: turning it up (701.40b: a creature card for its mana cost) and cloak's ward {2}.
  h.out.overlayEvents.push({ type: 'cast_info', iid: pick, info: { faceDown: as } });
  h.moved[pick] = 'battlefield';
  const rest = top.filter((x) => x !== pick);
  if (rest.length) h.moveEach(rest, 'graveyard');
  h.library[seat] = h.library[seat].slice(top.length);
  h.keywordEvent(seat, as === 'cloak' ? 'cloak' : dread ? 'manifest dread' : 'manifest', pick);
  // Turning it face up (701.40b: a creature card for its mana cost) is the player's action.
}
