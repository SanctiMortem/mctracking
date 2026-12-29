// @ts-nocheck
// a transcript script, run with tsx
/** Round 11, staged scenes: a creature that arrives while somebody is attacked (509.1): before the blockers step begins it can block,
 * whatever was done with priority before; once the step has begun it is too late. */
import { Stage, play } from '../stage';

const MARKET = 'High Market', YARUS = 'Yarus, Roar of the Old Gods';
const OX = [{ id: 'Lab Ox2', name: 'Lab Ox2', typeLine: 'Creature — Ox', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '', manaValue: 0, power: '2', toughness: '4' }];
/** You attack Opp with Lab Ox; Opp has High Market, Yarus and a face-down Lab Bear, both tapped. */
const market = (id) => {
  const s = new Stage(id, [{ battlefield: ['Lab Ox2'] }, { battlefield: [MARKET, YARUS, 'Lab Bear'], hand: ['Forest'] }], { turn: 8, extra: OX });
  const bear = s.find('Lab Bear', 1);
  s.setup({ type: 'flip', seat: 1, iid: bear, faceDown: true });
  s.setup({ type: 'tap', seat: 1, iids: [bear, s.find(YARUS, 1)], tapped: true });
  s.attack(['Lab Ox2']); s.show('attacked');
  return { s, bear };
};
const sacrifice = (s, bear) => { s.will(/sacrifice/i, { raw: [bear] }, 1); s.use(MARKET, 1, 1); s.settle(); s.show('back'); };

play({
  'R11-016'() {
    const { s, bear } = market('R11-016');
    s.will(/block with/i, ['Lab Bear'], 1); sacrifice(s, bear);
  },
  'R11-017'() {
    const s = new Stage('R11-017', [{ battlefield: ['Lab Bear'] }, { battlefield: ['Forest', 'Forest'], hand: ['Ambush Viper'] }], { turn: 8 });
    s.attack(['Lab Bear']); s.show('attacked');
    s.will(/block with/i, ['Ambush Viper'], 1); s.put('Ambush Viper', 1); s.settle(); s.show('blocked');
  },
  'R11-018'() {
    const { s, bear } = market('R11-018');
    s.pass(); s.show('blockers step'); sacrifice(s, bear);
  },
  /** The block question is open, and the face-down Bear (untapped) is put into the graveyard by hand: Yarus's trigger comes first. */
  'R11-019'() {
    const s = new Stage('R11-019', [{ battlefield: ['Lab Ox2'] }, { battlefield: [YARUS, 'Lab Bear'], hand: ['Forest'] }], { turn: 8, extra: OX });
    const bear = s.find('Lab Bear', 1);
    s.setup({ type: 'flip', seat: 1, iid: bear, faceDown: true });
    // (By hand, not `attack`: that answers the block question too.)
    const on = () => { for (let i = 0; i < 8 && !s.question; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }); };
    on(); s.act({ kind: 'answer', seat: 0, answer: [s.find('Lab Ox2', 0)] }); on();
    s.show('asked');
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [bear], to: 'graveyard' }] }); s.show('by hand');
    s.will(/block with/, { raw: [bear] }, 1); s.toDamage(); s.show('damage');
  },
});
