/**
 * "You may cast Rock · Ana's exile · this turn": a card an effect lets you play sits in another player's exile (or a
 * graveyard), where nobody looks. The card also sits in its own group beside the hand (HandFan `others`); this bar
 * says so with the hand closed, and a tap opens the hand with that card lifted (its Cast in the bottom bar). In the
 * layout's flow, never over the table or the buttons.
 */
import { useMemo } from 'react';
import { Pressable, Text } from 'react-native';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { ManaText } from './ManaText';
import { playableElsewhere, termsText, untilText, whereText, type Elsewhere } from './mayPlay';
import { Sheet, SheetAction } from './Sheet';
import { tw } from './words';

const SEAT = 0;

export function useElsewhere(state: TableState, rules: RulesControls | null): Elsewhere[] {
  const behaviourOf = rules?.catalog.behaviourOf;
  return useMemo(() => (behaviourOf ? playableElsewhere(state, SEAT, behaviourOf) : []), [state, behaviourOf]);
}

export function MayPlayBar({ state, items, onOpen, onList, atTop }: { state: TableState; items: Elsewhere[]; onOpen: (iid: string) => void; onList: () => void; atTop?: boolean }) {
  const styles = useThemedStyles(createStyles);
  if (!items.length) return null;
  const one = items.length === 1 ? items[0] : null;
  const name = one ? shownDef(state, state.cards[one.iid])?.name ?? tw('status.aCard') : '';
  const title = one ? tw(one.mode === 'play' ? 'mayPlay.one_play' : 'mayPlay.one_cast', { name }) : tw('mayPlay.many', { n: items.length });
  const sub = one ? [whereText(state, one, SEAT), untilText(state, one, SEAT), termsText(one)].filter(Boolean).join(' · ') : [...new Set(items.map((e) => whereText(state, e, SEAT)))].join(' · ');
  return (
    <Pressable
      style={({ pressed }) => [styles.bar, atTop && styles.barTop, pressed && styles.pressed]}
      onPress={() => (one ? onOpen(one.iid) : onList())}
      testID="may-play-bar"
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
    >
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
      <ManaText style={styles.sub} numberOfLines={1}>{sub}</ManaText>
    </Pressable>
  );
}

/**
 * By hand: exile the top card of a player's library (any player's, yours too) and say whether, and how long, you may
 * play it. For Ragavan-like cards the engine doesn't know; the card is then cast or played with the normal flow.
 */
export function ExileTopSheet({ state, rules, from, onClose }: { state: TableState; rules: RulesControls; from: number | null; onClose: () => void }) {
  const who = from === null ? null : state.players[from];
  if (!who) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const go = (a: { faceDown?: boolean; let?: 'end_of_turn' | 'until_end_of_your_next_turn' | 'permanent'; mode?: 'play' | 'cast' }) => {
    rules.act({ kind: 'exile_top', seat: SEAT, from: who.seat, ...a });
    onClose();
  };
  const empty = who.zones.library.length === 0;
  const opts: { label: string; hint?: string; a: Parameters<typeof go>[0] }[] = [
    { label: `${tw('mayPlay.faceUp')} · ${tw('mayPlay.letCast')} · ${tw('mayPlay.grantTurn').toLowerCase()}`, hint: 'Ragavan, Grenzo', a: { let: 'end_of_turn', mode: 'cast' } },
    { label: `${tw('mayPlay.faceUp')} · ${tw('mayPlay.letPlay')} · ${tw('mayPlay.grantTurn').toLowerCase()}`, a: { let: 'end_of_turn', mode: 'play' } },
    { label: `${tw('mayPlay.faceUp')} · ${tw('mayPlay.letPlay')} · ${tw('mayPlay.grantNext').toLowerCase()}`, a: { let: 'until_end_of_your_next_turn', mode: 'play' } },
    { label: `${tw('mayPlay.faceUp')} · ${tw('mayPlay.letPlay')} · ${tw('mayPlay.grantStay').toLowerCase()}`, a: { let: 'permanent', mode: 'play' } },
    { label: `${tw('mayPlay.faceDown')} · ${tw('mayPlay.letPlay')} · ${tw('mayPlay.grantStay').toLowerCase()}`, hint: 'Gonti', a: { faceDown: true, let: 'permanent', mode: 'play' } },
    { label: `${tw('mayPlay.faceUp')} · ${tw('mayPlay.noLet')}`, a: {} },
  ];
  return (
    <Sheet visible title={who.seat === SEAT ? tw('mayPlay.exileTopMine') : tw('mayPlay.exileTopOf', { name: who.name })} subtitle={tw('mayPlay.exileTopHint')} onClose={onClose}>
      {opts.map((o, i) => <SheetAction key={i} primary={i === 0 && !empty} disabled={empty} label={o.label} hint={o.hint} onPress={() => go(o.a)} />)}
    </Sheet>
  );
}

/** By hand: "let me play this card" — a card in any player's exile or graveyard, for this long. */
export function LetPlaySheet({ state, rules, iid, onClose }: { state: TableState; rules: RulesControls; iid: string | null; onClose: () => void }) {
  const c = iid ? state.cards[iid] : undefined;
  if (!iid || !c) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const name = shownDef(state, c)?.name ?? tw('status.aCard');
  const go = (mode: 'play' | 'cast', until: 'end_of_turn' | 'until_end_of_your_next_turn' | 'permanent') => { rules.act({ kind: 'let_play', seat: SEAT, iid, mode, until }); onClose(); };
  return (
    <Sheet visible title={name} subtitle={tw('mayPlay.howLong')} onClose={onClose}>
      <SheetAction primary label={`${tw('mayPlay.castIt')} · ${tw('mayPlay.grantTurn').toLowerCase()}`} onPress={() => go('cast', 'end_of_turn')} />
      <SheetAction label={`${tw('mayPlay.playIt')} · ${tw('mayPlay.grantTurn').toLowerCase()}`} onPress={() => go('play', 'end_of_turn')} />
      <SheetAction label={`${tw('mayPlay.playIt')} · ${tw('mayPlay.grantNext').toLowerCase()}`} onPress={() => go('play', 'until_end_of_your_next_turn')} />
      <SheetAction label={`${tw('mayPlay.playIt')} · ${tw('mayPlay.grantStay').toLowerCase()}`} onPress={() => go('play', 'permanent')} />
    </Sheet>
  );
}

const createStyles = (t: AppTheme) => ({
  bar: { marginHorizontal: 8, marginBottom: 6, minHeight: 44, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, justifyContent: 'center' as const, backgroundColor: t.colors.background.surface, borderWidth: 2, borderColor: t.colors.accent.primary },
  barTop: { marginTop: 6, marginBottom: 0 },
  title: { color: t.colors.accent.primary, fontSize: 14, fontWeight: '700' as const },
  sub: { color: t.colors.text.secondary, fontSize: 12 },
  pressed: { opacity: 0.7 },
});
