/**
 * The third pass's state and actions at a table game, through the server's path (TableEngine +
 * the rules plug + per-seat views): what is public reaches every phone (mana kept apart from the
 * pool, a Room's doors, a card exiled on an adventure), what is private never does (the cards of
 * another seat's hand and library, a search's question), and a phone can't act in another seat's
 * name with the newer actions.
 */
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import type { Spec } from '../rules/judgeSimTable';
import { SpiedTable } from './hiddenInfoTable';

const CARDS: Record<string, Spec> = {
  Heirloom: ['Artifact', '{1}', null, '{T}: Add {G}. Spend this mana only to cast creature spells.'],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  'Sly Rogue // Quick Theft': ['Creature — Faerie Rogue // Sorcery — Adventure', '{1}{G}{G} // {G}', ['3', '1'], 'Flying\n//\nYou gain 3 life.'],
  'Quiet Study // Grand Hall': ['Enchantment — Room // Enchantment — Room', '{1}{G} // {2}{G}', null, 'When you unlock this door, you gain 3 life.\n//\nCreatures you control get +1/+1.'],
  Seek: ['Sorcery', '{G}', null, 'Search your library for a card, put it into your hand, then shuffle.'],
  'Kvelt Idol': ['Artifact', '{3}', null, ''],
  'Xanth Relic': ['Artifact', '{2}', null, ''],
  'Zzyx Tome': ['Artifact', '{2}', null, ''],
};
const lands = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'];
const snapOf = (g: SpiedTable, seat: number | null) => g.engine.view(seat).rules as unknown as RulesSnapshot;
const settle = (g: SpiedTable) => { for (let i = 0; i < 20 && g.snap.stack.items.length && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); };
const table = () => new SpiedTable(CARDS, [
  { hand: ['Bear', 'Sly Rogue // Quick Theft', 'Quiet Study // Grand Hall', 'Seek', 'Zzyx Tome'], battlefield: ['Heirloom', ...lands], library: ['Kvelt Idol', 'Xanth Relic'] },
  { hand: ['Bear'] }, {},
]).reset();

describe('third-pass state on every phone, and nothing hidden with it', () => {
  it('mana kept apart is public; an adventure, a Room and a search play through without naming a hidden card', () => {
    const g = table();
    const heirloom = g.field(0, 'Heirloom');
    g.act(0, { kind: 'activate', seat: 0, iid: heirloom, index: g.abilityIndex('Heirloom', (a) => a.kind === 'activated') });
    // 106.4 / 106.6: a mana pool is public, with its strings: every phone and the spectator read it.
    for (const v of [0, 1, 2, null]) expect(snapOf(g, v).tied?.['0']?.[0]).toMatchObject({ mana: { G: 1 }, only: 'creature spells', source: 'Heirloom' });
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Bear'), pay: { sources: [{ iid: g.find(0, 'Forest')[0], index: 0 }] } });
    expect(g.snap.tied?.['0'] ?? []).toEqual([]);
    settle(g);
    // The Adventure, then the card waits in exile where everyone sees it.
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Sly Rogue // Quick Theft'), info: { half: 1 }, pay: { self: true } });
    settle(g);
    const rogue = g.find(0, 'Sly Rogue // Quick Theft', 'exile')[0];
    for (const v of [1, 2, null]) expect(snapOf(g, v).adventures).toEqual([rogue]);
    // A Room: one door cast, the other unlocked; both remembered on the card for everyone.
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Quiet Study // Grand Hall'), info: { half: 0 }, pay: { self: true } });
    settle(g);
    const room = g.field(0, 'Quiet Study // Grand Hall');
    g.act(0, { kind: 'unlock', seat: 0, iid: room, door: 1, pay: { self: true } });
    settle(g);
    expect(g.view(1).cards[room].chosen).toEqual({ door0: '1', door1: '1' });
    // A search: the question and its cards are the asked seat's alone.
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Seek'), pay: { self: true } });
    settle(g);
    expect(g.question?.kind).toBe('search');
    expect(Object.keys(snapOf(g, 0).private)).toEqual(['0']);
    for (const v of [1, 2, null]) expect(snapOf(g, v).private).toEqual({});
    const idol = (g.question as { among: string[] }).among.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Kvelt Idol')!;
    g.answer([idol]);
    settle(g);
    expect(g.leaksToOthers([0], ['Kvelt Idol', 'Xanth Relic', 'Zzyx Tome'])).toEqual({});
  });

  it("a phone can't modify, turn face up, unlock or pay in another seat's name; an unknown action is refused", () => {
    const g = table();
    const bear = g.hand(1, 'Bear');
    const asSeat0: RulesAction[] = [
      { kind: 'modify', seat: 0, iids: [g.field(0, 'Heirloom')], power: 5, toughness: 5, until: 'permanent' },
      { kind: 'turn_face_up', seat: 0, iid: g.field(0, 'Heirloom') },
      { kind: 'unlock', seat: 0, iid: g.field(0, 'Heirloom'), door: 0 },
      { kind: 'play_land', seat: 0, iid: bear, face: 1 },
      { kind: 'cast', seat: 0, iid: g.hand(0, 'Bear'), info: { face: 1 } },
    ];
    for (const a of asSeat0) expect([a.kind, g.refusal(1, a)]).toEqual([a.kind, 'That is not your seat']);
    expect(g.refusal(1, { kind: 'peek_everything', seat: 1 } as unknown as RulesAction)).toBe('Not a rules action');
    expect(g.snap.overlay.pumps).toEqual([]);
  });
});
