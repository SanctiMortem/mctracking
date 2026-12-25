/**
 * The computer's combat arithmetic (rules/ai/combat.ts), with plain numbers: exchanges, the other side's best
 * blocks, and which attack is worth making (strategy council).
 */
import { bestAttack, bestBlocks, exchange, lifeWorth, type AttackAsk, type Fighter } from '@/rules/ai/combat';

const f = (id: string, p: number, t: number, more: Partial<Fighter & { fly: boolean }> = {}): Fighter & { fly?: boolean } => ({ id, p, t, value: p + t + Math.max(1, Math.round((p + t) / 2)), ...more });
const canBlock = (b: Fighter, a: Fighter) => !(a as { fly?: boolean }).fly || !!(b as { fly?: boolean }).fly;
const ask = (q: Partial<AttackAsk>): AttackAsk => ({ ready: [], home: [], blockers: [], others: [], me: { life: 40 }, them: { life: 40 }, canBlock, dials: { press: 1.1 }, ...q });
const who = (q: Partial<AttackAsk>) => bestAttack(ask(q)).attack.map((x) => x.id).sort();

describe('one exchange', () => {
  it('first strike, deathtouch, trample and double strike as the damage steps have them (510.4)', () => {
    expect(exchange(f('a', 3, 2, { first: true }), [f('b', 3, 3)])).toMatchObject({ attackerDies: false, through: 0 });
    expect(exchange(f('a', 6, 6), [f('b', 1, 1, { deathtouch: true })]).attackerDies).toBe(true);
    expect(exchange(f('a', 7, 7, { trample: true }), [f('b', 1, 2)]).through).toBe(5);
    expect(exchange(f('a', 3, 3, { double: true }), []).through).toBe(6);
    expect(exchange(f('a', 5, 5, { indestructible: true }), [f('b', 9, 9)]).attackerDies).toBe(false);
  });
});

describe('the defender’s best blocks', () => {
  it('a life point is worth more the fewer there are', () => {
    expect(lifeWorth(8) - lifeWorth(3)).toBeGreaterThan(lifeWorth(40) - lifeWorth(30));
  });
  it('no chump at 40 life; a chump when the hit would hurt, and always when it would kill', () => {
    const elf = f('elf', 1, 1), wurm = f('wurm', 7, 7);
    expect(bestBlocks([wurm], [elf], { life: 40 }, { life: 40 }, canBlock).blocks.size).toBe(0);
    expect(bestBlocks([wurm], [elf], { life: 11 }, { life: 40 }, canBlock).blocks.get('wurm')).toEqual(['elf']);
    expect(bestBlocks([wurm], [elf], { life: 7 }, { life: 40 }, canBlock)).toMatchObject({ lethal: false });
  });
  it('two blockers together when neither kills it alone, and never one that dies for nothing', () => {
    const r = bestBlocks([f('ogre', 4, 4)], [f('bear', 2, 2), f('bear2', 2, 2), f('mouse', 0, 1)], { life: 40 }, { life: 40 }, canBlock);
    expect((r.blocks.get('ogre') ?? []).sort()).toEqual(['bear', 'bear2']);
  });
  it('dying, it takes a pair of blockers apart when one blocker each saves it', () => {
    // 37 coming in at 19 life: the four blockers have to stand in front of four attackers.
    const elves = [f('deep', 7, 7), ...[1, 2, 3, 4, 5, 6].map((n) => f(`e${n}`, 5, 5))];
    const mine = [f('bloom', 3, 3), f('swarm', 1, 1), f('swarm2', 1, 1), f('scout', 3, 3)];
    const r = bestBlocks(elves, mine, { life: 19 }, { life: 25 }, canBlock);
    expect(r).toMatchObject({ lethal: false, dmg: 15 });
    expect(r.blocks.get('deep')).toHaveLength(1);
    // 21 damage from a commander is death too, whatever the life (903.10a).
    expect(bestBlocks([f('chief', 9, 9, { cmd: 14 }), f('ogre', 4, 4)], [f('a', 2, 2), f('b', 2, 2)], { life: 40 }, { life: 40 }, canBlock)).toMatchObject({ lethal: false });
  });
  it('a creature that comes back when it dies is a free blocker', () => {
    const elf = f('elf', 1, 1, { onDeath: 4 });
    expect(bestBlocks([f('wurm', 7, 7)], [elf], { life: 40 }, { life: 40 }, canBlock).blocks.get('wurm')).toEqual(['elf']);
  });
});

describe('the attack worth most', () => {
  it('attacks an open board with what is safe from the swing back', () => {
    expect(who({ ready: [f('a', 4, 4)] })).toEqual(['a']);
  });
  it('stays home rather than lose a creature for nothing', () => {
    expect(who({ ready: [f('bear', 2, 2)], blockers: [f('ogre', 4, 4)] })).toEqual([]);
  });
  it('a trigger on attacking is worth the risk its body alone is not', () => {
    const boar = f('boar', 5, 5, { trample: true });
    const wall = [f('w', 5, 6), f('w2', 4, 5)];
    expect(who({ ready: [boar], blockers: wall })).toEqual([]);
    expect(who({ ready: [{ ...boar, onAttack: 17 }], blockers: wall })).toEqual(['boar']);
  });
  it('keeps the blockers home that the swing back would kill it without, and races when it wins the race', () => {
    const mine = [f('x', 4, 4), f('y', 4, 4)];
    expect(who({ ready: mine, others: [f('t', 6, 6), f('t2', 6, 5)], me: { life: 10 }, them: { life: 40 } })).toEqual([]);
    expect(who({ ready: mine, others: [f('t', 6, 6), f('t2', 6, 5)], me: { life: 30 }, them: { life: 9 } })).toEqual(['x', 'y']);
  });
  it('all in when it is lethal through the best blocks', () => {
    expect(who({ ready: [f('a', 3, 3), f('b', 3, 3), f('c', 3, 3)], blockers: [f('z', 5, 5)], them: { life: 6 }, me: { life: 1 }, others: [f('t', 9, 9)] })).toEqual(['a', 'b', 'c']);
  });
  it('weighs 14 against 14 creatures quickly', () => {
    const t0 = process.cpuUsage();
    bestAttack(ask({ ready: Array.from({ length: 14 }, (_, i) => f(`a${i}`, 1 + (i % 5), 1 + (i % 4))), blockers: Array.from({ length: 14 }, (_, i) => f(`b${i}`, 1 + (i % 4), 1 + (i % 5))) }));
    const u = process.cpuUsage(t0);
    expect((u.user + u.system) / 1000).toBeLessThan(400);
  });
});
