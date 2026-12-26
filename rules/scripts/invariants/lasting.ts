/** What lasts for a while ends when it should, and nothing is kept about a permanent that is gone. */
import type { TableState } from '@/game/types';
import type { RulesOverlay } from '@/rules/state/overlay';
import { STEPS } from '@/game/types';
import { atRest, nameIn, type Check } from './types';

interface Lasting { seq: number; until?: string; by?: number; what: string }
const lasting = (t: TableState, o: RulesOverlay): Lasting[] => [
  ...o.pumps.map((p) => ({ seq: p.seq, until: p.until as string, by: p.by, what: `+${p.power}/+${p.toughness} on ${nameIn(t, p.iid)}` })),
  ...(o.effects ?? []).map((e) => ({ seq: e.seq, until: e.until as string, by: e.by, what: `${e.kind} on ${e.iid ? nameIn(t, e.iid) : 'the table'}` })),
  ...(o.playerEffects ?? []).map((e) => ({ seq: e.seq, until: e.until as string, by: e.by, what: `an effect on ${t.players[e.seat]?.name}` })),
];

export const lastingEnds: Check = {
  name: 'what lasts ends',
  asserts: 'an effect "until end of turn" is gone after the cleanup step of the turn it was made in, "this combat" after combat, "until your next turn" once that turn has begun; damage doesn\'t outlast the turn',
  rules: '514.2, 511.3, 611.2b, 120.6',
  run: (s, say, m) => {
    const o = s.now?.overlay, t = s.after;
    if (!o || !t.step) return;
    const here = new Set<string>();
    for (const x of lasting(t, o)) {
      const k = String(x.seq);
      here.add(k);
      if (!m.since.has(k)) m.since.set(k, m.steps === 0 ? -1 : t.turn);
      const since = m.since.get(k)!;
      if (since < 0) continue;
      if ((x.until === 'end_of_turn' || x.until === 'this_combat') && since < t.turn) say(`"${x.until}" in a later turn`, `${x.what}, made in turn ${since}, now turn ${t.turn}`);
      if (x.until === 'this_combat' && STEPS.indexOf(t.step) > STEPS.indexOf('end_of_combat')) say('"this combat" after combat', x.what);
      if (x.until === 'until_your_next_turn' && since < t.turn && x.by === t.activeSeat) say('"until your next turn" in that turn', `${x.what}, made in turn ${since}, now turn ${t.turn} of the same player`);
      if (x.until === 'until_end_of_your_next_turn' && t.turn > since + t.players.length * 2 + 4) say('"until the end of your next turn" for ever', x.what);
    }
    for (const k of m.since.keys()) if (!here.has(k)) m.since.delete(k);
    const dmg = s.was?.overlay.damage ?? {};
    if (s.after.turn > s.before.turn && s.before.turn > 0) for (const [iid, n] of Object.entries(o.damage)) if (n > 0 && dmg[iid] === n && ['untap', 'upkeep'].includes(t.step)) say('damage from an earlier turn', `${nameIn(t, iid)}: ${n}`);
  },
};

export const nothingDangles: Check = {
  name: 'nothing dangles',
  asserts: 'damage, pumps, effects, combat and links are kept only for objects that are where they are said to be; a token bound to a delayed trigger exists or the trigger forgets it; an attacker or blocker is a creature on the battlefield',
  rules: '400.7, 506.4, 611.2c',
  run: (s, say) => {
    const o = s.now?.overlay, t = s.after;
    if (!o || !atRest(s)) return;
    const field = new Set(t.players.flatMap((p) => [...p.zones.battlefield, ...(p.zones.phased ?? [])]));
    const not = (what: string, ids: string[]) => { const no = ids.filter((x) => !field.has(x)); if (no.length) say(`${what} of something gone`, no.map((x) => nameIn(t, x)).join(', ')); };
    not('damage', Object.keys(o.damage).filter((x) => o.damage[x] > 0));
    not('a pump', o.pumps.map((p) => p.iid));
    not('an effect', (o.effects ?? []).filter((e) => e.iid && !('spell' in e && e.spell) && !['exile_instead', 'exile_if_dies', 'exile_if_leaves'].includes(e.kind)).map((e) => e.iid));
    not('a way of casting', Object.keys(o.castOf ?? {}));
    if (o.combat) {
      not('an attack', o.combat.attackers.map((a) => a.iid));
      not('a block', Object.keys(o.combat.blockers));
      // (506.4: what blocks an attacker that left combat is still a blocking creature; its record keeps the name.)
      for (const [b, at] of Object.entries(o.combat.blockers)) for (const a of at) if (o.combat.attackers.some((x) => x.iid === a && !x.blockedBy.includes(b))) say('a block one side doesn\'t know', `${nameIn(t, b)} blocks ${nameIn(t, a)}`);
      if (!['beginning_of_combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat'].includes(t.step ?? '')) say('a combat outside of combat', `in ${t.step}`);
    }
    for (const [x, src] of Object.entries(o.exiledWith ?? {})) if (!t.players.some((p) => p.zones.exile.includes(x))) say('exiled with something, and not in exile', `${nameIn(t, x)} (${nameIn(t, src)})`);
  },
};
