/** table.css with the fonts and the picture sheet inside it, so the page is one file. */
import fs from 'node:fs';
const F = new URL('../../../../node_modules/@expo-google-fonts/', import.meta.url);
const b64 = (u, mime) => `data:${mime};base64,${fs.readFileSync(u).toString('base64')}`;
const font = (p) => b64(new URL(p, F), 'font/ttf');
export const css = (...files) => files.map((f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n')
  .replaceAll('%NS400%', () => font('noto-serif/400Regular/NotoSerif_400Regular.ttf'))
  .replaceAll('%NS700%', () => font('noto-serif/700Bold/NotoSerif_700Bold.ttf'))
  .replaceAll('%WS400%', () => font('work-sans/400Regular/WorkSans_400Regular.ttf'))
  .replaceAll('%WS600%', () => font('work-sans/600SemiBold/WorkSans_600SemiBold.ttf'))
  .replaceAll('%CARDS%', () => b64(new URL('cards.jpg', import.meta.url), 'image/jpeg'));
