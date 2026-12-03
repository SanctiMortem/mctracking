/**
 * Virtual table — a plain bottom sheet for card menus, zone browsers and
 * prompts. No blur; a dark scrim and a panel.
 */
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const T = {
  bg: '#1c1102',
  panel: '#2a2010',
  raised: '#342814',
  line: '#4a3a22',
  text: '#ede0d4',
  muted: '#a08c7c',
  accent: '#eebf73',
  onAccent: '#1c0f00',
  danger: '#e0775c',
};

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
  return <View style={styles.chipRow}>{children}</View>;
}

export function Chip({ label, onPress, active }: { label: string; onPress: () => void; active?: boolean }) {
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
  return <Text style={styles.section}>{children}</Text>;
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(10,6,0,0.7)' },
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
  title: { color: T.text, fontSize: 17, fontWeight: '700' },
  subtitle: { color: T.muted, fontSize: 13, marginTop: 2 },
  close: { padding: 4, marginLeft: 8 },
  closeText: { color: T.muted, fontSize: 18 },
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
  actionText: { color: T.text, fontSize: 15, fontWeight: '600' },
  actionTextPrimary: { color: T.onAccent },
  actionTextDanger: { color: T.danger },
  actionHint: { color: T.muted, fontSize: 13 },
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
  chipText: { color: T.text, fontSize: 14, fontWeight: '600' },
  section: { color: T.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1, marginTop: 6, textTransform: 'uppercase' },
});
