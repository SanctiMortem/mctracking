/** Conservation: every object is in exactly one zone, where its kind may be, and no card is made or lost. */
import type { TableState } from '@/game/types';
import { nameIn, snap, type Check } from './types';

const PUBLIC_OFF = ['graveyard', 'exile'] as const;
/** Cards each player owns, tokens left out. */
export const owned = (t: TableState): Record<number, number> => {
  const n: Record<number, number> = {};
  for (const c of Object.values(t.cards)) if (!c.isToken) n[c.owner] = (n[c.owner] ?? 0) + 1;
  return n;
};

export const zones: Check = {
  name: 'one zone each',
  asserts: 'each object is in exactly one zone; hands, libraries and graveyards hold only their owner\'s cards; tokens are nowhere but on the battlefield; an instant or sorcery card is never on the battlefield; a permanent lies on the battlefield of whoever controls it; what a permanent had (tapped, counters, attachments, copy, control) is gone once it left',
  rules: '110.2, 400.1, 400.3, 400.7, 111.7, 304.4, 704.5d',
  run: (s, say, m) => {
    const t = s.after, seen = new Map<string, string>();
    const stack = new Set(snap(t)?.overlay.spells ?? []);
    for (const p of t.players) for (const [z, list] of Object.entries(p.zones) as [string, string[]][]) for (const iid of list) {
      const c = t.cards[iid];
      if (!c) { say('an id without a card', `${iid} in ${p.name}'s ${z}`); continue; }
      if (seen.has(iid)) say('in two zones', `${nameIn(t, iid)}: ${seen.get(iid)} and ${p.name}'s ${z}`);
      seen.set(iid, `${p.name}'s ${z}`);
      const off = z !== 'battlefield' && z !== 'phased';
      if (off && c.owner !== p.seat) say(`in another player's ${z}`, `${nameIn(t, iid)}, owned by ${t.players[c.owner]?.name}, in ${p.name}'s ${z}`);
      const d = t.defs[c.copyOf ?? c.defId], emblem = z === 'command' && c.isToken;
      if (!d) say('no definition', nameIn(t, iid));
      // (723.3a: the copy of a prepared creature's spell stays in exile while that creature is prepared.)
      const prepared = z === 'exile' && !!c.chosen?.preparedBy && t.cards[c.chosen.preparedBy]?.chosen?.prepared === '1';
      if (off && c.isToken && !emblem && !prepared) say(`a token in a ${z}`, `${nameIn(t, iid)} (111.7)`);
      if (off && c.tapped) say(`tapped in a ${z}`, nameIn(t, iid));
      if (off && c.attachedTo) say(`attached in a ${z}`, nameIn(t, iid));
      if (off && c.copyOf) say(`a copy in a ${z}`, nameIn(t, iid));
      if (off && c.controller !== c.owner) say(`controlled by another in a ${z}`, nameIn(t, iid));
      if (off && z !== 'exile' && c.faceDown && !stack.has(iid) && !s.now?.pending) say(`face down in a ${z}`, nameIn(t, iid));
      if (off && c.faceIndex && !stack.has(iid)) say(`back face up in a ${z}`, `${nameIn(t, iid)} (712.8a)`);
      // (What the boards, the drag and the counts of each player go by.)
      if (!off && c.controller !== p.seat && s.before.cards[iid]?.controller !== c.controller) say('on another player\'s battlefield', `${nameIn(t, iid)}, controlled by ${t.players[c.controller]?.name}, lies with ${p.name}'s`);
      if (!off && !m.byHand && !c.faceDown && d) {
        const tl = d.faces?.[c.faceIndex ?? 0]?.typeLine ?? d.typeLine ?? '';
        if (/^(\w+ )*(Instant|Sorcery)\b/.test(tl.split(' // ')[0]) && !c.copyOf) say('an instant or sorcery on the battlefield', `${nameIn(t, iid)} (304.4)`);
      }
      if (c.attachedTo && !off) {
        const host = t.cards[c.attachedTo];
        if (!host || t.players.every((q) => !(q.zones[z as 'battlefield'] ?? []).includes(c.attachedTo!))) say('attached to something not there', `${nameIn(t, iid)} on ${nameIn(t, c.attachedTo)}`);
      }
    }
    for (const iid of Object.keys(t.cards)) if (!seen.has(iid)) say('in no zone', nameIn(t, iid));
    const now = owned(t);
    if (!m.owned) m.owned = now;
    else for (const [seat, n] of Object.entries(m.owned)) if ((now[Number(seat)] ?? 0) !== n) { say('cards made or lost', `${t.players[Number(seat)]?.name} owned ${n} cards and now ${now[Number(seat)] ?? 0}`); m.owned = now; }
  },
};

export const commanderHome: Check = {
  name: 'a commander may go home',
  asserts: 'a commander put into a graveyard or exile is there only after its owner was asked about the command zone',
  rules: '903.9a, 704.6d',
  run: (s, say, m) => {
    const q = s.was?.pending ? s.was.private[String(s.was.pending.seat)]?.question : undefined;
    if (m.steps === 0) for (const p of s.before.players) for (const z of PUBLIC_OFF) for (const x of p.zones[z]) m.asked.add(x);
    const text = `${q?.text ?? ''} ${s.was?.pending?.text ?? ''}`;
    // (Asked while it is still where it was, with another question before it goes: remembered until that is done.)
    if (/command zone/i.test(text)) for (const c of Object.values(s.after.cards)) if (c.commander && text.includes(nameIn(s.after, c.iid))) m.asked.add(c.iid);
    for (const p of s.after.players) for (const z of PUBLIC_OFF) for (const x of p.zones[z]) {
      const c = s.after.cards[x];
      if (!c?.commander || p.lost) continue;
      if (/command zone/i.test(text)) m.asked.add(x);
      if (m.asked.has(x)) continue;
      const n = s.now;
      if (!n || n.pending || n.stuck || n.sbaHeld || n.stack.priority === null) continue;
      if (!m.byHand) say(`a commander left in ${z}`, `${nameIn(s.after, x)}: its owner was never asked (903.9a)`);
      m.asked.add(x);
    }
    if (!s.now?.pending) for (const x of [...m.asked]) if (!s.after.players.some((p) => PUBLIC_OFF.some((z) => p.zones[z].includes(x)))) m.asked.delete(x);
  },
};
