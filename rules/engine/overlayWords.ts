/**
 * What an effect leaves behind that the table log can't show (the engine's overlay): said in words, for everyone.
 *
 * One line for every lasting change (611.2): the switches below have a case for every kind there is and don't compile
 * when a new one has none, so a change that nobody is told about can only be a choice written down here (`null`, with why).
 */
import type { Effect, ObjectSpec, StaticEffect } from '../behaviour/types';
import type { Continuous, Delayed, OverlayEvent, PlayerEffect } from '../state/overlay';
import { lastsNamed } from '../stack/durations';
import { effectsWords, effectWords, exceptionWords, grantAbout, ruleAbout, specWords, third } from '../stack/words';

export interface SaidWith {
  /** A permanent by its public name (708.5), one that is gone as it was. */
  name: (iid: string) => string;
  player: (seat: number) => string;
  /** The card whose effect it is, and who controls it. */
  source: string;
  controller: number;
  /** A delayed trigger as it is kept now: its tokens are known only once they were made. */
  delayed?: (id: string) => Delayed | undefined;
}

const never = (x: never): null => { void x; return null; };
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] ?? '');
/** "A, B and Egg ×2". */
const counted = (xs: string[]) => list([...new Set(xs)].map((x) => { const n = xs.filter((y) => y === x).length; return n > 1 ? `${x} ×${n}` : x; }));
const signed = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);

/** Words written for the effect's own player, told to the whole table: "creatures you control" → "creatures Ana controls". (What a card quotes stays as printed.) */
export function toldToAll(words: string, who: string): string {
  return words.split(/(“[^”]*”|"[^"]*")/).map((part, k) => (k % 2 ? part : part
    .replace(/\byour opponents\b/g, `${who}'s opponents`)
    .replace(/\ban opponent controls\b/g, `${who}'s opponents control`)
    .replace(/\byour\b/g, `${who}'s`)
    .replace(/\byou don't\b/g, `${who} doesn't`)
    .replace(/\byou have\b/g, `${who} has`)
    .replace(/\byou (may|can't|can)\b/g, `${who} $1`)
    .replace(/\byou (\w+)/g, (_, v: string) => `${who} ${third(v)}`)
    .replace(/\byou\b/g, who))).join('');
}

/** "Casts" → "cast": the verb as it goes with "you". */
const second = (v: string) => ({ has: 'have', is: 'are', was: 'were', does: 'do', "doesn't": "don't", "isn't": "aren't", "hasn't": "haven't" }[v] ?? (/[^s]s$/.test(v) && !/^(?:this|as|unless|always)$/.test(v) ? v.replace(/ies$/, 'y').replace(/(ss|sh|ch|x|o)es$/, '$1').replace(/([^s])s$/, '$1') : v));
/**
 * At the table alone the player's name is "You" ("Tú" in Spanish), and a line that names them is English about you: "the next time you cast",
 * "until your next turn", not "You casts", "You's". A card whose name begins with the word, and what a card quotes, stay as they are.
 */
export function toYou(line: string): string {
  if (!/You|Tú/.test(line)) return line;
  const you = (before: string, w: string) => (/(^|[:;] )$/.test(before) ? w[0].toUpperCase() + w.slice(1) : w);
  return line.split(/(“[^”]*”|"[^"]*")/).map((part, k, all) => (k % 2 ? part : part
    .replace(/(?<![\p{L}])(?:You|Tú) skips their\b/gu, (_, at: number) => `${you(all.slice(0, k).join('') + part.slice(0, at), 'you')} skip your`)
    .replace(/(?<![\p{L}])(?:You|Tú)(?:('s)|(?![\p{L}'])(?! \p{Lu}))( and permanents they control\b| [\p{L}']+)?/gu, (_, s: string | undefined, next: string | undefined, at: number, whole: string) => {
      const w = you(all.slice(0, k).join('') + whole.slice(0, at), s ? 'your' : 'you');
      return `${w}${!next ? '' : / they control$/.test(next) ? ' and permanents you control' : s || /\b(?:to|by|of|from|than|for|with|and) $/.test(whole.slice(0, at)) ? next /* you aren't who does it */ : ` ${second(next.slice(1))}`}`;
    }))).join('');
}

/** Everything these events changed for a while, a line each. Pumps of one size are one line, with all their creatures. */
export function overlayLines(events: readonly OverlayEvent[], w: SaidWith): string[] {
  const pumps = new Map<string, string[]>();
  for (const ev of events) if (ev.type === 'pump') { const k = `${signed(ev.power)}/${signed(ev.toughness)}${lasts(ev, w)}`; pumps.set(k, [...(pumps.get(k) ?? []), w.name(ev.iid)]); }
  const out = [...pumps].map(([k, on]) => `${counted(on)} ${on.length > 1 ? 'get' : 'gets'} ${k}`);
  // (An effect repeated says how many there are: "play X additional lands", "two additional combat phases", 500.7, 500.8.)
  const lands = new Map<string, number>(), times = new Map<string, number>();
  const landKey = (e: PlayerEffect) => `${e.seat}|${e.until}|${e.by}`;
  for (const ev of events) if (ev.type === 'player_effect' && ev.effect.extraLands) lands.set(landKey(ev.effect as PlayerEffect), (lands.get(landKey(ev.effect as PlayerEffect)) ?? 0) + ev.effect.extraLands);
  for (const ev of events) {
    const line = overlayWords(ev.type === 'player_effect' && ev.effect.extraLands ? { ...ev, effect: { ...ev.effect, extraLands: lands.get(landKey(ev.effect as PlayerEffect))! } } : ev, w);
    if (!line) continue;
    if (ev.type === 'extra_combat' || ev.type === 'extra_turn' || ev.type === 'skip') times.set(line, (times.get(line) ?? 0) + 1);
    if (!out.includes(line)) out.push(line);
  }
  return out.map((l) => toYou((times.get(l) ?? 1) > 1 ? severalOf(l, times.get(l)!) : l));
}

const lasts = (e: { until: string; by?: number }, w: SaidWith) => lastsNamed(e.until, w.player(e.by ?? w.controller), w.source);

/** "There is an additional combat phase", "Ana takes an extra turn after this one", "Ana skips their next turn", said once for `n` of them. */
function severalOf(line: string, n: number): string {
  const k = ['', '', 'two', 'three', 'four', 'five'][n] ?? String(n);
  return line.replace(/^there is an additional combat phase( followed by an additional main phase)?/, (_, main?: string) => `there are ${k} additional combat phases${main ? ', each followed by an additional main phase' : ''}`)
    .replace(/ takes an extra turn after this one/, ` takes ${k} extra turns after this one`)
    .replace(/ skips their next (.+)$/, (_, what: string) => ` skips their next ${k} ${what}s`);
}

/** One of them in words; null when it is said elsewhere or is only what the engine remembers. */
export function overlayWords(ev: OverlayEvent, w: SaidWith): string | null {
  switch (ev.type) {
    case 'effect': return effectLine(ev.effect as Continuous, w);
    case 'player_effect': return playerLine(ev.effect as PlayerEffect, w);
    case 'delayed_add': return delayedLine(w.delayed?.(ev.delayed.id) ?? ev.delayed, w);
    case 'extra_turn': return ev.used ? null : `${w.player(ev.seat)} takes an extra turn after this one${ev.noPowerUp ? ' (power-up abilities can\'t be activated in it)' : ''}`;
    case 'extra_combat': return ev.used ? null : `there is an additional combat phase${ev.thenMain ? ' followed by an additional main phase' : ''}${ev.only ? ` in which only ${toldToAll(specWords({ ...ev.only.what, quantifier: 'each' }, true), w.player(ev.only.by))} can attack` : ''}`;
    case 'skip': return ev.used ? null : `${w.player(ev.seat)} skips their next ${{ untap: 'untap step', upkeep: 'upkeep step', draw: 'draw step', combat: 'combat phase', main: 'main phase', turn: 'turn' }[ev.what]}`;
    case 'city_blessing': return `${w.player(ev.seat)} has the city's blessing for the rest of the game`;
    case 'copy_exceptions': { const x = exceptionWords(ev.exceptions ?? undefined); return x ? `${w.name(ev.iid)} is that copy, except it ${x}` : null; }
    // (Many creatures get the same: `overlayLines` says them together.)
    case 'pump': return null;
    // Said on their own: who may play what (`mayPlayWords`), damage and life (the log), the Ring (its emblem and its bearer).
    case 'may_play': case 'may_play_more': case 'damage': case 'commander_damage': case 'goldfish': case 'ring_tempted': case 'combat': case 'leave_combat': return null;
    // The turn's own course: each step says itself.
    case 'cleanup': case 'end_combat': case 'turn_started': case 'main_phase': case 'end_step': return null;
    // What the engine remembers, which changes nothing on the table.
    case 'memory': case 'order_choice': case 'entered': case 'hurt': case 'control_changed': case 'delayed_bind': case 'delayed_forget': case 'cast_info': case 'hidden': case 'exiled_with': case 'seen': case 'heal': return null;
    // Something said before is used up or over: the event that used it says so (damage prevented, a spell cast, a permanent regenerated).
    case 'delayed_remove': case 'may_play_used': case 'player_effect_remove': case 'player_effect_used': case 'regen_used': case 'effect_remove': case 'effect_used': case 'prevent_used': case 'then_add': case 'then_done': return null;
    default: return never(ev);
  }
}

function effectLine(e: Continuous, w: SaidWith): string | null {
  const it = e.iid ? w.name(e.iid) : '';
  const time = e.whileCounter ? ` for as long as it has a ${e.whileCounter} counter on it` : lasts(e, w);
  switch (e.kind) {
    // Everything it gains and loses: the quoted abilities too ("gains deathtouch, "whenever …""), and what it lost.
    case 'grant': return e.keywords.length || e.abilities?.length || e.removeAll || e.remove?.length ? `${grantAbout(it, e)}${time}` : null;
    case 'rule':
      // (Every creature type for a while: which ones is what other cards look at.)
      if (e.rule.kind === 'add_types' && e.rule.subtypes === 'every_creature_type') return `${it} has every creature type${time}`;
      // ("Can't be blocked except by creatures with haste": the exception with it, 509.1b.)
      return toldToAll(`${ruleAbout(it, e.rule, e.until === 'this_combat')}${e.rule.kind === 'must' && e.until === 'this_combat' ? '' : time}`, w.player(e.by ?? w.controller));
    case 'becomes': return `${effectWords({ ...e, kind: 'becomes', what: { quantifier: 'that' }, duration: 'permanent', whileCounter: undefined } as unknown as Effect).replace(/^it\b/, () => it)}${time}`;
    // (The change itself is in the log; for how long, when it ends, is said here.)
    case 'control': return time ? `${w.player(e.controller)} controls ${it}${time}` : null;
    case 'copy': return time ? `${it} is a copy${time}` : null;
    case 'regen': return `the next time ${it} would be destroyed this turn, it regenerates instead`;
    case 'exile_instead': case 'exile_if_dies': return `${it} is exiled instead if it would die${time}`;
    case 'exile_if_leaves': return `${it} is exiled if it would leave the battlefield${time}`;
    case 'prevent': return preventLine(e, w, time);
    default: return never(e);
  }
}

function preventLine(e: Extract<Continuous, { kind: 'prevent' }>, w: SaidWith, time: string): string {
  const me = w.player(e.by ?? w.controller);
  const kind = e.combatOnly ? 'combat damage' : e.noncombatOnly ? 'noncombat damage' : 'damage';
  const from = e.fromIid ? w.name(e.fromIid) : e.fromSpec ? toldToAll(specWords(e.fromSpec, true), me) : '';
  const to = e.toIid ? w.name(e.toIid) : e.toSeat !== undefined ? w.player(e.toSeat) : '';
  if (e.once) return `the next time ${from || 'a source'} would deal ${kind}${to ? ` to ${to}` : ''}${time}, that damage is prevented${e.reflect ? `, and ${e.reflect} deals that much damage to that source's controller` : ''}`;
  const then = e.then?.length ? `; for damage prevented this way: ${toldToAll(effectsWords(e.then), me)}` : '';
  return `${typeof e.amount === 'number' ? `the next ${e.amount} ${kind}` : `all ${kind}`}${from ? ` ${from} would deal` : ' that would be dealt'}${to ? ` to ${to}` : ''}${time} is prevented${then}`;
}

function playerLine(e: PlayerEffect, w: SaidWith): string | null {
  const who = w.player(e.seat);
  const time = lasts(e, w);
  const said = [
    e.rule ? playerRule(e, e.rule, who, time) : '',
    e.keywords?.length ? `${who} gains ${e.keywords.join(', ')}${time}` : '',
    e.extraLands ? `${who} may play ${e.extraLands === 1 ? 'an additional land' : `${e.extraLands} additional lands`}${time}` : '',
    e.nextSpell?.length ? `the next spell ${who} casts${time} has ${e.nextSpell.join(', ')}` : '',
    e.damageFactor !== undefined ? `damage dealt to ${who}${e.damagePermanentsToo ? ' and permanents they control' : ''} is multiplied by ${e.damageFactor}${time}` : '',
    e.entersTapped ? `${toldToAll(specWords({ ...e.entersTapped, quantifier: 'each' }, true), who)} enter tapped${time}` : '',
    e.exiledInstead ? `${toldToAll(specWords({ ...e.exiledInstead, owner: undefined, quantifier: 'a' }), who)} that would be put into ${e.exiledInstead.owner === 'you' ? `${who}'s` : e.exiledInstead.owner === 'opponent' ? `one of ${who}'s opponents'` : 'a'} graveyard is exiled instead${time}` : '',
  ].filter(Boolean);
  return said.join('; ') || null;
}

function playerRule(e: PlayerEffect, rule: StaticEffect, who: string, time: string): string {
  const those = (what: ObjectSpec | undefined) => toldToAll(specWords({ ...(what ?? { types: ['creature'] }), quantifier: 'each' } as ObjectSpec, true), who);
  // "The next face-down creature spell you cast this turn costs {3} less": said, so everyone knows it is waiting.
  if (rule.kind === 'cost_change') return `${e.next ? 'the next' : 'each'} ${specWords({ ...rule.what, quantifier: 'a', noun: 'spell', controller: undefined }).replace(/^an? /, '')} ${who} casts costs ${rule.delta.replace(/^[-+]/, '')} ${rule.delta.startsWith('+') ? 'more' : 'less'}${time}`.replace(/ {2,}/g, ' ');
  // (611.2c: a rule about every permanent of a kind, not about that player: whose they are is said, and that it holds for the ones to come.)
  if (rule.kind === 'cant' && rule.what?.quantifier === 'each' && rule.what.noun !== 'spell') return `${those(rule.what)} can't ${String(rule.action).replace(/_/g, ' ')}${time}, those that arrive later too`;
  // 508.1d: "creatures your opponents control attack each combat if able …" (a rule of the game for its duration).
  if (rule.kind === 'must' && rule.action === 'attack' && typeof rule.whom !== 'object') return `${those(rule.what)} attack each combat if able${rule.whom === 'opponent' ? ` and attack a player other than ${who} if able` : ''}${time}, those that arrive later too`;
  return `${toldToAll(effectWords({ kind: 'rule', rule, duration: 'permanent' } as Effect), who)}${time}`;
}

function delayedLine(d: Delayed, w: SaidWith): string | null {
  const who = w.player(d.controller);
  const names = d.objects.map(w.name);
  // "Exile … until this leaves the battlefield" (610.3): the card is said to be away for that long.
  if (d.atOnce) return `${names.length ? list(names) : 'it'} comes back when ${d.source ? w.name(d.source) : d.sourceName} leaves the battlefield`;
  const words = toldToAll(effectWords({ kind: 'delayed', event: d.event, effects: d.effects, ...(d.repeats ? { repeatsUntil: d.until ?? 'end_of_turn' } : d.until ? { expires: d.until } : {}) } as unknown as Effect), who);
  if (names.length === 1 && /\bit\b/.test(words)) return words.replace(/\bit\b/, () => names[0]);
  return `${words}${names.length ? ` (${counted(names)})` : ''}`;
}
