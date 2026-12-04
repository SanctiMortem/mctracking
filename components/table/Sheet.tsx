/**
 * Virtual table — a plain bottom sheet for card menus, zone browsers and
 * prompts. No blur; a dark scrim and a panel.
 */
import { type ReactNode, useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';

/** The table's colours, taken from the app theme the player picked. */
export interface TableColors {
  bg: string;
  panel: string;
  raised: string;
  line: string;
  text: string;
  muted: string;
  accent: string;
  accentDim: string;
  accentDeep: string;
  onAccent: string;
  danger: string;
  /** Whose turn it is (the gold accent). */
  turn: string;
  /** Who holds priority or owes an action (violet). */
  priority: string;
  onPriority: string;
  /** The open table between mats. */
  felt: string;
  /** One player's battlefield. */
  mat: string;
  overlay: string;
  /** A player who is connected. */
  online: string;
  /** Theme fonts: body text, buttons and labels, titles, big numbers. */
  font: string;
  fontMedium: string;
  fontTitle: string;
  fontNumber: string;
}

export function tableColors(t: AppTheme): TableColors {
  const c = t.colors;
  return {
    bg: c.background.primary,
    panel: c.background.surface,
    raised: c.background.elevated,
    line: c.border.strong,
    text: c.text.primary,
    muted: c.text.secondary,
    accent: c.accent.primary,
    accentDim: c.accent.primaryAlt,
    accentDeep: c.accent.primaryContainer,
    onAccent: c.accent.onPrimary,
    danger: c.status.error,
    turn: c.accent.primary,
    priority: c.priority,
    onPriority: c.onPriority,
    felt: c.background.primary,
    mat: c.background.secondary,
    overlay: c.background.overlay,
    online: c.status.success,
    font: t.typography.fontFamily.body,
    fontMedium: t.typography.fontFamily.bodyMedium,
    fontTitle: t.typography.fontFamily.headline,
    fontNumber: t.typography.fontFamily.lifeTotal,
  };
}

export function useTableColors(): TableColors {
  const { theme } = useTheme();
  return useMemo(() => tableColors(theme), [theme]);
}

/** Like useThemedStyles, but the factory gets the table colours. */
export function tableStyles<S extends Record<string, unknown>>(factory: (T: TableColors) => S) {
  return (t: AppTheme) => factory(tableColors(t));
}

interface SheetProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  /** Let the content scroll (long lists). */
  scroll?: boolean;
  /** Wider panel on tablets. */
  maxWidth?: number;
}

export function Sheet({ visible, title, subtitle, onClose, children, scroll = true, maxWidth = 640 }: SheetProps) {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.wrap}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.panel, { maxWidth, paddingBottom: insets.bottom + 12 }]}>
          {title ? (
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={1}>{title}</Text>
                {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
              </View>
              <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
                <Text style={styles.closeText}>✕</Text>
              </Pressable>
            </View>
          ) : null}
          {scroll ? (
            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          ) : (
            <View style={[styles.body, styles.bodyContent]}>{children}</View>
          )}
        </View>
      </View>
    </Modal>
  );
}

interface ActionProps {
  label: string;
  onPress: () => void;
  hint?: string;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
}

export function SheetAction({ label, onPress, hint, primary, danger, disabled }: ActionProps) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.action,
        primary && styles.actionPrimary,
        pressed && styles.actionPressed,
        disabled && styles.actionDisabled,
      ]}
    >
      <Text style={[styles.actionText, primary && styles.actionTextPrimary, danger && styles.actionTextDanger]}>
        {label}
      </Text>
      {hint ? <Text style={[styles.actionHint, primary && styles.actionTextPrimary]}>{hint}</Text> : null}
    </Pressable>
  );
}

/** A row of small buttons (e.g. "Move to"). */
export function ChipRow({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(createStyles);
  return <View style={styles.chipRow}>{children}</View>;
}

export function Chip({ label, onPress, active }: { label: string; onPress: () => void; active?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.actionPressed]}
    >
      <Text style={[styles.chipText, active && styles.actionTextPrimary]}>{label}</Text>
    </Pressable>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(createStyles);
  return <Text style={styles.section}>{children}</Text>;
}

const createStyles = tableStyles((T) => ({
  wrap: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)' },
  panel: {
    width: '100%',
    maxHeight: '88%',
    backgroundColor: T.panel,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderColor: T.line,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: T.line,
  },
  title: { fontFamily: T.fontTitle, color: T.text, fontSize: 17 },
  subtitle: { fontFamily: T.font, color: T.muted, fontSize: 13, marginTop: 2 },
  close: { padding: 4, marginLeft: 8 },
  closeText: { fontFamily: T.font, color: T.muted, fontSize: 18 },
  body: { flexGrow: 0 },
  bodyContent: { padding: 16, gap: 8 },
  action: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: T.raised,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  actionPrimary: { backgroundColor: T.accent },
  actionPressed: { opacity: 0.7 },
  actionDisabled: { opacity: 0.4 },
  actionText: { fontFamily: T.fontMedium, color: T.text, fontSize: 15 },
  actionTextPrimary: { color: T.onAccent },
  actionTextDanger: { color: T.danger },
  actionHint: { fontFamily: T.font, color: T.muted, fontSize: 13 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: T.raised,
    borderWidth: 1,
    borderColor: T.line,
  },
  chipActive: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { fontFamily: T.fontMedium, color: T.text, fontSize: 14 },
  section: { fontFamily: T.fontMedium, color: T.muted, fontSize: 12, letterSpacing: 1, marginTop: 6, textTransform: 'uppercase' },
}));
