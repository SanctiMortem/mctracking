import { Probe } from '../probe';
import { show, q } from './s3-util';
// 712.9: playing an MDFC as a land puts the land face up. Khalni Territory: enters tapped. Garden of Freyalise: pay 3 life or tapped.
for (const card of ['Khalni Ambush // Khalni Territory', 'Disciple of Freyalise // Garden of Freyalise']) {
  const p = new Probe([{ hand: [card] }, {}]);
  const r = p.act(0, { kind: 'play_land', seat: 0, iid: p.hand(0, card) }); show(p, `play ${card} as a land`); console.log('refusal', r, q(p));
  const id = p.state.players[0].zones.battlefield[0];
  if (id) {
    const c = p.state.cards[id]; console.log('faceIndex', c.faceIndex, 'tapped', c.tapped, 'life', p.state.players[0].life);
    console.log('front-face typeLine on bf:', p.state.defs[c.defId].typeLine);
    // try the land face's mana ability (face 1, index 1)
    const r2 = p.act(0, { kind: 'activate', seat: 0, iid: id, index: 1, face: 1 }); show(p, 'tap for G'); console.log('refusal', r2, 'pool', JSON.stringify((p.snap as any).pool));
  }
}
