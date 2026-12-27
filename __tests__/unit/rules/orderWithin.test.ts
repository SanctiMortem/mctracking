/** What happens within one resolution happens in the order written, each part done before the next is looked at (608.2c, 608.2n, 610.3b). */
import type { Spec } from './judgeSimTable';
import { JudgeTable } from './judgeSimTable';

const CARDS: Record<string, Spec> = {
  Oubliette: ['Enchantment', '{2}{W}', null, 'When Oubliette enters, exile target creature an opponent controls until Oubliette leaves the battlefield.'],
  Crumble: ['Sorcery', '{G}', null, 'Destroy target enchantment. You gain 1 life for each creature you control.'],
  Ramble: ['Sorcery', '{G}', null, 'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.'],
  Unspeak: ['Instant', '{U}', null, "Return target spell to its owner's hand. Draw a card for each card in your hand."],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
};
const lands = ['Forest', 'Forest', 'Forest', 'Plains', 'Plains', 'Plains'];
function settle(g: JudgeTable) {
  for (let i = 0; i < 30 && (g.snap.stack.items.length || g.snap.pending); i++) {
    const q = g.question;
    if (q) { g.answer(q.kind === 'search' || q.kind === 'choose_objects' ? q.among.slice(0, 1) : true); continue; }
    g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
  }
}

describe('within one resolution', () => {
  it('what was exiled "until this leaves" is back before the next sentence counts (610.3b, 608.2c)', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Crumble'], battlefield: [...lands, 'Bear'] }, { hand: ['Oubliette'], battlefield: lands }]);
    const bear = g.t.players[0].zones.battlefield.find((x) => g.t.defs[g.t.cards[x].defId].name === 'Bear')!;
    for (let i = 0; i < 60 && !(g.t.activeSeat === 1 && g.t.step === 'main1'); i++) { if (g.snap.pending) { settle(g); continue; } const p = g.snap.stack.priority; if (p === null) break; g.act(p, { kind: 'pass', seat: p }); }
    g.act(1, { kind: 'cast', seat: 1, iid: g.hand(1, 'Oubliette'), pay: { self: true } } as never);
    settle(g);
    expect(g.t.players[0].zones.exile).toContain(bear);
    for (let i = 0; i < 60 && !(g.t.activeSeat === 0 && g.t.step === 'main1'); i++) { if (g.snap.pending) { settle(g); continue; } const p = g.snap.stack.priority; if (p === null) break; g.act(p, { kind: 'pass', seat: p }); }
    const life = g.t.players[0].life;
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Crumble'), pay: { self: true } } as never);
    settle(g);
    expect(g.t.players[0].zones.battlefield).toContain(bear);
    expect(g.t.players[0].life).toBe(life + 1);
  });
  it('a spell that ends with a shuffle is put into the graveyard after it (608.2n)', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Ramble'], battlefield: lands, library: ['Forest', 'Bear', 'Bear', 'Bear'] }, {}]);
    const spell = g.hand(0, 'Ramble'), from = g.engine.data.log.length;
    g.act(0, { kind: 'cast', seat: 0, iid: spell, pay: { self: true } } as never);
    settle(g);
    const done = g.engine.data.log.slice(from).map((e) => e.event), shuffled = done.findIndex((e) => e.type === 'shuffle'), away = done.findIndex((e) => e.type === 'move' && e.to === 'graveyard' && e.iids.includes(spell));
    expect(shuffled).toBeGreaterThan(-1);
    expect(away).toBeGreaterThan(shuffled);
  });
  it('a spell returned to a hand counts there for the next sentence (608.2c)', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Bear', 'Unspeak', 'Ramble'], battlefield: [...lands, 'Island'] }, {}]);
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bear'), pay: { self: true } } as never);
    const spell = g.snap.stack.items[0];
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Unspeak'), targets: { t0: [{ stackId: spell.id }] }, pay: { self: true } } as never);
    settle(g);
    // (Two for the Bear and the Ramble: the spell that counts isn't in the hand any more, 601.2a.)
    expect(g.t.players[0].zones.hand).toHaveLength(4);
    expect(g.snap.notes.join(' ')).not.toMatch(/by hand/);
  });
});
