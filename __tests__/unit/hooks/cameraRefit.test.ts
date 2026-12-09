/**
 * Gabo: opening the hand shrank the board and closing it didn't bring it back, so it drifted away.
 * The camera keeps the part of the table the player chose and fits that same part on every resize:
 * shrink and grow back lands exactly where it was, however many times.
 */
jest.mock('react-native-reanimated', () => ({}));
jest.mock('react-native-gesture-handler', () => ({}));
import { fitTo, viewBox } from '@/components/table/TableCamera';

describe('the camera on a resize', () => {
  it('fitting the chosen part into a shorter view and back gives the same view', () => {
    const chosen = { x: 300, y: 1400, width: 900, height: 700 };
    const tall = fitTo(chosen, 390, 600, 4);
    let cam = tall;
    for (let i = 0; i < 10; i++) {
      // The hand opens (the view is 300 points shorter), then closes.
      fitTo(chosen, 390, 300, 4);
      cam = fitTo(chosen, 390, 600, 4);
    }
    expect(cam).toEqual(tall);
    // What is in view still holds the chosen part.
    const seen = viewBox(cam.tx, cam.ty, cam.scale, 390, 600);
    expect(seen.x).toBeLessThanOrEqual(chosen.x + 0.001);
    expect(seen.x + seen.width).toBeGreaterThanOrEqual(chosen.x + chosen.width - 0.001);
    expect(seen.y).toBeLessThanOrEqual(chosen.y + 0.001);
    expect(seen.y + seen.height).toBeGreaterThanOrEqual(chosen.y + chosen.height - 0.001);
  });

  it('a rotation keeps the chosen part in view both ways', () => {
    const chosen = { x: 0, y: 0, width: 1000, height: 600 };
    const portrait = fitTo(chosen, 390, 500, 4);
    const landscape = fitTo(chosen, 560, 330, 4);
    const seen = viewBox(landscape.tx, landscape.ty, landscape.scale, 560, 330);
    expect(seen.width).toBeGreaterThanOrEqual(1000 - 0.001);
    expect(seen.height).toBeGreaterThanOrEqual(600 - 0.001);
    expect(fitTo(chosen, 390, 500, 4)).toEqual(portrait);
  });
});
