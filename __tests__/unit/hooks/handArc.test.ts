/** The closed hand held like cards in a hand (Gabo): an arc in the bottom left, the middle card highest. */
import { handArc } from '@/components/table/tableLayout';

describe('the closed hand arc', () => {
  it('turns the cards along an arc, symmetric, the middle highest and upright', () => {
    const { slots } = handArc(5, 58, 81);
    expect(slots.map((s) => s.rotate)).toEqual([-16, -8, 0, 8, 16]);
    expect(slots[2].top).toBe(0);
    expect(slots[0].top).toBe(slots[4].top);
    expect(slots[0].top).toBeGreaterThan(slots[1].top);
    expect(slots[1].left).toBeLessThan(slots[2].left);
  });

  it('a big hand overlaps more instead of growing wider; it stays in the left part of a phone', () => {
    const seven = handArc(7, 58, 81).width;
    const twelve = handArc(12, 58, 81).width;
    expect(twelve).toBeLessThanOrEqual(seven + 2);
    expect(twelve).toBeLessThan(390 * 0.75);
    expect(handArc(1, 58, 81).slots[0]).toEqual({ left: 0, top: 0, rotate: 0 });
    expect(handArc(0, 58, 81)).toEqual({ slots: [], width: 0 });
  });
});
