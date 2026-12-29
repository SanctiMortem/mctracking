/** New targets for what is on the stack (115.7, 707.10c): each target asked for, in words that tell them apart; the scenes are R11-010 to 014 of the answer key. */
import { stackChoiceName } from '../../../components/table/stackInfo';
import { Stage } from '../../../rules/scripts/audit/stage';

const M = (n: number) => Array(n).fill('Mountain') as string[];
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });

it('"change a target of target spell to this creature" (115.7b): one of the two, and the player says which', () => {
  const s = new Stage('t', [{ battlefield: M(3), hand: ['Lab Trail'] }, { battlefield: ['Spellskite', 'Lab Bear', 'Lab Dragon', 'Island'] }], {
    turn: 8, extra: [{ id: 'Lab Trail', name: 'Lab Trail', typeLine: 'Sorcery', oracleText: '', manaCost: '{1}{R}', manaValue: 2, colors: ['R'], imageNormal: null, imageSmall: null, faces: null }],
    behaviours: { 'Lab Trail': { name: 'Lab Trail', faces: [{ name: 'Lab Trail', abilities: [{ kind: 'spell', effects: [{ kind: 'tap', what: { quantifier: 'target', types: ['creature'] } }, { kind: 'destroy', what: { quantifier: 'another_target', types: ['creature'] } }] }] }] } as never },
  });
  s.stays(0); s.stays(1);
  s.will(/target for Lab Trail/i, ['Lab Bear'], 0); s.will(/target for Lab Trail/i, ['Lab Dragon'], 0); s.will(/change which target/i, 1, 1);
  s.put('Lab Trail', 0, {}, { pay: M(2) }); s.pass();
  s.use('Spellskite', 0, 1, { pay: ['Island'] }); s.resolveTop();
  const said = s.lines.filter((l) => /change which target/.test(l));
  expect(said).toHaveLength(1);
  expect(said[0]).toMatch(/Lab Bear: tap .*Lab Dragon: destroy /);
  expect(Object.values(s.snap!.stack.items[0].targets).flat().map((t) => ('iid' in t ? s.name(t.iid) : t))).toEqual(['Lab Bear', 'Spellskite']);
});

it('two of the same name on the stack: the choice says whose each is', () => {
  const item = (id: string, controller: number, name: string, kind = 'spell') => ({ id, controller, kind, source: { name } });
  const state = { players: [{ name: 'Ana' }, { name: 'Bo' }] } as never;
  const snap = { stack: { items: [item('s1', 0, 'Fork'), item('s2', 1, 'Fork'), item('s3', 1, 'Bolt')], history: [] } } as never;
  expect(['s1', 's2', 's3', 'x'].map((id) => stackChoiceName(state, snap, id, 0))).toEqual(['your Fork (spell on the stack)', "Bo's Fork (spell on the stack)", 'Bolt (spell on the stack)', null]);
});
