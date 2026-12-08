/**
 * The sandbox (what-if resolution, the trigger bench) does with a `Resolution` what the live
 * table does: reflexive triggers go on the stack (603.12), mana a spell adds is counted (106.3),
 * cards for the bottom "in a random order" go there (702.85a), copies get their new targets.
 */
import type { CardDef } from '@/game';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { Sandbox } from '@/rules/engine/sandbox';

const def = (name: string, typeLine: string, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null });
const spell = (name: string, effects: Effect[]) => ({ def: def(name, 'Sorcery'), behaviour: { oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities: [{ kind: 'spell', effects }] }] } as unknown as CardBehaviour });
const plain = (name: string, typeLine: string, pt?: [string, string]) => ({ def: def(name, typeLine, pt), behaviour: null });

function table(cards: ReturnType<typeof spell>[]) {
  const s = new Sandbox([{ name: 'Gabo', cards: [...cards, plain('Filler', 'Artifact'), plain('Filler2', 'Artifact')] }, { name: 'Ana', cards: [plain('Bear', 'Creature — Bear', ['2', '2'])] }]);
  s.table = { ...s.table, step: 'main1' };
  return s;
}

describe('sandbox resolution outputs', () => {
  it('mana a resolving spell adds is counted into that seat\'s pool', () => {
    const s = table([spell('Ritual', [{ kind: 'add_mana', produces: ['{B}', '{B}', '{B}'] } as Effect])]);
    s.cast(0, 'Ritual');
    s.run();
    expect(s.pool[0]).toEqual({ B: 3 });
    expect(s.manual).toEqual([]);
  });

  it('a reflexive "when you do" trigger goes on the stack and resolves after', () => {
    const s = table([spell('Bargain', [{ kind: 'reflexive', effects: [{ kind: 'gain_life', who: 'you', amount: 4 }] } as unknown as Effect])]);
    s.cast(0, 'Bargain');
    s.resolveTop();
    expect(s.stack.items.map((i) => i.source.name)).toEqual(['Bargain (when you do)']);
    expect(s.life()[0]).toBe(40);
    s.run();
    expect(s.life()[0]).toBe(44);
  });
});
