/**
 * The owner's report of 2026-12-24: playing Yedora with Life and Limb against the computer's Atla Palani deck, "Control"
 * stood on top of the computer's 1/1 Forests, and more of it as the game went on. It was Homeward Path ("each player
 * gains control of all creatures they own"): kept as a nameless rule on every creature, drawn as the rule's bare kind,
 * once more for each use, and nobody got anything back.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

import { render, screen } from '@testing-library/react-native';

import { BoardCard } from '@/components/table/BoardCard';
import { permanentStatus, ruleHasWords } from '@/components/table/playerStatus';
import RECORDS from '@/rules/data/records.json';
import type { StaticEffect } from '@/rules/behaviour/types';
import { AiPlayer } from '@/rules/ai/player';
import { sourcesFor } from '@/rules/engine/manaSources';
import { Scene, eagerAnswer, type Placement } from '@/rules/scripts/judge-sim/scene';

jest.setTimeout(120000);
const lib = Array(8).fill('Forest');
function scene(a: Placement, b: Placement = {}) {
  const s = new Scene([{ library: lib, ...a }, { library: lib, ...b }], { turn: 3, names: ['Ana', 'Beto'] });
  s.start();
  for (let i = 0; i < 40 && s.t.step !== 'main1'; i++) {
    const p = s.snap!.pending;
    s.act((p ? { kind: 'answer', seat: p.seat, answer: eagerAnswer(s.question!) } : { kind: 'pass', seat: s.snap!.stack.priority! }) as never);
  }
  return s;
}
const yes = (s: Scene, asked: string[] = []) => s.drain('d', (q) => { asked.push(`${q.seat}: ${q.text}`); return (q.kind === 'may' ? true : eagerAnswer(q)) as never; });
const die = (s: Scene, iid: string) => { const asked: string[] = []; s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: s.t.cards[iid].owner, iids: [iid], to: 'graveyard' }] } as never); yes(s, asked); return asked.filter((x) => /Yedora/.test(x)); };
const take = (s: Scene, iid: string, to: number, until: 'end_of_turn' | 'permanent') => { s.act({ kind: 'by_hand', seat: to, events: [], edit: { what: 'control', iid, to, until } } as never); s.drain('t'); };
const field = (s: Scene, name: string, seat: number) => s.find(name, seat, 'battlefield');
/** Every word drawn on the card, as the board draws it for `viewer` on a narrow card. */
function words(s: Scene, iid: string, viewer: number): string[] {
  const r = render(<BoardCard def={s.t.defs[s.t.cards[iid].defId]} card={s.t.cards[iid]} width={48} types={permanentStatus(s.t, iid, viewer)} />);
  const out = r.UNSAFE_root.findAll((n: { type: unknown; children: unknown[] }) => typeof n.type === 'string' && n.children.some((c: unknown) => typeof c === 'string')).map((n: { children: unknown[] }) => n.children.filter((c: unknown) => typeof c === 'string').join(''));
  r.unmount();
  return out;
}

describe('Homeward Path beside Life and Limb', () => {
  const start = () => scene({ battlefield: ['Homeward Path', 'Forest', 'Forest', 'Atla Palani, Nest Tender'] }, { battlefield: ['Yedora, Grave Gardener', 'Life and Limb', 'Forest'] });

  it('gives each creature back to its owner (613.1b) and puts no "Control" on any card, however often it is used', () => {
    const s = start();
    const atla = field(s, 'Atla Palani, Nest Tender', 0), path = field(s, 'Homeward Path', 0);
    expect(s.chars(s.all('Forest', 0)[0])).toMatchObject({ power: 1, toughness: 1 });
    take(s, atla, 1, 'permanent');
    expect(s.t.cards[atla].controller).toBe(1);
    for (let k = 0; k < 2; k++) {
      s.act({ kind: 'manual', seat: 0, events: [{ type: 'tap', seat: 0, iids: [path], tapped: false }] } as never);
      expect(s.act({ kind: 'activate', seat: 0, iid: path, index: 1 } as never)).toBe(true);
      s.drain('h');
      expect(s.t.cards[atla].controller).toBe(0);
      for (const iid of s.t.players.flatMap((p) => p.zones.battlefield)) for (const v of [0, 1]) expect(words(s, iid, v).join(' ')).not.toMatch(/control/i);
    }
  });

  it('a game saved with the old marks shows none of them', () => {
    const s = start();
    const f = s.all('Forest', 0)[0];
    const rules = s.t.rules as unknown as { overlay: { effects?: unknown[] } };
    const old = { iid: f, kind: 'rule', rule: { kind: 'control', what: { quantifier: 'each', types: ['creature'] }, who: 'its_owner', layer: '2' }, until: 'permanent', by: 0, turn: 3, seq: 1 };
    const t = { ...s.t, rules: { ...rules, overlay: { ...rules.overlay, effects: [old, old] } } } as unknown as typeof s.t;
    expect(permanentStatus(t, f, 1)).toEqual([]);
  });

  it('the computer uses it only when somebody else has one of its creatures', () => {
    const uses = (s: Scene) => { const p = new AiPlayer(0, s.behaviourOf); for (let i = 0; i < 6; i++) { const a = p.decide(s.t); if (a?.kind === 'activate' && a.iid === field(s, 'Homeward Path', 0)) return true; if (!a || a.kind === 'pass') return false; } return false; };
    const s = start();
    expect(uses(s)).toBe(false);
    take(s, field(s, 'Atla Palani, Nest Tender', 0), 1, 'permanent');
    expect(uses(s)).toBe(true);
  });
});

it('a permanent controlled for a while says whose it is first, so a cut-off chip never reads "Control"', () => {
  const s = scene({ battlefield: ['Atla Palani, Nest Tender'] }, { battlefield: ['Forest'] });
  const atla = field(s, 'Atla Palani, Nest Tender', 0);
  take(s, atla, 1, 'end_of_turn');
  expect(words(s, atla, 0)).toContain("Beto's for now");
  expect(words(s, atla, 1)).toContain('Yours for now');
  expect(permanentStatus(s.t, atla, 0)[0]).toMatchObject({ source: expect.stringContaining('Controlled by Beto'), until: 'until end of turn' });
});

it('Humble Defector: the opponent chosen gets it (it stayed where it was)', () => {
  const s = scene({ battlefield: ['Humble Defector'] });
  const d = field(s, 'Humble Defector', 0);
  expect(s.act({ kind: 'activate', seat: 0, iid: d, index: 0 } as never)).toBe(true);
  s.drain('d');
  expect(s.t.cards[d].controller).toBe(1);
});

it('Zedruu: target permanent goes to target opponent', () => {
  const s = scene({ battlefield: ['Zedruu the Greathearted', 'Lab Relic', 'Island', 'Mountain', 'Plains'] });
  const relic = field(s, 'Lab Relic', 0);
  s.act({ kind: 'activate', seat: 0, iid: field(s, 'Zedruu the Greathearted', 0), index: 1 } as never);
  s.drain('z', (q) => (q.kind === 'choose_objects' && q.among.includes(relic) ? [relic] : eagerAnswer(q)) as never);
  expect(s.t.cards[relic].controller).toBe(1);
});

it('Wishclaw Talisman: the opponent chosen as it resolves gets it', () => {
  const s = scene({ battlefield: ['Wishclaw Talisman', 'Forest'] });
  const w = field(s, 'Wishclaw Talisman', 0);
  s.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: w, kind: 'wish', delta: 3 }] } as never);
  s.act({ kind: 'activate', seat: 0, iid: w, index: 1 } as never);
  s.drain('w');
  expect(s.t.cards[w].controller).toBe(1);
});

it('every one-shot rule a record puts on a permanent has words of its own on the card', () => {
  const missing = new Set<string>();
  const walk = (o: unknown): void => {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== 'object') return;
    const x = o as { kind?: string; rule?: StaticEffect & { what?: { noun?: string }; who?: string } };
    if (x.kind === 'rule' && x.rule && typeof x.rule === 'object' && x.rule.what && x.rule.what.noun !== 'spell' && x.rule.kind !== 'control' && !ruleHasWords(x.rule)) missing.add(x.rule.kind);
    Object.values(o).forEach(walk);
  };
  walk(Object.values(RECORDS));
  expect([...missing]).toEqual([]);
});

describe("Yedora: who gets what", () => {
  it('asks only about your own nontoken creatures; a stolen one goes back to its owner, face down', () => {
    const s = scene({ battlefield: ['Yedora, Grave Gardener', 'Life and Limb', 'Arbor Elf'] }, { battlefield: ['Elvish Piper', 'Lab Bear'] });
    const bear = field(s, 'Lab Bear', 1), elf = field(s, 'Arbor Elf', 0);
    expect(die(s, field(s, 'Elvish Piper', 1))).toEqual([]);
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'token_create', seat: 0, def: { ...s.t.defs[s.t.cards[bear].defId], id: 'token:Egg', name: 'Egg' }, count: 1 }] } as never);
    s.drain('t');
    expect(die(s, field(s, 'Egg', 0))).toEqual([]);
    take(s, bear, 0, 'end_of_turn');
    expect(die(s, bear)).toHaveLength(1);
    expect(s.t.cards[bear]).toMatchObject({ faceDown: true, controller: 1 });
    // Its own, and again when it dies as a 1/1 Forest: one question each time, no loop.
    for (let k = 0; k < 2; k++) {
      expect(die(s, elf)).toEqual([expect.stringMatching(/^0: .*it becomes a Forest land\?$/)]);
      expect(s.t.cards[elf]).toMatchObject({ faceDown: true, controller: 0 });
      expect(s.chars(elf)).toMatchObject({ power: 1, toughness: 1 });
    }
    expect(permanentStatus(s.t, elf, 0)[0].source).toBe('a Forest land with no name; only you may look at it');
    expect(permanentStatus(s.t, elf, 1)[0].source).toBe('a Forest land with no name; only its controller may look at it');
  });

  it.each(['Spore Frog', 'Forest'])('305.6: %s back face down as a Forest taps for {G}', (name) => {
    const s = scene({ battlefield: ['Yedora, Grave Gardener', 'Life and Limb', name] });
    const f = field(s, name, 0);
    die(s, f);
    expect(s.t.cards[f].faceDown).toBe(true);
    const all = usable(s, f);
    expect(all).toBe(true);
  });

  it('turned face up, it is its own card again: the Forest effect is over (708.2)', () => {
    const s = scene({ battlefield: ['Yedora, Grave Gardener', 'Den Protector', ...Array(4).fill('Forest')] });
    const d = field(s, 'Den Protector', 0);
    die(s, d);
    expect(s.chars(d)!.typeLine).toBe('Land — Forest');
    expect(s.act({ kind: 'turn_face_up', seat: 0, iid: d } as never)).toBe(true);
    s.drain('f');
    expect(s.chars(d)!.typeLine).toBe('Creature — Human Warrior');
  });
});

/** Can the engine tap it for {G}? (On the battlefield since the turn began, so the {T} of a creature isn't barred.) */
function usable(s: Scene, iid: string): boolean {
  const o = s.snap!.overlay as unknown as { entered?: Record<string, { turn: number }> };
  const view = { table: s.t, overlay: { ...o, entered: { ...o.entered, [iid]: { ...o.entered?.[iid], turn: 1 } } } } as never;
  return sourcesFor(view, s.behaviourOf, 0, { colored: { G: 1 }, hybrid: [], generic: 0 } as never, undefined).some((x) => x.iid === iid);
}
