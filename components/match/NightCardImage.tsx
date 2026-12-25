/**
 * The Night Card as a picture, for iOS: drawn off screen in SVG (which can
 * export itself), written to the cache folder and handed to the share sheet.
 * Everywhere else, and whenever a step fails, `shareNight` sends the text.
 */
import type { RefObject } from 'react';
import { Platform, Share, View } from 'react-native';
import Svg, { Defs, G, Image as SvgImage, Line, LinearGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { useTheme } from '@/contexts/ThemeContext';
import type { NightWords } from '@/services/nightCard';

const W = 390;
const HERO = 230;
const PAD = 20;
const ROW = 32;
const BAR_X = 124;
const BAR_MAX = 200;

export const canShareNightPicture = Platform.OS === 'ios';

/** SVG text neither wraps nor shrinks; letters are taken as this share of the font size. */
const LETTER = 0.58;
const lettersIn = (width: number, size: number) => Math.floor(width / (size * LETTER));
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, Math.max(1, max - 1)).trimEnd()}…` : s);

/** Words into lines of at most `max` letters. */
export function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + 1 + word.length <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(cut(word, max));
  }
  return lines;
}

function layout(words: NightWords) {
  const column = (W - 2 * PAD) / words.stats.length;
  const labels = words.stats.map((s) => wrap(s.label, lettersIn(column - 10, 12)));
  const rowsH = 14 + words.rows.length * ROW + 6;
  const height = HERO + rowsH + 58 + Math.max(...labels.map((l) => l.length)) * 17 + 12;
  return { column, labels, rowsH, height };
}

interface Props {
  words: NightWords;
  artCrop: string | null;
  svgRef: RefObject<Svg | null>;
}

export function NightCardImage({ words, artCrop, svgRef }: Props) {
  const { theme } = useTheme();
  const { accent, background, text, border, onSurfaceVariant } = theme.colors;
  const { display, headline, body } = theme.typography.fontFamily;
  const { column, labels, rowsH, height } = layout(words);
  const most = Math.max(1, ...words.rows.map((r) => r.wins));
  const titleSize = Math.max(18, Math.min(36, (W - 2 * PAD) / (words.title.length * LETTER)));

  return (
    <View
      style={{ position: 'absolute', left: -2 * W, top: 0, width: W, height }}
      pointerEvents="none"
      collapsable={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg ref={svgRef} width={W} height={height}>
        <Defs>
          <LinearGradient id="nightBase" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={accent.primaryContainer} />
            <Stop offset="1" stopColor={background.elevated} />
          </LinearGradient>
          <LinearGradient id="nightShade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={background.surface} stopOpacity={0.12} />
            <Stop offset="0.45" stopColor={background.surface} stopOpacity={0.55} />
            <Stop offset="1" stopColor={background.surface} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width={W} height={height} fill={background.surface} />
        <Rect width={W} height={HERO} fill="url(#nightBase)" />
        {/* Art that has not arrived yet leaves the gradient. */}
        {artCrop && (
          <SvgImage href={{ uri: artCrop }} width={W} height={HERO} preserveAspectRatio="xMidYMid slice" />
        )}
        <Rect width={W} height={HERO + 1} fill="url(#nightShade)" />
        <SvgText x={PAD} y={HERO - 62} fill={text.secondary} fontFamily={body} fontSize={14}>
          {cut(words.where, lettersIn(W - 2 * PAD, 14))}
        </SvgText>
        <SvgText x={PAD} y={HERO - 20} fill={text.primary} fontFamily={display} fontSize={titleSize}>
          {cut(words.title, lettersIn(W - 2 * PAD, titleSize) + 1)}
        </SvgText>

        {words.rows.map((r, i) => {
          const y = HERO + 14 + i * ROW;
          const bar = (r.wins / most) * BAR_MAX;
          return (
            <G key={`${r.name}-${i}`}>
              <SvgText x={PAD} y={y + 19} fill={text.primary} fontFamily={body} fontSize={15}>
                {cut(r.name, lettersIn(BAR_X - PAD - 8, 15))}
              </SvgText>
              {bar > 0 && (
                <Rect x={BAR_X} y={y + 7} width={bar} height={14} rx={3} fill={r.wins === most ? accent.primary : onSurfaceVariant} />
              )}
              <SvgText x={BAR_X + bar + 10} y={y + 20} fill={text.primary} fontFamily={headline} fontSize={17}>
                {String(r.wins)}
              </SvgText>
            </G>
          );
        })}

        <Line x1={0} x2={W} y1={HERO + rowsH} y2={HERO + rowsH} stroke={border.strong} strokeWidth={1} />
        {words.stats.map((s, i) => (
          <G key={s.label}>
            <SvgText x={PAD + i * column} y={HERO + rowsH + 34} fill={text.primary} fontFamily={headline} fontSize={21}>
              {s.value}
            </SvgText>
            {labels[i].map((line, n) => (
              <SvgText
                key={n}
                x={PAD + i * column}
                y={HERO + rowsH + 54 + n * 17}
                fill={text.secondary}
                fontFamily={body}
                fontSize={12}
              >
                {line}
              </SvgText>
            ))}
          </G>
        ))}
      </Svg>
    </View>
  );
}

/** Give up on the picture after this long and send the text. */
const EXPORT_MS = 4000;

function exportPng(svg: Svg, words: NightWords): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('export timed out')), EXPORT_MS);
    svg.toDataURL(
      (base64?: string) => {
        clearTimeout(timer);
        const clean = (base64 ?? '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
        if (clean) resolve(clean);
        else reject(new Error('empty picture'));
      },
      { width: W, height: Math.ceil(layout(words).height) },
    );
  });
}

async function sharePicture(svg: Svg, words: NightWords): Promise<void> {
  const base64 = await exportPng(svg, words);
  // Loaded lazily, so a build without the module sends the text.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const file = new File(Paths.cache, 'night-card.png');
  if (!file.exists) file.create();
  file.write(base64, { encoding: 'base64' });
  await Share.share({ url: file.uri });
}

/** Opens the share sheet. False when nothing could be shared. */
export async function shareNight(svg: Svg | null, words: NightWords): Promise<boolean> {
  if (canShareNightPicture && svg) {
    try {
      await sharePicture(svg, words);
      return true;
    } catch {
      // The text below says the same.
    }
  }
  try {
    await Share.share({ message: words.text });
    return true;
  } catch (e) {
    // A browser reports closing its share sheet as an error.
    return (e as Error)?.name === 'AbortError';
  }
}
