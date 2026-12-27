/**
 * The art a player chose for their tokens, remembered per deck ON THIS PHONE (Gabo, 2026-12-27: "let me choose the art
 * of the card, even when they are tokens"). The next token of that kind, and the next game with that deck, come with it:
 * this phone sends the same `token_art` event the picker sends (tokenArt.ts), so every phone at the table sees it, and
 * nothing is stored on a server.
 */
import { phoneFolder, type PhoneFolder } from '@/services/phoneFiles';

/** A chosen picture; both null: "Plain card" (no picture, on purpose). */
export interface KeptArt { imageNormal: string | null; imageSmall: string | null }
export interface TokenArtMemory {
  /** By token kind (its def id). */
  art: Record<string, KeptArt>;
  /** Kinds whose choice was already offered once with this deck. */
  offered: string[];
}

let folder: PhoneFolder | null | undefined;
const theFolder = () => { if (folder === undefined) folder = phoneFolder('token-art'); return folder; };
/** Tests: use this folder (null: none; undefined: the phone's again). */
export function setTokenArtFolder(f: PhoneFolder | null | undefined) { folder = f; }

/** A deck, as far as a table knows it: its commanders, else its name. */
export const deckKey = (deck: { name: string; commanders: { id: string }[] }) => {
  const s = deck.commanders.map((c) => c.id).sort().join('+') || `name:${deck.name}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `deck-${h.toString(36)}`;
};

const EMPTY = (): TokenArtMemory => ({ art: {}, offered: [] });

export async function loadTokenArt(key: string): Promise<TokenArtMemory> {
  try {
    const text = await theFolder()?.read(key);
    const m = text ? (JSON.parse(text) as Partial<TokenArtMemory>) : null;
    return { art: m?.art && typeof m.art === 'object' ? m.art : {}, offered: Array.isArray(m?.offered) ? m.offered : [] };
  } catch {
    return EMPTY();
  }
}

/** Never throws: remembering is a help, the game goes on. */
export function saveTokenArt(key: string, m: TokenArtMemory) {
  try { theFolder()?.write(key, JSON.stringify(m)); } catch { /* not remembered this time */ }
}
