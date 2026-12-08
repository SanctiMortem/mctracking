/**
 * "As this is turned face up, put five +1/+1 counters on it" (614.1c), by every route: its own morph
 * cost, and an effect that returns a dead face-down creature and turns it face up. Megamorph's counter
 * comes only with paying the megamorph cost (702.37b). Made-up cards; records given directly.
 */
import { apply } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: unknown[]): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities: abilities as Ability[] }] }) as unknown as CardBehaviour;

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Elder: ['Legendary Creature — Centaur', '', ['4', '4']],
  Lurker: ['Creature — Hydra', '', ['0', '0'], 5, '{3}{G}{G}'],
  Scout: ['Creature — Elf', '', ['1', '1'], 2, '{1}{G}'],
  Zap: ['Instant', 'Zap deals 3 damage to any target.'],
};
const RECORDS = {
  // "Whenever a face-down creature you control dies, return it to the battlefield face down under its owner's control if it's a permanent card, then turn it face up."
  Elder: rec('Elder', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'], controller: 'you', is: ['face_down'] } },
    effects: [{ kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', noun: 'card', notTypes: ['instant', 'sorcery'] } },
      then: [{ kind: 'return_from_graveyard', what: { quantifier: 'that' }, to: 'battlefield', underControlOf: 'its_owner', faceDown: true }, { kind: 'turn_face_up', what: { quantifier: 'that' } }] }] }]),
  // Morph {3}{G}{G}; "as this is turned face up, put five +1/+1 counters on it".
  Lurker: rec('Lurker', [{ kind: 'keyword', name: 'morph', param: '{3}{G}{G}', rule: '702.37' }, { kind: 'replacement', effect: { kind: 'turned_face_up_with_counters', counter: '+1/+1', amount: 5 } }]),
  // Megamorph {G}.
  Scout: rec('Scout', [{ kind: 'keyword', name: 'megamorph', param: '{G}', rule: '702.37' }]),
};

function settle(g: LiveTable) {
  for (let i = 0; i < 40; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: g.question?.kind === 'choose_objects' ? g.question.among.slice(0, 1) : true } as never); continue; }
    if (!s.stack.items.length) return;
    g.act({ kind: 'pass', seat: s.stack.priority! });
  }
}
const faceDown = (g: LiveTable, name: string) => {
  const iid = g.field(name)[0];
  g.t = apply(g.t, { type: 'flip', seat: 0, iid, faceDown: true });
  return iid;
};

describe('"as this is turned face up, put five +1/+1 counters on it"', () => {
  it('a dead face-down creature returned and turned face up by an effect gets the counters and lives', () => {
    const g = new LiveTable(CARDS, [['Elder', 'Lurker', 'Zap'], []], RECORDS);
    g.put(0, 'Elder', 'Lurker');
    const lurker = faceDown(g, 'Lurker');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ iid: lurker }] }, pay: { self: true } });
    settle(g);
    // It died as a 2/2, came back face down and was turned face up: five counters, a 5/5, not in the graveyard.
    expect(g.t.players[0].zones.battlefield).toContain(lurker);
    expect(g.t.cards[lurker]).toMatchObject({ faceDown: false, counters: { '+1/+1': 5 } });
    expect(g.t.players[0].zones.graveyard.map((i) => g.t.defs[g.t.cards[i].defId].name)).toEqual(['Zap']);
  });

  it('turned face up for its morph cost: the same five counters', () => {
    const g = new LiveTable(CARDS, [['Lurker'], []], RECORDS);
    g.put(0, 'Lurker');
    const lurker = faceDown(g, 'Lurker');
    g.act({ kind: 'start' });
    g.act({ kind: 'turn_face_up', seat: 0, iid: lurker, pay: { self: true } });
    settle(g);
    expect(g.t.cards[lurker]).toMatchObject({ faceDown: false, counters: { '+1/+1': 5 } });
  });

  it('megamorph: no counter when an effect turns it face up (702.37b: only when its megamorph cost was paid)', () => {
    const g = new LiveTable(CARDS, [['Elder', 'Scout', 'Zap'], []], RECORDS);
    g.put(0, 'Elder', 'Scout');
    const scout = faceDown(g, 'Scout');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ iid: scout }] }, pay: { self: true } });
    settle(g);
    expect(g.t.players[0].zones.battlefield).toContain(scout);
    expect(g.t.cards[scout]).toMatchObject({ faceDown: false });
    expect(g.t.cards[scout].counters['+1/+1'] ?? 0).toBe(0);
  });
});
