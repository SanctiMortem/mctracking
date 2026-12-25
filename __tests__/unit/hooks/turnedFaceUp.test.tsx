/**
 * The owner's report of 2026-12-24: Ainok Survivalist died, Yedora returned it as a face-down Forest, he turned it face
 * up and "when this is turned face up" did nothing. The engine's own action was right; the card's menu had a second
 * "Turn face up" (by hand, free) that only flipped the card. Every way to be face down, every such card of that deck,
 * both buttons, with and without a legal target.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

import { act } from '@testing-library/react-native';

import { extraEngineActions } from '@/components/table/focusActions';
import { notesChanged, notesToDo } from '@/components/table/askWords';
import type { Answer } from '@/rules/stack/resolve';
import { faceUpCost, faceUpWords } from '@/rules/engine/faceDown';
import { Scene, eagerAnswer, type Placement } from '@/rules/scripts/judge-sim/scene';
import { def, game } from './countedManaTable';

jest.setTimeout(120000);
const FORESTS = Array(8).fill('Forest');
function scene(a: Placement, b: Placement = {}) {
  const s = new Scene([{ library: FORESTS, ...a }, { library: FORESTS, ...b }], { turn: 3, names: ['Ana', 'Beto'] });
  s.start();
  for (let i = 0; i < 40 && s.t.step !== 'main1'; i++) {
    const p = s.snap!.pending;
    s.act((p ? { kind: 'answer', seat: p.seat, answer: eagerAnswer(s.question!) } : { kind: 'pass', seat: s.snap!.stack.priority! }) as never);
  }
  return s;
}
const yes = (s: Scene) => s.drain('d', (q) => (q.kind === 'may' ? true : eagerAnswer(q)) as Answer);
const byName = (s: Scene, name: string) => Object.keys(s.t.cards).find((x) => s.name(x) === name)!;
const land = ['Forest', 'Forest', 'Forest', 'Forest'];

/** Each way Ainok Survivalist (or another card) gets face down onto Ana's battlefield. */
const WAYS: Record<string, (name: string, theirs: string[], more?: string[], hand?: string[]) => [Scene, string]> = {
  'returned by Yedora': (name, theirs, more = [], hand = []) => {
    const s = scene({ battlefield: ['Yedora, Grave Gardener', name, ...land, ...more], hand }, { battlefield: theirs });
    const iid = byName(s, name);
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [iid], to: 'graveyard' }] } as never);
    yes(s);
    return [s, iid];
  },
  'cast face down': (name, theirs, more = [], hand = []) => {
    const s = scene({ battlefield: [...land, ...more], hand: [name, ...hand] }, { battlefield: theirs });
    const iid = byName(s, name);
    s.cast(name, 0, { info: { faceDown: faceUpCost(s.t, s.behaviourOf, iid)!.how } } as never);
    yes(s);
    return [s, iid];
  },
  'cloaked': (name, theirs, more = [], hand = []) => {
    const s = scene({ battlefield: [...land, ...more], hand: ['Hide in Plain Sight', ...hand], library: [name, 'Forest', 'Forest', 'Forest', 'Forest', ...FORESTS] }, { battlefield: theirs });
    const iid = byName(s, name);
    s.cast('Hide in Plain Sight');
    s.drain('c', (q) => ('among' in q && Array.isArray(q.among) && q.among.includes(iid) ? [iid, ...(q.among as string[]).filter((x) => x !== iid)].slice(0, q.max ?? 2) : eagerAnswer(q)) as Answer);
    return [s, iid];
  },
};

describe.each(Object.keys(WAYS))('Ainok Survivalist %s', (way) => {
  describe.each([[[]], [['Life and Limb']]])('beside %j', (more) => {
    it.each(['its cost', 'by hand'])('turned face up (%s): its trigger destroys the relic; it is itself again', (how) => {
      const [s, iid] = WAYS[way]('Ainok Survivalist', ['Lab Relic', 'Lab Shrine'], more);
      expect(s.t.cards[iid]).toMatchObject({ faceDown: true, controller: 0 });
      expect(s.act((how === 'its cost' ? { kind: 'turn_face_up', seat: 0, iid } : { kind: 'manual', seat: 0, events: [{ type: 'flip', seat: 0, iid, faceDown: false }] }) as never)).toBe(true);
      const asked: string[] = [];
      const relic = byName(s, 'Lab Relic');
      s.drain('t', (q) => { asked.push(q.text); return (q.kind === 'choose_option' ? 0 : 'among' in q && (q.among as string[]).includes(relic) ? [relic] : eagerAnswer(q)) as Answer; });
      expect(asked.filter((x) => /choose a target for Ainok Survivalist/.test(x))).toHaveLength(1);
      expect(s.zoneOf(relic)).toBe('graveyard');
      expect(s.zoneOf(byName(s, 'Lab Shrine'))).toBe('battlefield');
      expect(s.chars(iid)!.typeLine).toBe('Creature — Dog Shaman');
      // Megamorph's counter comes with its cost only (702.37b).
      expect(s.t.cards[iid].counters['+1/+1'] ?? 0).toBe(how === 'its cost' ? 1 : 0);
    });
  });

  it('nothing to destroy: the trigger is removed, and the player is told why (603.3d)', () => {
    const [s, iid] = WAYS[way]('Ainok Survivalist', []);
    s.act({ kind: 'turn_face_up', seat: 0, iid } as never);
    s.drain('o', (q) => (q.kind === 'choose_option' ? 0 : eagerAnswer(q)) as Answer);
    expect(s.snap!.stack.items).toHaveLength(0);
    expect(notesToDo(s.notes).join()).not.toMatch(/Ainok/);
    expect(notesChanged(s.notes)).toContain('Ainok Survivalist: its trigger does nothing (no legal target)');
  });
});

describe.each(['returned by Yedora', 'cast face down'])('the other cards of the deck, %s', (way) => {
  const up = (name: string, more: string[] = [], hand: string[] = []) => {
    const [s, iid] = WAYS[way](name, ['Lab Bear'], more, hand);
    expect(s.t.cards[iid].faceDown).toBe(true);
    return [s, iid] as const;
  };
  it('Den Protector returns a card from the graveyard', () => {
    const [s, iid] = up('Den Protector', ['Lab Elf']);
    const elf = byName(s, 'Lab Elf');
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [elf], to: 'graveyard' }] } as never);
    s.drain('n', (q) => (q.kind === 'may' ? false : eagerAnswer(q)) as Answer); // Yedora may not have the Elf
    s.act({ kind: 'turn_face_up', seat: 0, iid } as never);
    s.drain('t', (q) => ('among' in q && (q.among as string[]).includes(elf) ? [elf] : eagerAnswer(q)) as Answer);
    expect(s.zoneOf(elf)).toBe('hand');
  });
  it('Flourishing Bloom-Kin searches for Forests', () => {
    const [s, iid] = up('Flourishing Bloom-Kin', ['Forest']);
    const lib = s.t.players[0].zones.library.length;
    s.act({ kind: 'turn_face_up', seat: 0, iid } as never);
    s.drain('t', (q) => ('among' in q && 'max' in q ? (q.among as string[]).slice(0, q.max as number) : eagerAnswer(q)) as Answer);
    expect(s.t.players[0].zones.library.length).toBe(lib - 2);
  });
  it('Proteus Machine becomes the type chosen', () => {
    const [s, iid] = up('Proteus Machine');
    s.act({ kind: 'turn_face_up', seat: 0, iid } as never);
    let options: string[] = [];
    s.drain('t', (q) => { if (q.kind !== 'choose_option') return eagerAnswer(q); options = q.options as string[]; return options.indexOf('Elf') as Answer; });
    expect(options).toContain('Elf');
    expect(s.chars(iid)!.typeLine).toMatch(/Artifact Creature — Elf$/);
  });
  it('Temur Charger: its morph cost is showing a green card, not mana (702.37a)', () => {
    const [s, iid] = up('Temur Charger', [], ['Lab Bear']);
    expect(faceUpWords(faceUpCost(s.t, s.behaviourOf, iid)!)).toBe('reveal a green card from your hand');
    expect(s.act({ kind: 'turn_face_up', seat: 0, iid } as never)).toBe(true);
    const bear = s.find('Lab Bear', 1, 'battlefield');
    s.drain('t', (q) => ('among' in q && (q.among as string[]).includes(bear) ? [bear] : 'among' in q ? (q.among as string[]).slice(0, 1) : eagerAnswer(q)) as Answer);
    expect(s.t.cards[iid].faceDown).toBe(false);
    expect([...s.chars(bear)!.keywords]).toContain('trample');
  });
  it('Temur Charger with no green card in hand stays face down', () => {
    const [s, iid] = up('Temur Charger');
    expect(s.act({ kind: 'turn_face_up', seat: 0, iid } as never)).toBe(false);
    expect(s.t.cards[iid].faceDown).toBe(true);
  });
});

it('the opponent\'s side: Beto turns up his own, returned to him by his Yedora', () => {
  const s = scene({ battlefield: ['Lab Relic'] }, { battlefield: ['Yedora, Grave Gardener', 'Ainok Survivalist', ...land] });
  const iid = byName(s, 'Ainok Survivalist');
  s.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [iid], to: 'graveyard' }] } as never);
  yes(s);
  expect(s.t.cards[iid]).toMatchObject({ faceDown: true, controller: 1 });
  s.act({ kind: 'manual', seat: 1, events: [{ type: 'flip', seat: 1, iid, faceDown: false }] } as never);
  s.drain('t');
  expect(s.zoneOf(byName(s, 'Lab Relic'))).toBe('graveyard');
});

it('a permanent already face up, and one turned face down, trigger nothing', () => {
  const s = scene({ battlefield: ['Ainok Survivalist'] }, { battlefield: ['Lab Relic'] });
  const iid = byName(s, 'Ainok Survivalist');
  for (const faceDown of [false, true]) { s.act({ kind: 'manual', seat: 0, events: [{ type: 'flip', seat: 0, iid, faceDown }] } as never); s.drain('t'); }
  expect(s.zoneOf(byName(s, 'Lab Relic'))).toBe('battlefield');
});

it('the phone: "Turn face up" with its cost is on the card\'s first buttons, and puts the trigger on the stack', async () => {
  const YEDORA = def('Yedora, Grave Gardener', 'Legendary Creature — Treefolk Druid', '', ['5', '5'], '{4}{G}');
  const DEN = def('Den Protector', 'Creature — Human Warrior', '', ['2', '1'], '{1}{G}');
  const t = await game([YEDORA, DEN]);
  t.onto('Yedora, Grave Gardener', 'Den Protector', 'Forest', 'Forest', 'Forest', 'Forest');
  t.nextTurn();
  const st = () => t.g().state;
  const den = st().players[0].zones.battlefield.find((i: string) => st().defs[st().cards[i].defId].name === 'Den Protector')!;
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [den], to: 'graveyard' }); });
  for (let i = 0; i < 6 && (t.r().snap.pending || t.r().snap.stack.items.length); i++) act(() => { t.r().act((t.r().snap.pending ? { kind: 'answer', seat: 0, answer: true } : { kind: 'pass', seat: 0 }) as never); });
  expect(st().cards[den]).toMatchObject({ faceDown: true });
  const first = extraEngineActions(t.r().cardActions(den), null).map((a) => a.label);
  expect(first[0]).toBe('Turn face up · {1}{G}');
  expect(first).not.toContain('Activate');
  const grave = t.take('Forest');
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [grave], to: 'graveyard' }); });
  for (const f of st().players[0].zones.battlefield.filter((i: string) => !st().cards[i].tapped && !st().cards[i].faceDown && st().defs[st().cards[i].defId].name === 'Forest').slice(0, 2)) t.tapFor(f);
  act(() => t.r().cardActions(den).find((a) => a.label.startsWith('Turn face up'))!.onPress());
  expect(st().cards[den]).toMatchObject({ faceDown: false, counters: { '+1/+1': 1 } });
  expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Den Protector']);
});
