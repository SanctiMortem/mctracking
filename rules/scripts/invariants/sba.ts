/** State-based actions: whenever a player has priority, no permanent or player is left that one of them applies to (704.3). */
import { computeChars } from '@/rules/engine/characteristics';
import { levelRules } from './statics';
import { atRest, fieldOf, nameIn, type Check } from './types';

export const sba: Check = {
  name: 'state-based actions done',
  asserts: 'when a player has priority: no creature with toughness 0 or less, or with lethal damage and no indestructible; no planeswalker without loyalty; no two legends of one name with one player; no Aura on nothing, no Equipment on a noncreature; no +1/+1 beside -1/-1 counters; no player at 0 life, with 10 poison or 21 damage of one commander still playing, unless something says they can\'t lose',
  rules: '704.3, 704.5a-q, 704.6c, 702.12b',
  run: (s, say, m) => {
    // (A board set by hand is first looked at when something happens on it.)
    if (!atRest(s) || s.action?.kind === 'start') return;
    const t = s.after, o = s.now!.overlay, all = computeChars({ table: t, overlay: o }, s.behaviourOf), rules = levelRules(t, o, s.behaviourOf);
    const legends = new Map<string, string[]>();
    for (const iid of fieldOf(t)) {
      const c = t.cards[iid], x = all.of(iid);
      if (!x) { say('no characteristics', nameIn(t, iid)); continue; }
      const types = x.typeLine.split(' — ')[0].toLowerCase(), subs = (x.typeLine.split(' — ')[1] ?? '').toLowerCase();
      if (/\bcreature\b/.test(types)) {
        if (typeof x.toughness !== 'number') say('a creature of unknown size', nameIn(t, iid));
        else {
          const dmg = o.damage[iid] ?? 0, safe = x.keywords.includes('indestructible');
          if (x.toughness <= 0) say('toughness 0 or less', `${nameIn(t, iid)} is ${x.power}/${x.toughness} (704.5f)`);
          // (A rule that lethal damage is counted by power, 704.5g: such a board isn't judged.)
          else if (dmg >= x.toughness && !safe && !rules.lethalByPower) say('lethal damage', `${nameIn(t, iid)}: ${dmg} damage, toughness ${x.toughness} (704.5g)`);
        }
        if (o.deathtouch[iid] && !x.keywords.includes('indestructible')) say('dealt deathtouch damage', `${nameIn(t, iid)} (704.5h)`);
      } else if (x.power !== undefined && !x.noPt) say('power of a noncreature', `${nameIn(t, iid)}: ${x.typeLine} has ${x.power}/${x.toughness} (208.3)`);
      if (/\bplaneswalker\b/.test(types) && !(c.counters.loyalty > 0) && !m.byHand) say('a planeswalker without loyalty', `${nameIn(t, iid)} (704.5i)`);
      const n = Math.min(c.counters['+1/+1'] ?? 0, c.counters['-1/-1'] ?? 0);
      if (n > 0) say('+1/+1 beside -1/-1 counters', `${nameIn(t, iid)}: ${n} of each (704.5q)`);
      if (/\baura\b/.test(subs) && !c.attachedTo && !c.chosen?.player && !/\bcreature\b/.test(types)) say('an Aura on nothing', `${nameIn(t, iid)} (704.5m)`);
      // 704.5p: what is neither of the three is attached to nothing.
      if (c.attachedTo && !/\b(aura|equipment|fortification)\b/.test(subs) && !c.faceDown) say('attached without being an attachment', `${nameIn(t, iid)} on ${nameIn(t, c.attachedTo)}: ${x.typeLine} (704.5p)`);
      if (c.attachedTo && /\bequipment\b/.test(subs)) { const h = all.of(c.attachedTo); if (h && !/\bcreature\b/i.test(h.typeLine.split(' — ')[0])) say('Equipment on a noncreature', `${nameIn(t, iid)} on ${nameIn(t, c.attachedTo)}: ${h.typeLine} (704.5n)`); }
      if (/\blegendary\b/.test(types) && x.name && !rules.legendOff(iid)) { const k = `${x.controller}|${x.name}`; legends.set(k, [...(legends.get(k) ?? []), iid]); }
      if (x.controller !== c.controller) say('controlled by one, shown as another\'s', `${nameIn(t, iid)}: seat ${x.controller} by the layers, seat ${c.controller} on the table (613.1b)`);
    }
    for (const [k, l] of legends) if (l.length > 1 && !m.byHand) say('two of one legend', `${k.split('|')[1]} ×${l.length} (704.5j)`);
    for (const p of t.players) {
      if (p.lost || rules.cantLose.has(p.seat)) continue;
      if (p.life <= 0) say('0 or less life', `${p.name} at ${p.life} (704.5a)`);
      if (p.poison >= 10) say('ten poison', `${p.name} (704.5c)`);
      for (const [k, n] of Object.entries(p.commanderDamage ?? {})) if (n >= 21) say('21 commander damage', `${p.name}: ${n} from ${k} (704.6c)`);
    }
  },
};
