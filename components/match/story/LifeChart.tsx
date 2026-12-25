/**
 * How the game went: everybody's life total over time, the winner in gold, deaths marked.
 * Tap a point or drag along the chart to read what happened there; the arrows step one by one.
 */
import { useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';

import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import {
  type MatchStory,
  lifeCeiling,
  minuteTicks,
  nearestPoint,
  openingMoment,
  placeLabels,
  stepPath,
} from '@/services/matchStory';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import { lifeText, minuteText, momentLine } from './words';

type Story = Extract<MatchStory, { status: 'ok' }>;

const HEIGHT = 246;
const TOP = 12;
const BOTTOM = 26;
const LEFT = 30;
const LABEL_HEIGHT = 18;

export function LifeChart({ story, winnerId }: { story: Story; winnerId: string | null }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState(() => openingMoment(story.moments));
  const touch = useRef({ x: 0, y: 0, sideways: false });

  const selected = Math.min(picked, story.moments.length - 1);
  const moment = story.moments[selected];

  const chart = useMemo(() => {
    const labelWidth = Math.min(104, Math.max(72, width * 0.27));
    const right = width - labelWidth - 10;
    const bottom = HEIGHT - BOTTOM;
    const top = lifeCeiling(story);
    const x = (at: number) => LEFT + (at / story.end) * (right - LEFT);
    const y = (life: number) => bottom - (Math.min(top, Math.max(0, life)) / top) * (bottom - TOP);
    const ends = story.series.map((s) => y(s.finalLife));
    return {
      labelWidth,
      right,
      bottom,
      x,
      y,
      ends,
      labels: placeLabels(ends, LABEL_HEIGHT, TOP, bottom),
      points: story.moments.map((m) => ({ x: x(m.at), y: y(m.after) })),
      lines: [...new Set([0, Math.round(story.startLife / 2), story.startLife])],
      minutes: minuteTicks(story.end),
    };
  }, [story, width]);

  const { accent, text, border, background, onSurfaceVariant } = theme.colors;
  // Neutral lines first, then the one being read, the winner on top.
  const rank = (id: string) => (id === winnerId ? 2 : id === moment.participationId ? 1 : 0);
  const drawn = [...story.series].sort((a, b) => rank(a.participationId) - rank(b.participationId));
  const colorOf = (id: string) =>
    id === winnerId ? accent.primary : id === moment.participationId ? text.primary : onSurfaceVariant;

  const step = (by: number) => setPicked(Math.max(0, Math.min(story.moments.length - 1, selected + by)));
  const read = (e: GestureResponderEvent) =>
    setPicked(nearestPoint(chart.points, e.nativeEvent.locationX, e.nativeEvent.locationY));

  const line = momentLine(moment, t);
  const point = chart.points[selected];

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <Text style={styles.title} accessibilityRole="header">{t('story.chartTitle')}</Text>
        <Text style={styles.hint}>{t('story.chartHint')}</Text>
        <View style={styles.plot} onLayout={(e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width))}>
          {width > 0 && (
            <>
              <View pointerEvents="none">
                <Svg width={width} height={HEIGHT}>
                  {chart.lines.map((life) => (
                    <G key={life}>
                      <Line x1={LEFT} x2={chart.right} y1={chart.y(life)} y2={chart.y(life)} stroke={border.strong} strokeWidth={1} opacity={0.7} />
                      <SvgText x={LEFT - 7} y={chart.y(life) + 4} textAnchor="end" fontSize={11} fontFamily={theme.typography.fontFamily.body} fill={onSurfaceVariant}>
                        {life}
                      </SvgText>
                    </G>
                  ))}
                  {chart.minutes.map((m) => (
                    <SvgText
                      key={m}
                      x={chart.x(m * 60)}
                      y={HEIGHT - 6}
                      textAnchor="middle"
                      fontSize={11}
                      fontFamily={theme.typography.fontFamily.body}
                      fill={onSurfaceVariant}
                    >
                      {m === 0 ? '0' : `${m} min`}
                    </SvgText>
                  ))}
                  <Line x1={point.x} x2={point.x} y1={TOP} y2={chart.bottom} stroke={text.secondary} strokeWidth={1} strokeDasharray="3 3" opacity={0.6} />
                  {drawn.map((s) => {
                    const path = stepPath(s, chart.x, chart.y);
                    const won = s.participationId === winnerId;
                    return (
                      <G key={s.participationId}>
                        {/* A gap in the surface colour keeps crossing lines apart. */}
                        <Path d={path} stroke={background.surface} strokeWidth={won ? 7 : 5} fill="none" />
                        <Path d={path} stroke={colorOf(s.participationId)} strokeWidth={won ? 3 : 2} fill="none" />
                      </G>
                    );
                  })}
                  {story.series.map((s, i) => {
                    const x = chart.x(s.endAt);
                    const color = colorOf(s.participationId);
                    return (
                      <G key={s.participationId}>
                        <Path
                          d={`M${x} ${chart.ends[i]}H${chart.right + 1}L${chart.right + 8} ${chart.labels[i]}`}
                          stroke={color}
                          strokeWidth={1}
                          strokeDasharray={s.diedAt === null ? undefined : '2 3'}
                          opacity={0.6}
                          fill="none"
                        />
                        {s.diedAt === null && <Circle cx={x} cy={chart.ends[i]} r={3.5} fill={color} />}
                      </G>
                    );
                  })}
                  {story.moments.map((m, i) =>
                    m.kind === 'died' ? (
                      <G key={`${m.participationId}-${m.at}`}>
                        <Circle cx={chart.points[i].x} cy={chart.points[i].y} r={8} fill={background.surface} stroke={colorOf(m.participationId)} strokeWidth={1.5} />
                        <Path
                          d={`M${chart.points[i].x - 3} ${chart.points[i].y - 3}l6 6m0 -6l-6 6`}
                          stroke={text.primary}
                          strokeWidth={1.5}
                        />
                      </G>
                    ) : null,
                  )}
                  {moment.kind !== 'died' && (
                    <Circle cx={point.x} cy={point.y} r={5} fill={colorOf(moment.participationId)} stroke={background.surface} strokeWidth={2} />
                  )}
                </Svg>
              </View>
              {story.series.map((s, i) => (
                <View
                  key={s.participationId}
                  pointerEvents="none"
                  style={[styles.label, { left: chart.right + 10, width: chart.labelWidth, top: chart.labels[i] - LABEL_HEIGHT / 2 }]}
                >
                  <Text style={[styles.labelText, { color: colorOf(s.participationId) }]} numberOfLines={1} maxFontSizeMultiplier={1}>
                    {s.name}
                  </Text>
                  <Text style={[styles.labelLife, { color: colorOf(s.participationId) }]} maxFontSizeMultiplier={1}>
                    {lifeText(s.finalLife)}
                  </Text>
                </View>
              ))}
              {/* Touches land here, so their position is always measured from the chart's corner. */}
              <View
                style={styles.touch}
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel={t('story.chartTitle')}
                accessibilityHint={t('story.chartAdjust')}
                accessibilityValue={{ text: `${minuteText(moment.at)}. ${line}` }}
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
                onStartShouldSetResponder={() => true}
                onResponderGrant={(e) => {
                  touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, sideways: false };
                }}
                onResponderMove={(e) => {
                  const dx = Math.abs(e.nativeEvent.pageX - touch.current.x);
                  const dy = Math.abs(e.nativeEvent.pageY - touch.current.y);
                  if (dx > 6 && dx > dy) touch.current.sideways = true;
                  if (touch.current.sideways) read(e);
                }}
                onResponderRelease={read}
                // A vertical swipe still scrolls the page.
                onResponderTerminationRequest={() => !touch.current.sideways}
              />
            </>
          )}
        </View>
      </View>

      <View style={styles.moment}>
        <Arrow icon="chevron-left" label={t('story.previous')} disabled={selected === 0} onPress={() => step(-1)} />
        <Text style={styles.momentText} accessibilityLiveRegion="polite">
          <Text style={styles.momentTime}>{minuteText(moment.at)}</Text>
          {'   '}
          {line}
        </Text>
        <Arrow icon="chevron-right" label={t('story.next')} disabled={selected === story.moments.length - 1} onPress={() => step(1)} />
      </View>
    </View>
  );
}

function Arrow({ icon, label, disabled, onPress }: { icon: 'chevron-left' | 'chevron-right'; label: string; disabled: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      style={[styles.arrow, disabled && styles.arrowOff]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      <Feather name={icon} size={20} color={theme.colors.text.secondary} />
    </Pressable>
  );
}

const createStyles = (t: AppTheme) => ({
  root: { gap: spacing[3] },
  card: {
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    padding: spacing[3],
  },
  title: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.bold,
  },
  hint: { color: t.colors.onSurfaceVariant, fontSize: t.typography.size['body-sm'], marginBottom: spacing[2] },
  plot: { height: HEIGHT },
  touch: { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 },
  label: {
    position: 'absolute' as const,
    height: LABEL_HEIGHT,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
  },
  labelText: { flexShrink: 1, fontSize: 12, fontFamily: t.typography.fontFamily.bodyMedium },
  labelLife: { fontSize: 12, fontFamily: t.typography.fontFamily.bodyMedium, fontWeight: t.typography.weight.semibold },
  moment: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    minHeight: 52,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.accent.primary + '66',
    backgroundColor: t.colors.accent.primary + '0F',
  },
  momentText: {
    flex: 1,
    paddingVertical: spacing[2],
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    lineHeight: t.typography.size['body-md'] * 1.35,
  },
  momentTime: { color: t.colors.accent.primary, fontWeight: t.typography.weight.semibold },
  arrow: { width: 44, minHeight: 48, alignItems: 'center' as const, justifyContent: 'center' as const },
  arrowOff: { opacity: 0.3 },
});
