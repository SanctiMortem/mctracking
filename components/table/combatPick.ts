/**
 * Attackers and blockers picked on the table itself (Gabo, 2026-12-24): what the engine's question allows, what the
 * player tapped, and the answers to the engine's own follow-up questions ("attack whom?", "blocks which attacker?")
 * worked out from those taps, so they are never asked twice. Pure: the hook is useCombatPick.ts, the bar CombatPickBar.tsx.
 *
 * Nothing here decides the rules. The choices are the engine's (attackChoices, blockChoices), the declaration goes to it
 * as the player made it, and a follow-up question that doesn't fit what was tapped is simply asked, in its sheet.
 */
import { isBattle } from '@/rules/engine/battles';
import type { SeatId, TableState } from '@/game';
import { isLand } from '@/game/layout';
import { groupOf, twinsAmong } from '@/game/tokenGroups';
import { attackChoices, attackWhyNot, blockChoices, mustBlockAttacker } from '@/rules/engine/combat';
import type { RulesSnapshot } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import type { Answer, Question } from '@/rules/stack/resolve';

import { askKind, plainWords } from './askWords';
import { cardName } from './combatMarks';
import { whyWords } from './refusalWords';
import { tw } from './words';

const SEAT: SeatId = 0;
const GOLDFISH = -1;

/** Something to attack: a player (`p1`) or a planeswalker (`p1:iid`). For blocks a target is an attacker's iid. */
export interface PickTarget { key: string; defender: SeatId; planeswalker?: string; /** As the engine words it in its options. */ label: string; name: string; /** What attacking there costs (Propaganda): in words, with the card. */ tax?: string }

export interface CombatAsk {
  kind: 'attack' | 'block';
  /** This very question: a new one starts afresh. */
  key: string;
  among: string[];
  targets: PickTarget[];
  /** What each creature may attack / block. */
  options: Record<string, string[]>;
  /** Picked already, with why (508.1d, 509.1c). */
  forced: Record<string, string>;
  /** The declaration before was refused: why. */
  problem: string | null;
  /** Creatures that can't attack or block at all, each with why. */
  left: Record<string, string>;
  /** Why a creature can't attack one of the targets, by creature and target. */
  barred: Record<string, Record<string, string>>;
}

/** Who attacks or blocks what, in the order tapped. */
export type Pairs = ReadonlyMap<string, string>;

export const questionOf = (snap: RulesSnapshot): Question | undefined => (snap.pending?.seat === SEAT ? (snap.private[String(SEAT)]?.question as Question | undefined) : undefined);

/** The declaration question, when it is about this phone's own creatures; null: not one, or somebody else's creatures (its sheet asks). */
export function readCombat(state: TableState, snap: RulesSnapshot, behaviourOf: BehaviourOf): CombatAsk | null {
  const q = questionOf(snap);
  const p = snap.pending;
  if (!p || p.kind !== 'combat' || q?.kind !== 'choose_objects') return null;
  const kind = askKind(q.text);
  if (kind === 'other' || !q.among.length || !q.among.every((id) => state.cards[id]?.controller === SEAT)) return null;
  const view = { table: state, overlay: snap.overlay };
  const targets: PickTarget[] = [];
  const options: Record<string, string[]> = {};
  const barred: Record<string, Record<string, string>> = {};
  const say = (why: string) => whyWords(plainWords(why));
  try {
    if (kind === 'attack') {
      const seat = (s: SeatId) => (s === GOLDFISH ? 'the goldfish' : state.players[s]?.name ?? `Seat ${s + 1}`);
      const taxed = new Map<string, Map<string, number>>();
      for (const c of attackChoices(view, behaviourOf)) {
        if (!q.among.includes(c.iid)) continue;
        const fine = c.options.filter((o) => !(c.worse ?? []).some((w) => w.defender === o.defender && w.planeswalker === o.planeswalker));
        options[c.iid] = (fine.length ? fine : c.options).map((o) => {
          const key = o.planeswalker ? `p${o.defender}:${o.planeswalker}` : `p${o.defender}`;
          if (!targets.some((t) => t.key === key)) {
            const name = o.planeswalker ? cardName(state, o.planeswalker) : seat(o.defender);
            targets.push({ key, defender: o.defender, ...(o.planeswalker ? { planeswalker: o.planeswalker } : {}), name, label: o.planeswalker ? `${name} (${seat(o.defender)}${isBattle(state.defs[state.cards[o.planeswalker]?.defId ?? '']?.typeLine) ? ' protects it' : "'s planeswalker"})` : name });
          }
          // 508.1h: what it costs to attack there, said before the attack is declared.
          for (const t of o.taxes) {
            const words = JSON.stringify([t.mana ?? tw('sp.aCost'), cardName(state, t.source), t.source]);
            const at = taxed.get(key) ?? new Map<string, number>();
            taxed.set(key, at.set(words, (at.get(words) ?? 0) + 1));
          }
          return key;
        });
      }
      for (const t of targets) {
        const able = q.among.filter((id) => options[id]?.includes(t.key)).length;
        const costs = [...(taxed.get(t.key) ?? [])].map(([w, n]) => { const [cost, source] = JSON.parse(w) as string[]; return tw(n >= able ? 'sp.tax' : 'sp.taxSome', { cost, source }); });
        if (costs.length) t.tax = costs.join(' + ');
        for (const id of q.among) if (options[id] && !options[id].includes(t.key)) {
          const why = attackWhyNot(view, behaviourOf, { iid: id, defender: t.defender, ...(t.planeswalker ? { planeswalker: t.planeswalker } : {}) }) ?? q.forced?.[id];
          if (why) (barred[id] ??= {})[t.key] = say(why);
        }
      }
      targets.sort((a, b) => Number(!!a.planeswalker) - Number(!!b.planeswalker));
    } else {
      for (const [b, legal] of blockChoices(view, behaviourOf, SEAT)) {
        if (!q.among.includes(b)) continue;
        // (A requirement's attacker first, as the engine offers it.)
        const bound = mustBlockAttacker(view, behaviourOf, b);
        options[b] = bound && legal.includes(bound) ? [bound, ...legal.filter((x) => x !== bound)] : legal;
        for (const a of legal) if (!targets.some((t) => t.key === a)) targets.push({ key: a, defender: SEAT, name: cardName(state, a), label: cardName(state, a) });
      }
    }
  } catch { return null; } // the engine's own sheet asks
  if (!targets.length || q.among.some((id) => !options[id]?.length)) return null;
  const refused = /^Not allowed: (.*?)\. [^.]*: (?:attack|block)\b/.exec(q.text);
  return { kind, key: `${state.turn}|${kind}|${p.answers?.length ?? 0}|${q.text}`, among: q.among, targets, options, forced: q.forced ?? {}, problem: refused ? say(refused[1]) : null, left: Object.fromEntries(Object.entries(q.left ?? {}).map(([id, why]) => [id, say(why)])), barred };
}

/** What is picked as the question opens: what a rule requires; after a refusal, what the player had. */
export function openingPairs(ask: CombatAsk, before?: Pairs | null): Pairs {
  const ids = ask.problem && before ? [...before.keys()].filter((id) => ask.among.includes(id)) : [];
  const out = new Map(ids.map((id) => [id, ask.options[id].includes(before!.get(id)!) ? before!.get(id)! : ask.options[id][0]]));
  for (const id of Object.keys(ask.forced)) if (!out.has(id) && ask.options[id]) out.set(id, ask.options[id][0]);
  return out;
}

/** Forests Life and Limb made creatures lie in one pile and differ in nothing: picked together, like tokens. */
function landTwins(state: TableState, among: string[], iid: string): string[] {
  const alike = (x: string) => {
    const c = state.cards[x];
    if (!c || c.isToken || c.faceDown || c.attachedTo || Object.values(c.counters).some(Boolean) || !isLand(state.defs[c.copyOf ?? c.defId], c.faceIndex ?? 0)) return null;
    return [c.defId, c.copyOf ?? '', c.controller, c.faceIndex ?? 0].join('|');
  };
  const k = alike(iid);
  const hosts = k ? new Set(Object.values(state.cards).map((c) => c.attachedTo)) : null;
  return k && !hosts!.has(iid) ? among.filter((x) => alike(x) === k && !hosts!.has(x)) : [];
}

/** The creatures one drawn card stands for (a pile of identical tokens or lands), of those the question offers. */
export const pileAmong = (state: TableState, ask: CombatAsk, iid: string): string[] => {
  const lands = landTwins(state, ask.among, iid);
  return lands.length > 1 ? lands : groupOf(state, iid).filter((x) => ask.among.includes(x));
};

const without = (pairs: Pairs, ids: string[]) => new Map([...pairs].filter(([id]) => !ids.includes(id)));

/** A tap on one of your creatures: it attacks `to`; tapped again it stays home; with another player chosen since, it goes there. */
export function tapAttacker(state: TableState, ask: CombatAsk, pairs: Pairs, iid: string, to: string): Pairs {
  const pile = pileAmong(state, ask, iid);
  const at = pile.map((x) => pairs.get(x)).find(Boolean);
  const want = ask.options[iid].includes(to) ? to : ask.options[iid][0];
  if (at === want) return without(pairs, pile);
  const out = new Map(without(pairs, at ? pile.filter((x) => pairs.has(x)) : pile));
  for (const x of at ? pile.filter((y) => pairs.has(y)) : pile) out.set(x, want);
  return out;
}

/** Only `n` of a pile (its creatures keep what they were sent at). */
export function setPile(state: TableState, ask: CombatAsk, pairs: Pairs, iid: string, n: number, to: string): Pairs {
  const pile = pileAmong(state, ask, iid);
  const at = pile.map((x) => pairs.get(x)).find(Boolean) ?? (ask.options[iid].includes(to) ? to : ask.options[iid][0]);
  const out = new Map(without(pairs, pile));
  for (const x of pile.slice(0, Math.max(0, n))) out.set(x, at);
  return out;
}

/** What was declared, for the engine's follow-ups; `used`: creatures already answered for. */
export interface Plan { kind: 'attack' | 'block'; pairs: Pairs; targets: PickTarget[]; options: Record<string, string[]>; used: Set<string> }

/**
 * The answer to a follow-up of the declaration, and the creatures it settles; null: not one, or it doesn't fit what
 * was tapped (then its sheet asks). The engine goes through the creatures in the order given, twins together
 * (rules/engine/live.ts askAttackers, askBlockers).
 */
export function followUp(state: TableState, plan: Plan, q: Question | undefined): { answer: Answer; uses: string[] } | null {
  if (!q) return null;
  const { pairs } = plan;
  const groups = [...twinsAmong(state, [...pairs.keys()]).values()];
  const target = (iid: string) => plan.targets.find((t) => t.key === pairs.get(iid));
  const next = (words: string) => groups.flat().find((id) => !plan.used.has(id) && plan.options[id]?.length > 1 && q.text.includes(`: ${cardName(state, id)} ${words}`));

  if (q.kind === 'divide' && (plan.kind === 'attack' ? / attack — how many at each\?$/ : /block/).test(q.text)) {
    const g = groups.find((x) => x.length === q.total && !x.some((id) => plan.used.has(id)) && q.text.includes(cardName(state, x[0])));
    if (!g) return null;
    const counts = q.parts.map((part) => g.filter((id) => (plan.kind === 'block' ? pairs.get(id) === part.id : (target(id)?.planeswalker ?? `p${target(id)?.defender}`) === part.id.split('#')[0])).length);
    return counts.reduce((a, b) => a + b, 0) === q.total ? { answer: counts, uses: g } : null;
  }
  if (q.kind !== 'choose_option') return null;
  if (plan.kind === 'attack') {
    if (/: attack whom\?$/.test(q.text)) {
      const keys = [...new Set(pairs.values())];
      const all = keys.length === 1 ? q.options.indexOf(`All attack ${plan.targets.find((t) => t.key === keys[0])?.label}`) : -1;
      const split = q.options.indexOf('Split them up');
      return all >= 0 ? { answer: all, uses: [...pairs.keys()] } : split >= 0 ? { answer: split, uses: [] } : null;
    }
    const id = next('attacks whom?');
    const k = id ? q.options.indexOf(target(id)?.label ?? '') : -1;
    return k >= 0 ? { answer: k, uses: [id!] } : null;
  }
  const id = next('blocks which attacker?');
  if (!id) return null;
  const k = plan.options[id].indexOf(pairs.get(id)!);
  // (The options are the legal attackers in the same order; the name is checked all the same.)
  return k >= 0 && q.options.length === plan.options[id].length && q.options[k].startsWith(cardName(state, pairs.get(id)!)) ? { answer: k, uses: [id] } : null;
}
