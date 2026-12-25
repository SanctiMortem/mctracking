/** The joke lines for a death and for a comeback, in the app's language. Each one follows the player's name. */
type T = (key: string, options?: Record<string, unknown>) => unknown;

/** The same seed always gives the same line, so a log entry does not change its mind. */
export function seededLine(t: T, key: 'deathLines' | 'comebackLines', seed: string): string {
  const lines = t(`trackerPlus.${key}`, { returnObjects: true });
  if (!Array.isArray(lines) || lines.length === 0) return '';
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
  return String(lines[Math.abs(hash) % lines.length]);
}

export const sentence = (line: string) => line.charAt(0).toUpperCase() + line.slice(1);
