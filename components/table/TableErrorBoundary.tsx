/**
 * Around the virtual table: an error thrown while drawing it shows a way out instead of a frozen
 * or blank screen. "Back to the table" draws it again (a solo game comes back from its save);
 * "Leave the table" closes it.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@/hooks/useThemedStyles';

import { tableStyles } from './Sheet';

interface Props {
  children: ReactNode;
  onExit: () => void;
  /** Before drawing the table again (e.g. bump a key so it remounts). */
  onReset?: () => void;
}

interface State { error: Error | null }

export class TableErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('[table] crashed', error.message, info.componentStack?.slice(0, 400));
  }

  private reset = () => {
    this.props.onReset?.();
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <Crashed message={error.message} onReset={this.reset} onExit={this.props.onExit} />;
  }
}

function Crashed({ message, onReset, onExit }: { message: string; onReset: () => void; onExit: () => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.center} accessibilityRole="alert">
      <Text style={styles.title}>The table hit a problem</Text>
      <Text style={styles.muted}>Go back to the game, or leave the table.</Text>
      <Text style={styles.detail} numberOfLines={3}>{message}</Text>
      <Pressable onPress={onReset} accessibilityRole="button" style={[styles.button, styles.primary]}>
        <Text style={[styles.buttonText, styles.primaryText]}>Back to the table</Text>
      </Pressable>
      <Pressable onPress={onExit} accessibilityRole="button" style={styles.button}>
        <Text style={styles.buttonText}>Leave the table</Text>
      </Pressable>
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  center: { flex: 1, backgroundColor: T.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 12 },
  title: { fontFamily: T.fontTitle, color: T.text, fontSize: 20, textAlign: 'center' },
  muted: { fontFamily: T.font, color: T.muted, fontSize: 15, textAlign: 'center', maxWidth: 420 },
  detail: { fontFamily: T.font, color: T.muted, fontSize: 12, textAlign: 'center', maxWidth: 420, opacity: 0.8 },
  button: { minHeight: 46, paddingHorizontal: 20, borderRadius: 8, justifyContent: 'center', backgroundColor: T.raised, minWidth: 220, alignItems: 'center' },
  primary: { backgroundColor: T.accent },
  buttonText: { fontFamily: T.fontMedium, color: T.text, fontSize: 15 },
  primaryText: { color: T.onAccent },
}));
