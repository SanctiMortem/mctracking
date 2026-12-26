/**
 * Engine audit, round 1: the right result with words that would mislead the player. What a question, a note or the log
 * says must be true at the moment it is read (docs/ENGINE_AUDIT.md).
 */
import { Stage } from '../../../rules/scripts/audit/stage';
import { viewFor } from '../../../game/view';
import { effectWords, specWords } from '../../../rules/stack/words';
import type { CardDef } from '../../../game/types';
import type { CardBehaviour } from '../../../rules/behaviour/types';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => quiet.mockRestore());

const made = (name: string, typeLine: string) => ({ id: name, name, typeLine, oracleText: '', manaCost: '{0}', manaValue: 0, colors: [], imageNormal: null, imageSmall: null, faces: null }) as unknown as CardDef;
const rec = (name: string, ...effects: unknown[]) => ({ oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities: [{ kind: 'spell', effects }] }] }) as unknown as CardBehaviour;
const lab = {
  extra: [made('Lab Offer', 'Sorcery'), made('Lab Mill', 'Sorcery'), made('Lab Secret', 'Sorcery')],
  behaviours: {
    'Lab Offer': rec('Lab Offer', { kind: 'for_each', of: 'each_player', effects: [{ kind: 'may', who: 'that_player', effects: [{ kind: 'gain_life', who: 'that_player', amount: 1 }] }] }),
    'Lab Mill': rec('Lab Mill', { kind: 'mill', who: 'you', amount: 2 }, { kind: 'draw', who: 'you', amount: 1 }, { kind: 'may', who: 'you', effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }),
    'Lab Secret': rec('Lab Secret', { kind: 'discard', who: 'each_player', amount: 1 }),
  },
} as never;
const Q = (s: Stage) => s.question!;

describe('a question tells what its player would know by then (608.2c, 101.4b)', () => {
  it('the cards milled and drawn so far, the drawn ones to that player only', () => {
    const s = new Stage('t', [{ hand: ['Lab Mill'], library: ['Lab Bear', 'Lab Dragon', 'Lab Elf'] }, {}], lab);
    s.cast('Lab Mill'); s.pass(2);
    expect(Q(s).milled).toEqual(['Lab Bear', 'Lab Dragon']);
    expect(Q(s).drawn).toEqual(['Lab Elf']);
    expect(JSON.stringify(viewFor(s.t, 1).rules)).not.toContain('Lab Elf');
  });
  it('what the players asked before answered', () => {
    const s = new Stage('t', [{ hand: ['Lab Offer'] }, {}, {}], lab);
    s.cast('Lab Offer'); s.pass(3);
    expect(Q(s).others).toBeUndefined();
    s.reply(true);
    expect(Q(s).others).toEqual([{ who: s.t.players[0].name, yes: true }]);
    s.reply(false);
    expect(Q(s).others!.map((o) => o.yes)).toEqual([true, false]);
  });
  it('but never which card of a hand somebody chose', () => {
    const s = new Stage('t', [{ hand: ['Lab Secret', 'Lab Bear', 'Lab Elf'] }, { hand: ['Forest', 'Island'] }], lab);
    s.cast('Lab Secret'); s.pass(2);
    s.reply(['Lab Bear']);
    expect(Q(s).seat).toBe(1);
    expect(Q(s).others).toBeUndefined();
    expect(JSON.stringify(viewFor(s.t, 1).rules)).not.toContain('Lab Bear');
  });
});

describe('words that are true', () => {
  it('a limit on blockers is not said as a ban (509.1b)', () => {
    const s = new Stage('t', [{ battlefield: ['Mirri, Weatherlight Duelist'] }, { battlefield: ['Lab Dragon'] }]);
    s.attack(['Mirri, Weatherlight Duelist']); s.resolveTop();
    expect(s.notes.join('\n')).toContain("can't block with more than one creature");
  });
  it('an amount about the target being chosen is not given as a number (608.2h)', () => {
    const s = new Stage('t', [{ battlefield: ['Lab Bear', ...Array(5).fill('Forest')], hand: ['Thickest in the Thicket'] }, { battlefield: ['Lab Dragon'] }]);
    s.put('Thickest in the Thicket', 0, {}, { pay: Array(5).fill('Forest') }); s.pass(2);
    expect(Q(s).text).toContain('put X +1/+1 counters on target creature, where X is its power');
  });
  it('the combat damage shown and recorded is what is dealt, not what is assigned (120.4b)', () => {
    const s = new Stage('t', [{ battlefield: ['Torbran, Thane of Red Fell', 'Gut, True Soul Zealot'] }, {}]);
    const gut = s.find('Gut, True Soul Zealot', 0, 'battlefield');
    s.will(/sacrifice/i, false, 0, true); s.will(/block with which/i, [], 1, true);
    s.attack(['Gut, True Soul Zealot']); s.settle(); s.to('main2');
    expect(s.lines.join('\n')).not.toMatch(/Gut, True Soul Zealot deals 2/);
    expect(s.snap!.overlay.lastCombat!.dealt!.find((d) => d.source === gut)!.amount).toBe(4);
  });
  it('a spell cast from a library is not said to be exiled (601.2a)', () => {
    const s = new Stage('t', [{ battlefield: ['Augur of Autumn', 'Lab Elf', 'Lab Dragon', 'Plains', 'Plains'], library: ['Belladonna Took'] }, {}]);
    // (Coven: three creatures with different powers.)
    s.put(s.find('Belladonna Took', 0, 'library'), 0, {}, { pay: ['Plains', 'Plains'] });
    expect(s.lines.join('\n')).toContain('Casting Belladonna Took from the library');
    expect(s.lines.join('\n')).not.toContain('→ exile');
  });
  it('mana that something keeps anyway is not said to end with combat (500.5)', () => {
    const run = (more: string[]) => {
      const s = new Stage('t', [{ battlefield: ['Avatar Roku, Firebender', ...more] }, {}]);
      s.attack(['Avatar Roku, Firebender']); s.settle();
      return s.notes.join('\n');
    };
    expect(run([])).toContain('it stays until end of combat');
    expect(run(['Ozai, the Phoenix King'])).not.toContain('it stays until end of combat');
  });
  it('mana by its amount, and a count with "other" and what is attached', () => {
    expect(effectWords({ kind: 'add_mana', produces: ['{R}'], amount: 4 } as never)).toBe('add {R}{R}{R}{R}');
    expect(effectWords({ kind: 'add_mana', produces: ['{C}'], amount: 12 } as never)).toBe('add 12 times {C}');
    expect(effectWords({ kind: 'add_mana', produces: ['{R}'], amount: { stat: 'power', of: { quantifier: 'this' } } } as never)).toMatch(/^add X times \{R\}, where X is/);
    const spec = { quantifier: 'each', types: ['creature'], controller: 'you', notThis: true, attachedWith: { quantifier: 'a', types: ['artifact'], named: ['Badge'] } } as never;
    expect(specWords(spec, true)).toBe('other creatures you control with an artifact named Badge attached');
  });
});

describe('what a resolution has already done counts for its next part', () => {
  it('counters doubled as they were put, for the damage after them (608.2c, 614.1a)', () => {
    const s = new Stage('t', [{ battlefield: ['Branching Evolution', 'Lab Bear', 'Forest', 'Forest', 'Forest'], hand: ["Archdruid's Charm"] }, { battlefield: ['Wall of Omens'] }]);
    s.will(/creature you control/i, ['Lab Bear']); s.will(/opponent controls/i, ['Wall of Omens']);
    s.put("Archdruid's Charm", 0, {}, { modes: [1], pay: ['Forest', 'Forest', 'Forest'] });
    s.settle();
    expect(s.t.players[1].zones.graveyard.map((x) => s.name(x))).toContain('Wall of Omens');
  });
  it('tapping something already tapped is not offered (701.26a, 608.2d)', () => {
    const s = new Stage('t', [{ battlefield: ['Lab Relic'], hand: ['Lab Tap'] }, {}], {
      extra: [made('Lab Tap', 'Sorcery')],
      behaviours: { 'Lab Tap': rec('Lab Tap', { kind: 'tap', what: { quantifier: 'target', noun: 'permanent' } }, { kind: 'may', who: 'you', effects: [{ kind: 'tap', what: { quantifier: 'that' } }], ifNot: [{ kind: 'gain_life', who: 'you', amount: 3 }] }) },
    } as never);
    s.cast('Lab Tap'); s.reply(['Lab Relic']); s.pass(2);
    expect(s.question).toBeFalsy();
    expect(s.t.players[0].life).toBe(43);
  });
  it('life lost as a replacement effect makes it, for the life gained after it (614.1a)', () => {
    const s = new Stage('t', [{ battlefield: ['Lab Leech'], hand: ['Lab Drain'] }, {}], {
      extra: [made('Lab Drain', 'Sorcery'), made('Lab Leech', 'Enchantment')],
      behaviours: {
        'Lab Drain': rec('Lab Drain', { kind: 'lose_life', who: 'each_opponent', amount: 2 }, { kind: 'gain_life', who: 'you', amount: { ref: 'life_lost_this_way' } }),
        'Lab Leech': { ...rec('Lab Leech'), faces: [{ name: 'Lab Leech', abilities: [{ kind: 'replacement', effect: { kind: 'multiply', what: 'life_loss', factor: 2, who: 'opponent' } }] }] },
      },
    } as never);
    s.cast('Lab Drain'); s.settle();
    expect(s.t.players.map((p) => p.life)).toEqual([44, 36]);
  });
});
