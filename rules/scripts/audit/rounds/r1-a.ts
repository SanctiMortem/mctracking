// @ts-nocheck: a transcript script, run with tsx
import { Stage, play } from '../stage';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
/** The table's "Deal combat damage" button, pressed wherever it comes up. */
const deals = (s: Stage) => s.will(/^Combat damage:/, 'Deal combat damage', undefined, true);
/** Finish the combat under way, if it has not finished by itself. */
const dmg = (s: Stage) => { if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'combat_damage' }); s.replies(); } };
const blk = (s: Stage, pairs: [string, string][] = []) => { s.settle(); if (s.t.step === 'declare_attackers') s.block(pairs); else s.note(`(script) combat is already past the block step (step ${s.t.step})`); };
/** Go to the end step of the turn under way and leave its triggers on the stack. */
const end = (s: Stage) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'end' }, 'goes to end'); s.replies(); };
const pt = (s: Stage) => { for (const p of s.t.players) for (const iid of p.zones.battlefield) { const c = s.chars(iid); if (c.power !== undefined || s.t.cards[iid].faceDown) s.note(`${s.name(iid)} (${p.name}): ${c.power}/${c.toughness} types ${JSON.stringify(c.types)} colors ${JSON.stringify(c.colors)} kw ${JSON.stringify(c.keywords)}`); } };

play({
  'R1-001': () => {
    const s = new Stage('R1-001', [{ battlefield: n(8, 'Forest'), hand: ['Den Protector', 'Forest'], graveyard: ['Earthbender Ascension'] }, {}]);
    s.put('Den Protector', 0, { faceDown: 'megamorph' });
    s.show('face down on the stack'); s.settle(); s.show('face down resolved'); pt(s);
    const dp = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].faceDown)!;
    s.note(`cost of the face-down spell shown above; face-down permanent id ${dp}`);
    s.act({ kind: 'turn_face_up', seat: 0, iid: dp, pay: { sources: s.sources(['Forest', 'Forest'], 0).map((x) => ({ iid: x.iid, index: x.index })) } }, 'turns it face up, paying with 2 Forests');
    s.replies(); s.show('turned face up, trigger'); s.settle(); s.show('after the return'); pt(s);
    s.will(/earthbend 2 on target land/i, (q, st) => { const id = q.among.find((i) => st.label(i) === 'Forest' && st.t.cards[i]?.tapped); return [id]; });
    s.will(/search/i, 'Forest');
    s.will(/when you do/i, 'Forest', 0, true);
    s.put('Earthbender Ascension');
    s.resolveTop(); s.show('Ascension resolved, enters trigger');
    s.resolveTop(); s.show('after the enters trigger'); pt(s); s.settle(); s.show('after landfall');
    s.land('Forest'); s.settle(); s.show('after the Forest from hand');
  },

  'R1-002': () => {
    const s = new Stage('R1-002', [
      { battlefield: ['Averna, the Chaos Bloom', ...n(6, 'Forest'), 'Island', 'Mountain'], hand: ['Maelstrom Wanderer'], library: ['Forest', 'Craterhoof Behemoth', 'Beast Whisperer', 'Mountain', 'Ragavan, Nimble Pilferer', 'Island'] },
      {},
    ]);
    s.will(/onto the battlefield|which land|a land/i, 'Forest');
    s.will(/onto the battlefield|which land|a land/i, 'Mountain');
    s.will(/cast Beast Whisperer/i, 'Beast Whisperer');
    s.will(/cast Ragavan/i, 'Ragavan, Nimble Pilferer');
    deals(s);
    s.put('Maelstrom Wanderer'); s.show('Wanderer on the stack with cascades');
    s.resolveTop(); s.show('after the first cascade');
    s.resolveTop(); s.show('after Beast Whisperer resolves (or next item)');
    s.resolveTop(); s.show('after the next item');
    s.settle(); s.show('all resolved');
    s.attack(['Maelstrom Wanderer', 'Beast Whisperer']); blk(s); dmg(s); s.settle(); s.show('after combat');
  },

  'R1-003': () => {
    const s = new Stage('R1-003', [
      { battlefield: ['Ramunap Excavator', ...n(5, 'Forest'), 'Reliquary Tower'], hand: ['Sowing Mycospawn'], library: ['Forest', 'Forest', 'Evolving Wilds', 'Forest', 'Forest'] },
      { battlefield: ['Mountain'] },
    ]);
    s.will(/order/i, (q) => (q.kind === 'order_items' ? [...q.items].sort((a, b) => Number(/search/i.test(a.label)) - Number(/search/i.test(b.label))).map((i) => i.id) : true));
    s.will(/target|exile/i, 'Mountain');
    s.will(/search/i, 'Evolving Wilds');
    s.put('Sowing Mycospawn', 0, { kicked: 1 }); s.show('cast triggers on the stack');
    s.note('(script) the line wants the exile trigger put on the stack first, the search on top; if no order question was asked above, the order is the engine\'s');
    s.resolveTop(); s.show('after the first trigger resolves'); s.resolveTop(); s.show('after the second trigger resolves'); s.settle(); s.show('Mycospawn resolved'); pt(s);
    s.abilities('Evolving Wilds');
    s.will(/search/i, 'Forest'); s.will(/search/i, 'Forest');
    s.use('Evolving Wilds', 0); s.settle(); s.show('after first Wilds');
    s.land('Evolving Wilds'); s.settle(); s.show('Wilds played from graveyard');
    s.use('Evolving Wilds', 0); s.settle(); s.show('after second Wilds');
    s.land('Evolving Wilds'); s.settle(); s.show('end');
  },

  'R1-004': () => {
    const s = new Stage('R1-004', [
      { battlefield: ['Mountain', 'Mountain', ...n(5, 'Forest')], hand: ['Weftstalker Ardent', 'Ragavan, Nimble Pilferer', 'Mutagen Man, Living Ooze'].map((x) => x) },
      {},
    ]);
    deals(s);
    s.will(/order your triggers/i, ['Weftstalker Ardent', 'Mutagen Man']);
    s.put('Weftstalker Ardent', 0, { alt: 'warp' }, { pay: ['Mountain'] }); s.settle(); s.show('Ardent resolved');
    s.put('Ragavan, Nimble Pilferer', 0, { alt: 'dash' }, { pay: ['Mountain', 'Forest'] }); s.settle(); s.show('Ragavan resolved');
    s.put('Mutagen Man, Living Ooze', 0, { x: 2 }, { pay: n(4, 'Forest') }); s.settle(); s.show('Mutagen Man resolved');
    const tok = s.t.players[0].zones.battlefield.find((i) => /Mutagen/.test(s.name(i)) && s.name(i) !== 'Mutagen Man, Living Ooze')!;
    s.note(`token: ${tok ? s.name(tok) : 'none'}`);
    s.abilities(tok);
    s.will(/target/i, 'Ragavan, Nimble Pilferer');
    s.use(tok, 0, 0, { pay: [] }); s.settle(); s.show('after the token'); pt(s);
    s.to('beginning_of_combat');
    s.attack(['Ragavan, Nimble Pilferer']); blk(s); dmg(s); s.settle(); s.show('after combat');
    s.will(/order your triggers/i, (q) => q.items.map((i) => i.id));
    end(s); s.show('end step, delayed triggers'); s.resolveTop(); s.resolveTop(); s.show('after both delayed triggers');
    s.note(`Ardent: faceDown=${s.t.players[0].zones.exile.map((i) => `${s.name(i)}:${!!s.t.cards[i].faceDown}`)}`);
    const a = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Weftstalker Ardent');
    if (a) {
      s.note(`cost to cast from exile: ${s.cost(a, 0)?.lines.join(' ')}`); s.note('trying to cast the Ardent from exile in this same turn'); s.put(a, 0, {}, { from: 'exile' });
      s.to('next_turn'); s.to('next_turn'); s.show('your next turn'); s.note('casting it from exile on a later turn'); s.put(a, 0, {}, { from: 'exile' }); s.settle(); s.show('end');
    }
  },
});
