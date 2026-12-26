/** Small helpers the clause pass's scenes share. */
import type { Stage } from '../../audit/stage';
import type { ZoneId } from '../../../../game/types';

export const n = (k: number, c: string) => Array(k).fill(c) as string[];
/** Lands of every colour, enough for anything. */
export const LANDS = [...n(4, 'Plains'), ...n(4, 'Island'), ...n(4, 'Swamp'), ...n(5, 'Mountain'), ...n(5, 'Forest')];
export const zone = (s: Stage, z: ZoneId, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ')}`);
export const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
export const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage' as never, undefined as never, true);
