/**
 * Virtual table — the sheets the board opens: card menu, zone browser,
 * library tools, tokens, counters, dice and the game log.
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, Share, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import {
  commanderTax,
  customTokenDef,
  locate,
  type CardDef,
  type TableEvent,
  type TableState,
  type ZoneId,
} from '@/game';
import { shownDef } from '@/game/faceDown';
import type { LogLine } from '@/hooks/useGoldfish';

import { castFromHand } from './castFromHand';
import { ManaText } from './ManaText';
import { NotKnownLine } from './NotKnownLine';
import { BoardCard, faceOf } from './BoardCard';
import { chosenSubtitle, permanentStatus } from './playerStatus';
import { hostName, linkHolder, seesFace } from './linked';
import { artable, cachedTokenArt, tokenArtEvent, type FindTokenArt } from './tokenArt';
import { tw } from './words';
import { counterKind, counterLabel, twn } from './stateWords';
import { logWords } from './logWords';
import { copyText } from './gameStateText';
import { tokenArtQuery, tokenFits, type TokenArtResult } from '@/services/tokenArt';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { bothClosed, Chip, ChipRow, SectionLabel, Sheet, SheetAction, tableStyles, useTableColors } from './Sheet';
import { rowWords } from './focusActions';

const SEAT = 0;

/** Where a card may be moved by hand, as chips (the card's menu, and "Fix this card…" on the battlefield). */
export const moveTargets = (isCommander: boolean): MoveTarget[] => [
  { label: tw('zone.hand'), to: 'hand' },
  { label: tw('zone.battlefield'), to: 'battlefield' },
  { label: tw('zone.graveyard'), to: 'graveyard' },
  { label: tw('zone.exile'), to: 'exile' },
  { label: tw('zone.libraryTop'), to: 'library', where: 'top' },
  { label: tw('zone.libraryBottom'), to: 'library', where: 'bottom' },
  ...(isCommander ? [{ label: tw('zone.command'), to: 'command' as ZoneId }] : []),
];

/** May its player pick another picture for this token here? */
export const changesArt = (state: TableState, iid: string): boolean => {
  const card = state.cards[iid];
  return !!card?.isToken && !card.faceDown && !card.copyOf && card.controller === SEAT && artable(shownDef(state, card));
};

/** A zone's name in the app's language. 'phased' (rules engine, 702.26) isn't a real zone: it's on the board, faded. */
export const zoneName = (zone: ZoneId | 'phased'): string => tw(`zone.${zone}`);

type Dispatch = (e: TableEvent | TableEvent[] | null) => boolean;
type MoveTarget = { label: string; to: ZoneId; where?: 'top' | 'bottom' };

function useCardWidth(max: number, share = 0.62) {
  const { width } = useWindowDimensions();
  return Math.min(max, width * share);
}

// ─── Card menu ────────────────────────────────────────────────────────────────

interface CardMenuProps {
  state: TableState;
  iid: string | null;
  commanderDefIds: Set<string>;
  dispatch: Dispatch;
  onClose: () => void;
  onCounters: (iid: string) => void;
  onAttachPick: (iid: string) => void;
  /** Rules engine: what the engine can do with this card (Cast, Activate…), shown first. */
  engineActions?: (iid: string) => { label: string; hint?: string; onPress: () => void; disabled?: string }[];
  /** A token's "Change art…": pick another printed token for this kind of token. */
  onChangeArt?: (defId: string) => void;
  /** Rules engine: who may play this card from where it is, until when ("You may cast it · this turn"). */
  permissionLines?: (iid: string) => string[];
  /** Rules engine: the engine can't run (all of) this card, so the players do it by hand. */
  notKnown?: (iid: string) => boolean;
  /** Rules engine: "Let me play it…" by hand, for a card in exile or a graveyard (anyone's). */
  onLetPlay?: (iid: string) => void;
  /** Rules engine: this phone's player already may play it from where it is. */
  allowedForMe?: (iid: string) => boolean;
  /** Rules engine: "By hand…" (ByHandSheet.tsx): marks, counters in exile, control, effects, a trigger from any zone. */
  onByHand?: (iid: string) => void;
}

export function CardMenu({ state, iid, commanderDefIds, dispatch, onClose, onCounters, onAttachPick, engineActions, onChangeArt, permissionLines, notKnown, onLetPlay, allowedForMe, onByHand }: CardMenuProps) {
  const styles = useThemedStyles(createStyles);
  const width = useCardWidth(300);
  const card = iid ? state.cards[iid] : undefined;
  const loc = iid ? locate(state, iid) : null;
  if (!iid || !card || !loc) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;

  const def = shownDef(state, card);
  const face = faceOf(def, card.faceIndex);
  const zone = loc.zone;
  // Engine on, a permanent: this menu keeps what the rules let it do, a pile of tokens and its picture; every repair is in "Fix this card…" (ByHandSheet.tsx).
  const repairsElsewhere = !!onByHand && (zone === 'battlefield' || (zone as string) === 'phased');
  const isCommander = commanderDefIds.has(card.defId);
  const run = (e: TableEvent | TableEvent[]) => {
    dispatch(e);
    onClose();
  };
  const move = (to: ZoneId, where?: 'top' | 'bottom') => run({ type: 'move', seat: SEAT, iids: [iid], to, where });

  // Being cast: it leaves the hand as the spell resolves; no hand moves or discard until then.
  const casting = zone === 'hand' && castFromHand(state, loc.seat).has(iid);
  const targets = moveTargets(isCommander).filter((t) => t.to !== zone || t.to === 'library');

  const tax = zone === 'command' ? commanderTax(state, SEAT, card.defId) : 0;
  const foreign = zone !== 'battlefield' && card.owner !== SEAT && card.controller !== SEAT;
  const artRow = zone === 'battlefield' && onChangeArt && changesArt(state, iid)
    ? <SheetAction label={tw('tokenArt.changeArt')} hint={tw('tokenArt.changeArtHint')} onPress={() => { onClose(); onChangeArt(card.defId); }} /> : null;
  // An emblem (114) stays in the command zone for the rest of the game: read it, nothing else.
  if (/^Emblem\b/.test(def?.typeLine ?? '')) {
    return (
      <Sheet visible title={face.name} subtitle={tw('sheets.emblemSub')} onClose={onClose}>
        {face.oracleText ? <ManaText style={styles.oracle}>{face.oracleText}</ManaText> : null}
      </Sheet>
    );
  }

  return (
    <Sheet visible title={face.name} subtitle={`${casting ? tw('sr.onStack') : zoneName(zone)}${card.faceDown ? ` · ${tw('card.isFaceDown')}` : ''}${card.isToken ? ` · ${tw('card.isToken')}` : ''}${chosenSubtitle(state, card)}`} onClose={onClose}>
      <View style={styles.preview}>
        <BoardCard def={def} card={card} width={width} large peek />
      </View>
      {face.oracleText && !face.imageNormal ? <ManaText style={styles.oracle}>{face.oracleText}</ManaText> : null}
      {notKnown?.(iid) ? <NotKnownLine /> : null}
      {(permissionLines?.(iid) ?? []).map((line) => <ManaText key={line} style={styles.permission} testID="card-permission">{line}</ManaText>)}

      {(engineActions?.(iid) ?? []).filter((a) => !repairsElsewhere || a.label !== 'Add a missed trigger or ability…').map((a, i) => (
        <SheetAction key={`engine-${i}`} primary={i === 0 && !a.disabled} disabled={!!a.disabled} {...rowWords(a)} onPress={() => { a.onPress(); onClose(); }} />
      ))}

      {/* Engine on: a discard by hand is a repair, so it is here and not beside Cast in the bar. */}
      {zone === 'hand' && engineActions && !casting && !foreign ? <SheetAction danger label={tw('hand.discard')} onPress={() => move('graveyard')} /> : null}

      {(zone as string) === 'phased' && !repairsElsewhere && (
        <SheetAction primary label={tw('card.phaseIn')} hint={tw('sheets.phaseInHint')} onPress={() => run({ type: 'phase', seat: SEAT, iids: [iid], out: false })} />
      )}

      {repairsElsewhere ? artRow : null}
      {zone === 'battlefield' && !repairsElsewhere && (
        <>
          <SheetAction primary label={tw(card.tapped ? 'card.untap' : 'card.tap')} onPress={() => run({ type: 'tap', seat: SEAT, iids: [iid], tapped: !card.tapped })} />
          <SheetAction label={tw('card.counters')} onPress={() => { onClose(); onCounters(iid); }} />
          {/* The engine's own "Turn face up" (with its cost) is above; this one is the free way, and says so. */}
          <SheetAction label={tw(card.faceDown ? (engineActions ? 'card.faceUpFree' : 'card.faceUp') : 'card.faceDown')} hint={card.faceDown && engineActions ? tw('card.faceUpFreeHint') : undefined} onPress={() => run({ type: 'flip', seat: SEAT, iid, faceDown: !card.faceDown })} />
          {def?.faces && def.faces.length > 1 ? (
            <SheetAction label={tw('sheets.transform')} hint={faceOf(def, (card.faceIndex + 1) % def.faces.length).name} onPress={() => run({ type: 'transform', seat: SEAT, iid })} />
          ) : null}
          <SheetAction label={tw('card.copy')} hint={tw('card.isToken')} onPress={() => run({ type: 'copy', seat: SEAT, iid })} />
          {artRow}
          {engineActions ? <SheetAction label={tw('card.phaseOut')} hint={tw('sheets.phaseOutHint')} onPress={() => run({ type: 'phase', seat: SEAT, iids: [iid], out: true })} /> : null}
          {card.attachedTo ? (
            <SheetAction label={tw('card.unattach')} onPress={() => run({ type: 'attach', seat: SEAT, iid, to: null })} />
          ) : (
            <SheetAction label={tw('card.attach')} onPress={() => { onClose(); onAttachPick(iid); }} />
          )}
        </>
      )}

      {casting ? <Text style={styles.oracle}>{tw('sr.onStackHint')}</Text> : null}
      {zone === 'hand' && !casting && (
        <>
          {/* Rules engine on: Cast / Play land (above) follow the rules; this is the hand move that skips them. */}
          {engineActions
            ? <SheetAction label={tw('card.putHand')} hint={/\bLand\b/.test((face.typeLine ?? '').split(' — ')[0]) ? tw('card.putHandLand') : tw('card.putHandHint')} onPress={() => move('battlefield')} />
            : <SheetAction primary label={tw('card.play')} onPress={() => move('battlefield')} />}
          <SheetAction
            label={tw('card.playFaceDown')}
            hint="morph, manifest"
            onPress={() =>
              run([
                { type: 'move', seat: SEAT, iids: [iid], to: 'battlefield' },
                { type: 'flip', seat: SEAT, iid, faceDown: true },
              ])
            }
          />
          <SheetAction
            label={tw('card.exileFaceDown')}
            hint="foretell"
            onPress={() =>
              run([
                { type: 'move', seat: SEAT, iids: [iid], to: 'exile' },
                { type: 'flip', seat: SEAT, iid, faceDown: true },
              ])
            }
          />
        </>
      )}

      {zone === 'command' && (
        engineActions
          ? <SheetAction label={tw('card.putHand')} hint={tw('card.putHandCommand')} onPress={() => move('battlefield')} />
          : <SheetAction primary label={tw('card.cast')} hint={tax > 0 ? tw('card.tax', { n: tax }) : tw('sheets.noTax')} onPress={() => move('battlefield')} />
      )}

      {/* By hand, when a card lets you play this one and the engine doesn't know it (Ragavan-like): the normal cast flow after. */}
      {onLetPlay && (zone === 'exile' || zone === 'graveyard') && !allowedForMe?.(iid) ? (
        <SheetAction label={tw('mayPlay.handMenu')} hint={tw('mayPlay.handMenuHint')} onPress={() => { onClose(); onLetPlay(iid); }} />
      ) : null}

      {/* Time counters on a suspended card, void counters (122.1): counters on your card in exile too. */}
      {zone === 'exile' && !foreign ? <SheetAction label={tw('byHand.countersExile')} hint={tw('byHand.countersExileHint')} onPress={() => { onClose(); onCounters(iid); }} /> : null}
      {onByHand && !repairsElsewhere ? <SheetAction label={tw('byHand.menu')} hint={tw('byHand.menuHint')} onPress={() => { onClose(); onByHand(iid); }} /> : null}

      {/* Another player's card outside the battlefield (in their exile, say): moved by its owner, not from here. */}
      {foreign || casting || repairsElsewhere ? null : (
        <>
          {zone === 'exile' && card.faceDown ? (
            <SheetAction label={tw('card.faceUp')} onPress={() => run({ type: 'flip', seat: SEAT, iid, faceDown: false })} />
          ) : null}

          <SectionLabel>{tw('card.moveTo')}</SectionLabel>
          <ChipRow>
            {targets.map((t) => (
              <Chip key={t.label} label={t.label} onPress={() => move(t.to, t.where)} />
            ))}
          </ChipRow>
        </>
      )}
    </Sheet>
  );
}

// ─── Zone browser (graveyard, exile, library search) ─────────────────────────

interface ZoneBrowserProps {
  state: TableState;
  zone: ZoneId | null;
  dispatch: Dispatch;
  onClose: (movedFromLibrary: boolean) => void;
  commanderDefIds: Set<string>;
  /** Whose zone (default: this phone's seat). Another player's graveyard or exile is read-only. */
  seat?: number;
  /**
   * Rules engine: what the engine can do with a card from here (flashback, unearth, escape, a
   * foretold card, "you may play it" from exile, lands from the graveyard), shown for the picked card.
   */
  engineActions?: (iid: string) => { label: string; hint?: string; onPress: () => void; disabled?: string }[];
  /** Rules engine: who may play a card from here, until when — written under the card. */
  permissionLines?: (iid: string) => string[];
  /** Rules engine: "Let me play it…" by hand. */
  onLetPlay?: (iid: string) => void;
  /** Rules engine: this phone's player may play it (and so may look at it face down, 406.3). */
  allowedForMe?: (iid: string) => boolean;
  /** Rules engine: "By hand…" for the picked card (anyone's: counters in exile, moves, a trigger). */
  onByHand?: (iid: string) => void;
  /** Open a permanent's details (the one a linked card is hidden under or exiled with). */
  onShowCard?: (iid: string) => void;
  /** Show the picked card large, to read it (both sides of a double-faced one). */
  onRead?: (iid: string) => void;
}

export function ZoneBrowser({ state, zone, dispatch, onClose, commanderDefIds, seat = SEAT, engineActions, permissionLines, onLetPlay, allowedForMe, onByHand, onShowCard, onRead }: ZoneBrowserProps) {
  const readOnly = seat !== SEAT;
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);

  useEffect(() => {
    setFilter('');
    setSelected(null);
    setMoved(false);
  }, [zone]);

  const ids = useMemo(() => {
    if (!zone) return [];
    const list = [...(state.players[seat]?.zones[zone] ?? [])];
    // Graveyard and exile: newest first. Library: by name, so the order stays secret.
    if (zone === 'library') {
      list.sort((a, b) =>
        (state.defs[state.cards[a].defId]?.name ?? '').localeCompare(state.defs[state.cards[b].defId]?.name ?? ''),
      );
    } else list.reverse();
    const q = filter.trim().toLowerCase();
    return q ? list.filter((id) => state.defs[state.cards[id].defId]?.name.toLowerCase().includes(q)) : list;
  }, [state, zone, filter, seat]);

  if (!zone) return <Sheet visible={false} onClose={() => onClose(false)}>{null}</Sheet>;

  const columns = width > 700 ? 6 : 4;
  const cardWidth = Math.min(120, (Math.min(width, 640) - 32 - (columns - 1) * 8) / columns);
  const close = () => onClose(moved && zone === 'library');

  const move = (iid: string, to: ZoneId, where?: 'top' | 'bottom') => {
    if (dispatch({ type: 'move', seat: SEAT, iids: [iid], to, where })) {
      setSelected(null);
      if (zone === 'library') setMoved(true);
    }
  };

  const title = zone === 'library' ? tw('zone.search') : readOnly ? tw('zone.theirs', { name: state.players[seat]?.name ?? '', zone: zoneName(zone).toLowerCase() }) : zoneName(zone);
  const allTargets: MoveTarget[] = [
    { label: tw('zone.hand'), to: 'hand' },
    { label: tw('zone.battlefield'), to: 'battlefield' },
    { label: tw('zone.graveyard'), to: 'graveyard' },
    { label: tw('zone.exile'), to: 'exile' },
    { label: tw('zone.libraryTop'), to: 'library', where: 'top' },
    { label: tw('zone.libraryBottom'), to: 'library', where: 'bottom' },
  ];
  const targets = allTargets.filter((t) => t.to !== zone);
  // The engine's actions for the picked card (in another player's zone too: a card you were told you may play).
  const actions = selected && zone !== 'library' ? engineActions?.(selected) ?? [] : [];
  // "You may play it this turn", a chosen name…: what the engine remembers about the picked card.
  const status = selected ? permanentStatus(state, selected).map((s) => [s.name, s.source, s.until].filter(Boolean).join(' · ')) : [];
  const statusRows = status.map((line) => <ManaText key={line} style={styles.empty}>{line}</ManaText>);
  const readable = !!onRead && !!selected && seesFace(state, selected, SEAT);
  const actionRows = [...(readable ? [<SheetAction key="read" label={tw('sc.readIt')} onPress={() => { const at = selected!; onClose(moved && zone === 'library'); onRead!(at); }} />] : []), ...actions.map((a, i) => (
    <SheetAction key={`engine-${i}`} primary={i === 0 && !a.disabled} disabled={!!a.disabled} {...rowWords(a)} onPress={() => { a.onPress(); onClose(false); }} />
  )), ...(onByHand && selected && zone !== 'library' ? [<SheetAction key="by-hand" label={tw('byHand.menu')} hint={tw('byHand.menuHint')} onPress={() => { const at = selected; onClose(false); onByHand(at); }} />] : [])];

  return (
    <Sheet visible title={title} subtitle={`${twn('sheets.cards', state.players[seat]?.zones[zone].length ?? 0)}${readOnly ? ` · ${tw('sheets.readOnly')}` : ''}`} onClose={close} scroll={false}>
      {zone === 'library' || ids.length > 12 ? (
        <TextInput
          value={filter}
          onChangeText={setFilter}
          placeholder={tw('zone.filter')}
          placeholderTextColor={T.muted}
          style={styles.input}
          autoCorrect={false}
        />
      ) : null}
      {ids.length === 0 ? <Text style={styles.empty}>{tw('zone.empty')}</Text> : null}
      <FlatList
        data={ids}
        key={columns}
        numColumns={columns}
        keyExtractor={(id) => id}
        style={styles.grid}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        columnWrapperStyle={columns > 1 ? { gap: 8 } : undefined}
        contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
        renderItem={({ item }) => {
          const c = state.cards[item];
          const isSel = selected === item;
          // (Or a hideaway card under a permanent this phone's player controls, 702.75a.)
          const allowed = !!allowedForMe?.(item) || (readOnly && !!c.faceDown && seesFace(state, item, SEAT));
          const lines = permissionLines?.(item) ?? [];
          const link = linkHolder(state, item);
          return (
            <Pressable onPress={() => setSelected(isSel ? null : item)} accessibilityRole="button" accessibilityLabel={c.faceDown && readOnly && !allowed ? tw('sheets.faceDownCard') : [shownDef(state, c)?.name, ...lines].filter(Boolean).join('. ')}>
              <BoardCard def={shownDef(state, c)} card={c} width={cardWidth} peek={!readOnly || allowed} selected={isSel} />
              {lines.length ? <ManaText style={[styles.permissionTag, { width: cardWidth }]} numberOfLines={2} testID="zone-permission">{lines[0]}</ManaText> : null}
              {link ? (
                <Pressable onPress={onShowCard ? () => { onClose(false); onShowCard(link.host); } : undefined} accessibilityRole="button" testID="zone-link" hitSlop={4}>
                  <Text style={[styles.permissionTag, { width: cardWidth }]} numberOfLines={2}>{link.kind === 'hidden' ? tw('linked.under', { name: hostName(state, link.host, SEAT) }) : tw('status.exiledWith', { name: hostName(state, link.host, SEAT) })} ›</Text>
                </Pressable>
              ) : null}
            </Pressable>
          );
        }}
      />
      {selected && readOnly ? (
        <View style={styles.moveBar}>
          <Text style={styles.moveTitle} numberOfLines={1}>{state.cards[selected].faceDown && !allowedForMe?.(selected) && !seesFace(state, selected, SEAT) ? tw('linked.faceDownCardTitle') : state.defs[state.cards[selected].defId]?.name}</Text>
          {(!state.cards[selected].faceDown || allowedForMe?.(selected) || seesFace(state, selected, SEAT)) && state.defs[state.cards[selected].defId]?.oracleText ? (
            <ManaText style={styles.empty} numberOfLines={6}>{state.defs[state.cards[selected].defId]?.oracleText ?? ''}</ManaText>
          ) : null}
          {statusRows}
          {actionRows}
          {onLetPlay && (zone === 'exile' || zone === 'graveyard') && !allowedForMe?.(selected) ? (
            <SheetAction label={tw('mayPlay.handMenu')} hint={tw('mayPlay.handMenuHint')} onPress={() => { const at = selected; onClose(false); onLetPlay(at); }} />
          ) : null}
        </View>
      ) : selected ? (
        <View style={styles.moveBar}>
          <Text style={styles.moveTitle} numberOfLines={1}>
            {state.defs[state.cards[selected].defId]?.name} →
          </Text>
          {statusRows}
          {actionRows}
          {onLetPlay && (zone === 'exile' || zone === 'graveyard') && !allowedForMe?.(selected) ? (
            <SheetAction label={tw('mayPlay.handMenu')} hint={tw('mayPlay.handMenuHint')} onPress={() => { const at = selected; onClose(false); onLetPlay(at); }} />
          ) : null}
          <ChipRow>
            {targets.map((t) => (
              <Chip key={t.label} label={t.label} onPress={() => move(selected, t.to, t.where)} />
            ))}
            {commanderDefIds.has(state.cards[selected].defId) && zone !== 'command' ? (
              <Chip label={tw('zone.command')} onPress={() => move(selected, 'command')} />
            ) : null}
          </ChipRow>
        </View>
      ) : null}
    </Sheet>
  );
}

// ─── Look at the top N ────────────────────────────────────────────────────────

type LookDest = 'top' | 'bottom' | 'hand' | 'graveyard' | 'exile';
/** `label`: a key of the locale files, read as it is drawn (the language may change after this file loads). */
const LOOK_DESTS: { id: LookDest; label: string }[] = [
  { id: 'top', label: 'sheets.top' },
  { id: 'bottom', label: 'sheets.bottom' },
  { id: 'hand', label: 'zone.hand' },
  { id: 'graveyard', label: 'sheets.grave' },
  { id: 'exile', label: 'zone.exile' },
];

interface LookTopProps {
  state: TableState;
  count: number | null;
  dispatch: Dispatch;
  onClose: () => void;
}

export function LookTop({ state, count, dispatch, onClose }: LookTopProps) {
  const styles = useThemedStyles(createStyles);
  const [rows, setRows] = useState<{ iid: string; dest: LookDest }[]>([]);

  useEffect(() => {
    if (count === null) return;
    setRows(state.players[SEAT].zones.library.slice(0, count).map((iid) => ({ iid, dest: 'top' })));
    // Only when the sheet opens: the library does not change while it is open.
  }, [count]);

  if (count === null) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;

  const setDest = (iid: string, dest: LookDest) =>
    setRows((r) => r.map((row) => (row.iid === iid ? { ...row, dest } : row)));
  const raise = (index: number) =>
    setRows((r) => {
      if (index === 0) return r;
      const next = [...r];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next;
    });

  const done = () => {
    const pick = (d: LookDest) => rows.filter((r) => r.dest === d).map((r) => r.iid);
    const events: TableEvent[] = [];
    const zoneMoves: [LookDest, ZoneId][] = [['hand', 'hand'], ['graveyard', 'graveyard'], ['exile', 'exile']];
    for (const [d, to] of zoneMoves) if (pick(d).length) events.push({ type: 'move', seat: SEAT, iids: pick(d), to });
    if (pick('bottom').length) events.push({ type: 'move', seat: SEAT, iids: pick('bottom'), to: 'library', where: 'bottom' });
    if (pick('top').length) events.push({ type: 'move', seat: SEAT, iids: pick('top'), to: 'library', where: 'top' });
    dispatch(events);
    onClose();
  };

  return (
    <Sheet visible title={twn('sheets.lookTitle', rows.length)} subtitle={tw('sheets.lookSub')} onClose={onClose}>
      {rows.map((row, i) => {
        const c = state.cards[row.iid];
        return (
          <View key={row.iid} style={styles.lookRow}>
            <BoardCard def={shownDef(state, c)} card={c} width={72} peek />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={styles.lookHead}>
                <Text style={styles.lookName} numberOfLines={1}>{state.defs[c.defId]?.name}</Text>
                {i > 0 ? (
                  <Pressable onPress={() => raise(i)} hitSlop={8} accessibilityLabel={tw('sheets.moveUp')}>
                    <Text style={styles.up}>↑</Text>
                  </Pressable>
                ) : null}
              </View>
              <ChipRow>
                {LOOK_DESTS.map((d) => (
                  <Chip key={d.id} label={tw(d.label)} active={row.dest === d.id} onPress={() => setDest(row.iid, d.id)} />
                ))}
              </ChipRow>
            </View>
          </View>
        );
      })}
      <SheetAction primary label={tw('common.done')} onPress={done} />
    </Sheet>
  );
}

// ─── Number prompt (draw N, mill N, look at N) ───────────────────────────────

interface NumberPromptProps {
  prompt: { title: string; initial: number; max: number; onConfirm: (n: number) => void } | null;
  onClose: () => void;
}

export function NumberPrompt({ prompt, onClose }: NumberPromptProps) {
  const styles = useThemedStyles(createStyles);
  const [n, setN] = useState(1);
  useEffect(() => {
    if (prompt) setN(Math.min(prompt.initial, Math.max(prompt.max, 1)));
  }, [prompt]);
  if (!prompt) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const max = Math.max(prompt.max, 1);
  return (
    <Sheet visible title={prompt.title} onClose={onClose}>
      <View style={styles.stepper}>
        <Pressable onPress={() => setN((v) => Math.max(1, v - 1))} style={styles.stepBtn} accessibilityLabel={tw('sheets.oneLess')}>
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <Text style={styles.stepValue}>{n}</Text>
        <Pressable onPress={() => setN((v) => Math.min(max, v + 1))} style={styles.stepBtn} accessibilityLabel={tw('sheets.oneMore')}>
          <Text style={styles.stepText}>+</Text>
        </Pressable>
      </View>
      <ChipRow>
        {[1, 2, 3, 4, 5, 7, 10].filter((v) => v <= max).map((v) => (
          <Chip key={v} label={String(v)} active={v === n} onPress={() => setN(v)} />
        ))}
      </ChipRow>
      <SheetAction primary label={tw('common.ok')} onPress={() => { prompt.onConfirm(n); onClose(); }} />
    </Sheet>
  );
}

// ─── Counters ─────────────────────────────────────────────────────────────────

const PRESET_COUNTERS = ['+1/+1', '-1/-1', 'loyalty', 'charge'];

export function CountersSheet({ state, iid, dispatch, onClose }: { state: TableState; iid: string | null; dispatch: Dispatch; onClose: () => void }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const [custom, setCustom] = useState('');
  const card = iid ? state.cards[iid] : undefined;
  if (!iid || !card) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const kinds = [...new Set([...PRESET_COUNTERS, ...Object.keys(card.counters)])];
  const bump = (kind: string, delta: number) => dispatch({ type: 'counter', seat: SEAT, iid, kind, delta });
  return (
    <Sheet visible title={tw('card.counters')} subtitle={shownDef(state, card)?.name} onClose={onClose}>
      {kinds.map((kind) => (
        <View key={kind} style={styles.counterRow}>
          <Text style={styles.counterName}>{counterLabel(kind)}</Text>
          <Pressable onPress={() => bump(kind, -1)} style={styles.stepBtnSm} disabled={!card.counters[kind]} accessibilityLabel={tw('sheets.removeCounter', { kind: counterKind(kind) })}>
            <Text style={styles.stepText}>−</Text>
          </Pressable>
          <Text style={styles.counterValue}>{card.counters[kind] ?? 0}</Text>
          <Pressable onPress={() => bump(kind, 1)} style={styles.stepBtnSm} accessibilityLabel={tw('sheets.addCounter', { kind: counterKind(kind) })}>
            <Text style={styles.stepText}>+</Text>
          </Pressable>
        </View>
      ))}
      <View style={styles.customRow}>
        <TextInput
          value={custom}
          onChangeText={setCustom}
          placeholder={tw('sheets.otherCounter')}
          placeholderTextColor={T.muted}
          style={[styles.input, { flex: 1 }]}
          autoCapitalize="none"
        />
        <Chip
          label={tw('byHand.add')}
          onPress={() => {
            const kind = custom.trim().toLowerCase();
            if (kind) {
              bump(kind, 1);
              setCustom('');
            }
          }}
        />
      </View>
    </Sheet>
  );
}

// ─── Tokens ───────────────────────────────────────────────────────────────────

export interface TokenResult {
  scryfallId: string;
  name: string;
  typeLine: string | null;
  oracleText: string | null;
  power: string | null;
  toughness: string | null;
  colors: string[];
  imageNormal: string | null;
  imageSmall: string | null;
}

export function tokenDef(t: TokenResult): CardDef {
  return {
    id: `token:${t.scryfallId}`,
    name: t.name,
    typeLine: t.typeLine,
    oracleText: t.oracleText,
    imageNormal: t.imageNormal,
    imageSmall: t.imageSmall,
    faces: null,
    power: t.power,
    toughness: t.toughness,
    colors: t.colors,
  };
}

const COLOR_CHOICES = ['W', 'U', 'B', 'R', 'G'];

interface TokenSheetProps {
  visible: boolean;
  onClose: () => void;
  dispatch: Dispatch;
  searchTokens: (q: string) => Promise<TokenResult[]>;
}

export const TokenSheet = memo(function TokenSheet({ visible, onClose, dispatch, searchTokens }: TokenSheetProps) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const [q, setQ] = useState('');
  const [count, setCount] = useState(1);
  const [results, setResults] = useState<TokenResult[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [name, setName] = useState('');
  const [power, setPower] = useState('');
  const [toughness, setToughness] = useState('');
  const [colors, setColors] = useState<string[]>([]);

  useEffect(() => {
    if (!visible) return;
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      setStatus('idle');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    const timer = setTimeout(() => {
      searchTokens(term)
        .then((r) => {
          if (!cancelled) {
            setResults(r);
            setStatus('idle');
          }
        })
        .catch(() => {
          if (!cancelled) setStatus('error');
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, visible, searchTokens]);

  const create = (def: CardDef) => {
    dispatch({ type: 'token_create', seat: SEAT, def, count });
    onClose();
  };

  const tileWidth = Math.min(110, (Math.min(width, 640) - 32 - 3 * 8) / 4);

  return (
    <Sheet visible={visible} title={tw('sheets.createToken')} onClose={onClose}>
      <SectionLabel>{tw('sheets.howMany')}</SectionLabel>
      <ChipRow>
        {[1, 2, 3, 4, 5, 10].map((n) => (
          <Chip key={n} label={`×${n}`} active={n === count} onPress={() => setCount(n)} />
        ))}
      </ChipRow>

      <SectionLabel>{tw('sheets.findToken')}</SectionLabel>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Soldier, Treasure, Zombie…"
        placeholderTextColor={T.muted}
        style={styles.input}
        autoCorrect={false}
      />
      {status === 'loading' ? <Text style={styles.empty}>{tw('tokenArt.searching')}</Text> : null}
      {status === 'error' ? <Text style={styles.empty}>{tw('sheets.tokenError')}</Text> : null}
      <View style={styles.tokenGrid}>
        {results.map((t) => (
          <Pressable key={t.scryfallId} onPress={() => create(tokenDef(t))} style={{ width: tileWidth }} accessibilityRole="button" accessibilityLabel={`${t.name} ${t.power ?? ''}/${t.toughness ?? ''}`}>
            <BoardCard def={tokenDef(t)} width={tileWidth} />
            <Text style={styles.tokenLabel} numberOfLines={2}>
              {t.name}
              {t.power ? ` ${t.power}/${t.toughness}` : ''}
            </Text>
          </Pressable>
        ))}
      </View>

      <SectionLabel>{tw('sheets.makeOne')}</SectionLabel>
      <TextInput value={name} onChangeText={setName} placeholder={tw('sheets.name')} placeholderTextColor={T.muted} style={styles.input} />
      <View style={styles.customRow}>
        <TextInput value={power} onChangeText={setPower} placeholder={tw('sheets.power')} placeholderTextColor={T.muted} style={[styles.input, { flex: 1 }]} keyboardType="numbers-and-punctuation" />
        <TextInput value={toughness} onChangeText={setToughness} placeholder={tw('sheets.toughness')} placeholderTextColor={T.muted} style={[styles.input, { flex: 1 }]} keyboardType="numbers-and-punctuation" />
      </View>
      <ChipRow>
        {COLOR_CHOICES.map((c) => (
          <Chip key={c} label={c} active={colors.includes(c)} onPress={() => setColors((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]))} />
        ))}
      </ChipRow>
      <SheetAction
        label={tw('sheets.create')}
        disabled={!name.trim()}
        onPress={() => create(customTokenDef({ name, power: power || null, toughness: toughness || null, colors }))}
      />
    </Sheet>
  );
}, bothClosed);

// ─── Token art ────────────────────────────────────────────────────────────────

/**
 * "Change art…" on a token: the printed tokens with its name, the ones that fit (the card that made it links
 * to them, or same size and colours) first. A tap on one chooses it and closes, no button to confirm (the owner's
 * report of 2026-12-28); it shows on every token of this kind at the table.
 */
export function TokenArtSheet({ state, defId, dispatch, find, onPlain, onKeep, onClose }: {
  state: TableState;
  defId: string | null;
  dispatch: Dispatch;
  find: FindTokenArt | undefined;
  onPlain: (defId: string) => void;
  /** The choice, to remember with this deck (tokenArtMemory.ts); null: back to what the app finds by itself. */
  onKeep?: (defId: string, art: { imageNormal: string | null; imageSmall: string | null } | null) => void;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const def = defId ? state.defs[defId] : undefined;
  const [result, setResult] = useState<TokenArtResult | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  /** Chosen since it opened: a second tap, before it is gone, does nothing. */
  const done = useRef(false);
  useEffect(() => { done.current = false; }, [defId]);
  const key = def ? JSON.stringify(tokenArtQuery(def)) : '';
  useEffect(() => {
    if (!def || !find) return;
    let cancelled = false;
    setResult(null);
    setStatus('loading');
    cachedTokenArt(find, { ...tokenArtQuery(def), choices: true })
      .then((r) => { if (!cancelled) { setResult(r); setStatus('idle'); } })
      .catch(() => { if (!cancelled) setStatus('error'); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, find]);
  if (!def || !defId) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const q = tokenArtQuery(def);
  // Three across: big enough to judge the art.
  const tileWidth = Math.min(150, Math.floor((Math.min(width, 640) - 32 - 2 * 12 - 4) / 3));
  const choices = result?.choices ?? [];
  const use = (print: { imageNormal: string | null; imageSmall: string | null } | null, remember: boolean) => {
    if (done.current) return;
    done.current = true;
    if (!print) onPlain(defId);
    // The one in use: remembered with the deck, but there is nothing to tell the table.
    if ((print?.imageNormal ?? null) !== (def.imageNormal ?? null)) dispatch(tokenArtEvent(SEAT, defId, print));
    onKeep?.(defId, remember ? { imageNormal: print?.imageNormal ?? null, imageSmall: print?.imageSmall ?? null } : null);
    onClose();
  };
  return (
    <Sheet visible title={def.name} subtitle={tw(onKeep ? 'tokenArt.subtitleKept' : 'tokenArt.subtitle', { name: def.name })} onClose={onClose}>
      {status === 'loading' ? <Text style={styles.empty}>{tw('tokenArt.searching')}</Text> : null}
      {status === 'error' ? <Text style={styles.empty}>{tw('tokenArt.error')}</Text> : null}
      {status === 'idle' && result && !choices.length ? <Text style={styles.empty}>{tw('tokenArt.none')}</Text> : null}
      <View style={styles.tokenGrid} accessibilityRole="radiogroup">
        {choices.map((t) => {
          const fits = tokenFits(q, t, true);
          const current = t.imageNormal === def.imageNormal;
          return (
            <Pressable key={t.scryfallId} onPress={() => use(t, true)} style={{ width: tileWidth }} accessibilityRole="radio" accessibilityState={{ checked: current }} accessibilityLabel={`${t.name} ${t.power ?? ''}/${t.toughness ?? ''}`} testID="token-art-tile">
              <BoardCard def={tokenDef(t)} width={tileWidth} />
              <View style={[styles.tokenRule, current && styles.tokenRuleOn]} />
              <Text style={styles.tokenLabel} numberOfLines={2}>
                {t.power ? `${t.power}/${t.toughness}` : t.name}
                {fits ? '' : ` · ${tw('tokenArt.other')}`}
              </Text>
              {current ? <Text style={styles.tokenInUse}>{tw('tokenArt.inUse')}</Text> : null}
            </Pressable>
          );
        })}
        {choices.length ? (
          <Pressable onPress={() => use(null, true)} style={{ width: tileWidth }} accessibilityRole="radio" accessibilityState={{ checked: !def.imageNormal }} accessibilityLabel={tw('tokenArt.plain')} testID="token-art-plain">
            <View style={[styles.tokenPlain, { width: tileWidth, height: tileWidth * 1.4 }]}><Text style={styles.tokenPlainName}>{def.name}</Text>{def.power ? <Text style={styles.tokenPlainName}>{`${def.power}/${def.toughness}`}</Text> : null}</View>
            <View style={[styles.tokenRule, !def.imageNormal && styles.tokenRuleOn]} />
            <Text style={styles.tokenLabel}>{tw('tokenArt.plain')}</Text>
            <Text style={!def.imageNormal ? styles.tokenInUse : styles.tokenQuiet}>{!def.imageNormal ? tw('tokenArt.inUse') : tw('tokenArt.plainHint')}</Text>
          </Pressable>
        ) : null}
      </View>
      {onKeep && result?.best && result.best.imageNormal !== def.imageNormal ? (
        <Pressable onPress={() => use(result.best, false)} accessibilityRole="button" style={({ pressed }) => [styles.tokenDefault, pressed && { opacity: 0.6 }]} testID="token-art-default">
          <Text style={styles.tokenQuiet}>{tw('tokenArt.default')}</Text>
        </Pressable>
      ) : null}
    </Sheet>
  );
}

// ─── Dice ─────────────────────────────────────────────────────────────────────

export const DiceSheet = memo(function DiceSheet({ visible, last, onRoll, onClose }: { visible: boolean; last: string | null; onRoll: (sides: number) => void; onClose: () => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Sheet visible={visible} title={tw('sheets.dice')} onClose={onClose}>
      {last ? <Text style={styles.diceResult}>{last === 'Heads' ? tw('sheets.heads') : last === 'Tails' ? tw('sheets.tails') : last}</Text> : null}
      <ChipRow>
        <Chip label={tw('sheets.coin')} onPress={() => onRoll(2)} />
        {[4, 6, 8, 10, 12, 20].map((s) => (
          <Chip key={s} label={`d${s}`} onPress={() => onRoll(s)} />
        ))}
      </ChipRow>
    </Sheet>
  );
}, bothClosed);

// ─── Log ──────────────────────────────────────────────────────────────────────

export const LogSheet = memo(function LogSheet({ visible, log, from, onAll, onCombat, onClose, copyState, revealLine, onRevealLine, onFlag }: { visible: boolean; log: LogLine[]; /** Only the lines from this turn on, until `onAll`. */ from?: number; onAll?: () => void; /** The last combat's rows, while there are some. */ onCombat?: () => void; onClose: () => void; /** The game's exact position as text ("Copy game state"). */ copyState?: () => string;
  /** The line of the reveal that is still current (reveals.tsx): a tap shows its cards again. */
  revealLine?: (line: LogLine) => boolean; onRevealLine?: () => void;
  /** A long press on a line: "this was wrong" about it (ReportSheet.tsx). */
  onFlag?: (line: LogLine) => void }) {
  const styles = useThemedStyles(createStyles);
  const lines = useMemo(() => log.filter((l) => from === undefined || l.turn >= from).reverse(), [log, from]);
  const [copied, setCopied] = useState<string | null>(null);
  const onCopy = async () => {
    if (!copyState) return;
    const text = copyState();
    if (await copyText(text)) { setCopied(tw('log.copied')); return; }
    try {
      await Share.share({ message: text });
      setCopied(null);
    } catch {
      setCopied(tw('log.copyFailed'));
    }
  };
  return (
    <Sheet visible={visible} title={tw('menu.log')} subtitle={tw('log.count', { n: lines.length })} onClose={onClose} scroll={false}>
      {onCombat ? <SheetAction label={tw('recap.combat')} onPress={onCombat} /> : null}
      {from !== undefined && onAll ? <SheetAction label={tw('recap.whole')} onPress={onAll} /> : null}
      {copyState ? <SheetAction label={tw('log.copy')} hint={copied ?? tw('log.copyHint')} onPress={onCopy} /> : null}
      <FlatList
        data={lines}
        keyExtractor={(l, i) => `${l.seq}-${i}`}
        style={styles.grid}
        renderItem={({ item }) => (onRevealLine && revealLine?.(item) ? (
          <Pressable onPress={onRevealLine} onLongPress={onFlag ? () => onFlag(item) : undefined} delayLongPress={450} accessibilityRole="button" accessibilityLabel={`${logWords(item.text)}. ${tw('reveal.open')}`} style={styles.logRow} testID="log-reveal">
            <Text style={styles.logTurn}>{item.turn > 0 ? `T${item.turn}` : '—'}</Text>
            <ManaText style={[styles.logText, styles.logLink]}>{logWords(item.text)}</ManaText>
          </Pressable>
        ) : onFlag ? (
          <Pressable onLongPress={() => onFlag(item)} delayLongPress={450} accessibilityLabel={logWords(item.text)} accessibilityHint={tw('report.flagLine')} style={({ pressed }) => [styles.logRow, pressed && styles.logHeld]} testID="log-line">
            <Text style={styles.logTurn}>{item.turn > 0 ? `T${item.turn}` : '—'}</Text>
            <ManaText style={styles.logText}>{logWords(item.text)}</ManaText>
          </Pressable>
        ) : (
          <View style={styles.logRow}>
            <Text style={styles.logTurn}>{item.turn > 0 ? `T${item.turn}` : '—'}</Text>
            <ManaText style={styles.logText}>{logWords(item.text)}</ManaText>
          </View>
        ))}
      />
    </Sheet>
  );
}, bothClosed);

const createStyles = tableStyles((T) => ({
  preview: { alignItems: 'center', marginBottom: 4 },
  oracle: { fontFamily: T.font, color: T.text, fontSize: 14, lineHeight: 20 },
  permission: { fontFamily: T.fontMedium, color: T.accent, fontSize: 13, marginBottom: 6 },
  permissionTag: { fontFamily: T.fontMedium, color: T.accent, fontSize: 10, marginTop: 2 },
  input: {
    fontFamily: T.font,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: T.line,
    backgroundColor: T.bg,
    color: T.text,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  empty: { fontFamily: T.font, color: T.muted, fontSize: 14, paddingVertical: 6 },
  grid: { maxHeight: 460 },
  moveBar: { borderTopWidth: 1, borderTopColor: T.line, paddingTop: 10, gap: 8 },
  moveTitle: { fontFamily: T.fontMedium, color: T.text, fontSize: 15 },
  lookRow: { flexDirection: 'row', gap: 12, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: T.line },
  lookHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lookName: { fontFamily: T.fontMedium, color: T.text, fontSize: 15, flex: 1 },
  up: { fontFamily: T.fontMedium, color: T.accent, fontSize: 22, paddingHorizontal: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, paddingVertical: 8 },
  stepBtn: { width: 56, height: 56, borderRadius: 28, backgroundColor: T.raised, alignItems: 'center', justifyContent: 'center' },
  stepBtnSm: { width: 40, height: 40, borderRadius: 20, backgroundColor: T.raised, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontFamily: T.fontMedium, color: T.text, fontSize: 24 },
  stepValue: { fontFamily: T.fontNumber, color: T.text, fontSize: 40, minWidth: 60, textAlign: 'center' },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  counterName: { fontFamily: T.font, color: T.text, fontSize: 15, flex: 1 },
  counterValue: { fontFamily: T.fontMedium, color: T.text, fontSize: 18, minWidth: 28, textAlign: 'center' },
  customRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  tokenGrid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 14 },
  // (The one in use: a fine gold line under it, not a box.)
  tokenRule: { height: 1, marginTop: 5, backgroundColor: 'transparent' },
  tokenRuleOn: { backgroundColor: T.accent },
  tokenInUse: { fontFamily: T.font, color: T.accent, fontSize: 11 },
  tokenQuiet: { fontFamily: T.font, color: T.muted, fontSize: 12 },
  tokenPlain: { borderRadius: 6, backgroundColor: T.raised, alignItems: 'center', justifyContent: 'center', gap: 4 },
  tokenPlainName: { fontFamily: T.fontTitle, color: T.text, fontSize: 13, textAlign: 'center' },
  tokenDefault: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  tokenLabel: { fontFamily: T.font, color: T.text, fontSize: 12, marginTop: 4 },
  diceResult: { fontFamily: T.fontNumber, color: T.accent, fontSize: 28, textAlign: 'center', paddingVertical: 8 },
  logRow: { flexDirection: 'row', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: T.line },
  logTurn: { fontFamily: T.font, color: T.muted, fontSize: 13, width: 30 },
  logText: { fontFamily: T.font, color: T.text, fontSize: 14, flex: 1 },
  logLink: { color: T.accent, textDecorationLine: 'underline' as const },
  logHeld: { backgroundColor: T.raised },
}));
