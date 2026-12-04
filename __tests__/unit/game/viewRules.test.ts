import { apply, createTable, type CardDef, type TableDeck, type TableState } from '@/game';
import { validate } from '@/game/validate';
import { applyPatch, diffView, redact, viewFor } from '@/game/view';

const def = (id: string, typeLine: string): CardDef =>
  ({ id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] });
const deck = (n: number): TableDeck => ({ deckId: 'd', name: 'd', commanders: [], library: [{ def: def('Forest', 'Basic Land — Forest'), quantity: n }] });
function playing(): TableState {
  const t = createTable([{ name: 'Gabo', deck: deck(5) }, { name: 'Ana', deck: deck(5) }]);
  return { ...t, phase: 'playing', turn: 1 };
}

describe('Phase 2 view of rules engine state', () => {
  it('patches carry the step, the monarch and the initiative', () => {
    const a = viewFor(playing(), 1);
    let t = apply(playing(), { type: 'step', seat: 0, step: 'main1' });
    t = apply(t, { type: 'designation', seat: 1, which: 'monarch' });
    const b = viewFor(t, 1);
    expect(applyPatch(a, diffView(a, b))).toMatchObject({ step: 'main1', monarch: 1 });
  });

  it('a searched card going to hand stays hidden from others unless revealed; a face-down card hides its face', () => {
    const t = playing();
    const [a, b] = t.players[0].zones.library;
    const ev = { type: 'search_library' as const, seat: 0, found: [{ iid: a, to: 'hand' as const }, { iid: b, to: 'battlefield' as const }] };
    expect(redact(ev, 1, t)).toMatchObject({ found: [{ iid: '?' }, { iid: b }] });
    expect(redact({ ...ev, reveal: true }, 1, t)).toMatchObject({ found: [{ iid: a }, { iid: b }] });
    const down = apply(t, { type: 'move', seat: 0, iids: [a], to: 'battlefield', faceDown: true });
    expect(viewFor(down, 1).cards[a].defId).toBe('hidden');
    expect(viewFor(down, 0).cards[a].defId).toBe('Forest');
  });

  it('seat checks on the engine events', () => {
    const t = playing();
    const [mine] = t.players[0].zones.library;
    const on = apply(t, { type: 'move', seat: 0, iids: [mine], to: 'battlefield' });
    expect(validate(t, { type: 'step', seat: 0, step: 'upkeep' }, 0)).toBeNull();
    expect(validate(t, { type: 'step', seat: 1, step: 'upkeep' }, 1)).toMatch(/active player/);
    expect(validate(t, { type: 'begin_turn', seat: 1 }, 0)).toBeNull();
    expect(validate(t, { type: 'begin_turn', seat: 1 }, 1)).toMatch(/active player/);
    expect(validate(t, { type: 'player_lost', seat: 0, reason: 'conceded' }, 0)).toBeNull();
    expect(validate(t, { type: 'player_lost', seat: 0, reason: 'life' }, 0)).toMatch(/rules engine/);
    expect(validate(on, { type: 'control', seat: 1, iid: mine, controller: 1 }, 1)).toMatch(/rules engine/);
    expect(validate(on, { type: 'goad', seat: 1, iids: [mine] }, 1)).toBeNull();
    expect(validate(on, { type: 'monstrous', seat: 1, iid: mine }, 1)).toMatch(/not yours/);
    expect(validate(t, { type: 'move', seat: 0, iids: [mine], to: 'hand', faceDown: true }, 0)).toMatch(/face down/);
  });
});
