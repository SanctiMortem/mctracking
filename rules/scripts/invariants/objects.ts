/** What an object is: its subtypes go with its card types, and one that left and came back is another one. */
import { computeChars, typesOfSubtype } from '@/rules/engine/characteristics';
import { byHand, fieldOf, nameIn, type Check } from './types';

export const typesTogether: Check = {
  name: 'subtypes go with their type',
  asserts: 'a permanent has no land, artifact, enchantment, creature or planeswalker type without the card type it belongs to',
  rules: '205.1a, 205.3b, 205.3d',
  run: (s, say) => {
    if (!s.now) return;
    const chars = computeChars({ table: s.after, overlay: s.now.overlay }, s.behaviourOf);
    for (const iid of fieldOf(s.after)) {
      const line = (chars.of(iid)?.typeLine ?? '').split(' // ')[0], [types, subs] = line.split(' — ');
      if (!subs) continue;
      // (A word in no list is a planeswalker's only on a card that was one: made-up cards of tests have types of their own.)
      const c = s.after.cards[iid], printed = s.after.defs[c.copyOf ?? c.defId]?.typeLine ?? '';
      const has = types.toLowerCase().split(' ');
      const lone = subs.split(' ').filter((x) => { const of = typesOfSubtype(x); return of.length && !of.some((t) => has.includes(t)) && (of[0] !== 'planeswalker' || /planeswalker/i.test(printed)); });
      if (lone.length) say('a subtype without its type', `${nameIn(s.after, iid)} is "${line}" (${lone.join(', ')})`);
    }
  },
};

export const newObject: Check = {
  name: 'back is another object', whole: true,
  asserts: 'an ability about a permanent that left the battlefield while it waited does nothing to what came back',
  rules: '400.7, 603.7c, 608.2b',
  run: (s, say, m) => {
    if (!s.now || !s.was || byHand(s.action)) { m.about = undefined; return; }
    const about = (m.about ??= new Map());
    const gone = new Set(s.events.flatMap((e, k) => (e.type === 'move' && e.to !== 'battlefield' ? e.iids.filter((x) => fieldOf(s.tables[k]).includes(x)) : [])));
    // (Only a step in which this one thing resolved: what else happens then may well be about the new object.)
    const told = new Set(s.was.stack.history.map((h) => h.item.id)), done = s.now.stack.history.filter((h) => !told.has(h.item.id));
    if (done.length === 1) {
      const left = about.get(done[0].item.id)?.left;
      if (left?.size) s.events.forEach((e, k) => {
        const hit = (e.type === 'move' || e.type === 'tap' ? e.iids : e.type === 'counter' ? [e.iid] : []).filter((x) => left.has(x) && fieldOf(s.tables[k]).includes(x));
        if (hit.length) say('the old object taken for the new one', `${done[0].item.source.name} (${done[0].item.text}): ${hit.map((x) => nameIn(s.after, x)).join(', ')} left the battlefield since, and is another object now`);
      });
    }
    for (const a of about.values()) for (const x of gone) if (a.on.has(x)) a.left.add(x);
    const waiting = [...s.now.stack.items, ...s.now.stack.pendingTriggers], ids = new Set(waiting.map((i) => i.id)), field = new Set(fieldOf(s.after));
    for (const id of [...about.keys()]) if (!ids.has(id)) about.delete(id);
    for (const i of waiting) if (!about.has(i.id)) about.set(i.id, { on: new Set([...(i.context?.iids ?? []), ...(i.context?.iid ? [i.context.iid] : [])].filter((x) => field.has(x))), left: new Set() });
  },
};

/** 106.1b: mana always has a type; a color to be chosen is chosen as the mana is added. */
export const manaHasColor: Check = {
  name: 'mana has a type',
  asserts: 'what a spell or ability adds as it resolves is mana of a type already chosen, never "any color, later"',
  rules: '106.1b, 608.2d',
  run: (s, say) => {
    if (byHand(s.action) || !s.now || !s.was || s.action!.kind === 'activate') return;
    const any = (n: typeof s.now | null) => Object.values(n?.pool ?? {}).reduce((k, p) => k + (p?.any ?? 0), 0);
    // (One that adds mana, resolved in this step: a permanent sacrificed for mana keeps its colors open, the payment says which.)
    const last = s.now.stack.history.at(-1)?.item;
    if (last && last.id !== s.was.stack.history.at(-1)?.item.id && /"add_mana"/.test(JSON.stringify(last.effects)) && any(s.now) > any(s.was)) say('mana of no color', `${s.now.stack.history.at(-1)?.item.source.name} added mana whose color nobody chose`);
  },
};
