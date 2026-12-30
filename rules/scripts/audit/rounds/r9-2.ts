// @ts-nocheck
import { Stage, play } from '../stage';
const M = (n, x) => Array(n).fill(x);
play({ 'R9-167'() {
  const s = new Stage('R9-167', [{ battlefield: ['Lab Bear', 'Lab Elf', 'Lab Dragon'] }, { battlefield: M(5, 'Island'), hand: ['Aetherspouts'] }, {}], { turn: 7 });
  s.will(/./, (q) => (q.kind === 'choose_objects' ? q.among : q.kind === 'order_items' ? q.items.map((x) => x.id) : q.kind === 'may' ? true : false), 0, true);
  s.attack(['Lab Bear', 'Lab Elf', 'Lab Dragon'], 1); s.put('Aetherspouts', 1, {}, { pay: M(5, 'Island') }); s.resolveTop();
} });
