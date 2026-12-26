import path from 'node:path';

/** What a round's files are made of (README.md). */
export const AUDIT_DIR = path.join(__dirname, '..', '..', 'data', 'audit');
export type Kind = 'casting' | 'triggers' | 'replacement' | 'layers' | 'combat' | 'stack' | 'zones' | 'multiplayer' | 'not_reached';
export interface SampleItem { id: string; kind: Kind; deck: string; seats: number; cards: string[]; /** For `not_reached`: the ability and the instruction of the first card to reach. */ reach?: { key: string; what: string; instructions: string[] } }
