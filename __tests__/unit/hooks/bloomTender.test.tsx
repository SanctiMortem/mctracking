/**
 * Bloom Tender / Faeburrow Elder: "{T}: For each color among permanents you control, add one mana of
 * that color." Distinct colours across your permanents now; lands are colourless (even ones that
 * make coloured mana). It added one white (one mana of a colour picked). Phone path, records by name.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act } from '@testing-library/react-native';

import type { CardDef } from '@/game';
import { def, game } from './countedManaTable';

const colored = (d: CardDef, colors: string[]): CardDef => ({ ...d, colors });
const BLOOM = colored(def('Bloom Tender', 'Creature — Elf Druid', '{T}: For each color among permanents you control, add one mana of that color.', ['1', '1'], '{1}{G}'), ['G']);
const FAEBURROW = colored(def('Faeburrow Elder', 'Creature — Treefolk Druid', 'Vigilance\nFaeburrow Elder gets +1/+1 for each color among permanents you control.\n{T}: For each color among permanents you control, add one mana of that color.', ['0', '0'], '{1}{G}{W}'), ['G', 'W']);
const VOJA = colored(def('Voja, Jaws of the Conclave', 'Legendary Creature — Elf Wolf', 'Vigilance, trample, ward {3}\nWhenever Voja, Jaws of the Conclave attacks, put X +1/+1 counters on each creature you control, where X is the number of Elves you control. Draw a card for each Wolf you control.', ['5', '5'], '{2}{G}{G}{W}'), ['G', 'W']);
const GOBLIN = colored(def('Raging Goblin', 'Creature — Goblin Berserker', 'Haste', ['1', '1'], '{R}'), ['R']);
const TEMPLE = colored(def('Temple of Malady', 'Land', 'Temple of Malady enters tapped.\nWhen Temple of Malady enters, scry 1.\n{T}: Add {B} or {G}.', null, ''), []);

describe('Bloom Tender: one mana of each colour among your permanents', () => {
  it('alone: {G} (itself); with Voja (green-white), a red Goblin and lands (colourless): {W}{R}{G}, no colour asked', async () => {
    const t = await game([BLOOM, VOJA, GOBLIN, TEMPLE]);
    const [bloom] = t.onto('Bloom Tender', 'Forest');
    t.nextTurn();
    expect(t.r().floatSources().find((s) => s.name === 'Bloom Tender')).toMatchObject({ makes: { G: 1 } });
    t.onto('Voja, Jaws of the Conclave', 'Raging Goblin', 'Temple of Malady');
    const row = t.r().floatSources().find((s) => s.name === 'Bloom Tender')!;
    expect(row.makes).toEqual({ W: 1, R: 1, G: 1 });
    expect(row.options).toBeUndefined();
    t.tapFor(bloom);
    expect(t.pool()).toEqual({ W: 1, R: 1, G: 1 });
    expect(t.r().snap.private['0']?.question).toBeUndefined();
  });

  it('Faeburrow Elder: the same family', async () => {
    const t = await game([FAEBURROW, GOBLIN]);
    const [elder] = t.onto('Faeburrow Elder', 'Raging Goblin');
    t.nextTurn();
    act(() => { t.tapFor(elder); });
    expect(t.pool()).toEqual({ W: 1, R: 1, G: 1 });
  });
});
