/**
 * Room for the keyboard in the table's sheets (Sheet.tsx, and the Panel of RulesPanel.tsx). A Modal is its own window, so
 * nothing around it moves it out of the keyboard's way: the sheet stands on the keyboard while it is up, its scrolling
 * part brings the box being typed in near its top (with the button after it), and the keyboard goes away by a tap
 * outside the box or by dragging the content, never by closing the sheet.
 */
import { type ReactNode, useCallback, useEffect, useRef } from 'react';
import { Keyboard, KeyboardAvoidingView, ScrollView, type StyleProp, TextInput, type View, type ViewStyle } from 'react-native';

/** The whole window of a sheet: what stands at its bottom stands on the keyboard while that is up. */
export function KeyboardRoom({ style, children }: { style: StyleProp<ViewStyle>; children: ReactNode }) {
  return <KeyboardAvoidingView behavior="padding" style={style} testID="keyboard-room">{children}</KeyboardAvoidingView>;
}

/** A tap beside the sheet: the first one only puts the keyboard away (what was typed stays), else it closes the sheet. */
export const outsideTap = (onClose: () => void) => () => { if (Keyboard.isVisible()) Keyboard.dismiss(); else onClose(); };

/** For the sheet itself: a tap on its title or an empty spot puts the keyboard away. Buttons and boxes take their own taps. */
export const emptyTap = {
  onStartShouldSetResponder: () => Keyboard.isVisible(),
  onResponderRelease: () => Keyboard.dismiss(),
};

/** Points kept above the box being typed in. */
const ABOVE = 8;

/** Where to scroll so the box at `y` is near the top, as far as the content goes. */
export const scrollFor = (y: number, content: number, room: number) => Math.max(0, Math.min(y - ABOVE, content - room));

/** The scrolling part of a sheet. */
export function KeyboardScroll({ style, contentContainerStyle, children }: { style?: StyleProp<ViewStyle>; contentContainerStyle?: StyleProp<ViewStyle>; children: ReactNode }) {
  const scroll = useRef<ScrollView>(null);
  const inner = useRef<View>(null);
  const size = useRef({ content: 0, room: 0 });
  /** Where this scrolled to by itself, until the player drags it. */
  const at = useRef<number | null>(null);

  const settle = useCallback(() => {
    const go = (y: number) => { at.current = y; scroll.current?.scrollTo({ y, animated: false }); };
    const { content, room } = size.current;
    const box = TextInput.State.currentlyFocusedInput();
    if (box && inner.current) {
      // (A box of something else than this sheet isn't inside: nothing is measured.)
      box.measureLayout(inner.current, (_x, y) => go(scrollFor(y, content, room)), () => {});
    } else if (at.current !== null && at.current > Math.max(0, content - room)) {
      // The keyboard went and the sheet is tall again: no empty space under the content.
      go(Math.max(0, content - room));
    }
  }, []);

  // Also when the height didn't change: a short sheet that only moved up, or another box of the same sheet.
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', settle);
    return () => shown.remove();
  }, [settle]);

  return (
    <ScrollView
      ref={scroll}
      innerViewRef={inner as React.RefObject<View>}
      style={style}
      contentContainerStyle={contentContainerStyle}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onLayout={(e) => { size.current.room = e.nativeEvent.layout.height; settle(); }}
      onContentSizeChange={(_w, h) => { size.current.content = h; settle(); }}
      onScrollBeginDrag={() => { at.current = null; }}
      testID="sheet-scroll"
    >
      {children}
    </ScrollView>
  );
}
