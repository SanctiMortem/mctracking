/**
 * Virtual table — one card as drawn on the board. Visual only; gestures live
 * in DraggableCard. Flat on purpose: no shadows, blurs or running
 * animations (docs/VIRTUAL_TABLE_PLAN.md §3.7).
 */
import { memo, useState } from 'react';
import { Feather } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { CardDef, CardInstance } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { CardPicture } from './CardPicture';
import { counterIcons, isManaGlyph, MANA_FONT, type KeywordIcon, type TypeChip } from './cardIcons';
import { HitFloat, useCombatLook, useHit } from './combatLook';
import { MANA_GLYPHS } from './manaGlyphs';
import { ManaText } from './ManaText';
import { cardPt, ptSaid, ptText, ptTone } from './pt';
import { tableStyles } from './Sheet';
import { halvesOf, layoutOf, type Half } from '@/rules/engine/halves';
import { tw } from './words';

export const CARD_RATIO = 680 / 488;

/** The other side of a double-faced card, to read it: null for a card with one side, or whose two halves share one picture (an adventure, a split card, a Room). */
export function otherSide(def: CardDef | undefined, faceIndex: number): number | null {
  if (!def?.faces || def.faces.length < 2) return null;
  const other = (faceIndex + 1) % def.faces.length;
  const at = (k: number) => def.faces![k]?.imageNormal ?? null;
  if (at(other) && at(faceIndex)) return at(other) !== at(faceIndex) ? other : null;
  return def.imageNormal || def.imageSmall ? null : other;
}

/** "{2}{G/W}" in the letters of the mana font, a space between symbols. */
const costGlyphs = (cost: string) => [...cost.matchAll(/\{([^}]+)\}/g)].map((m) => m[1].split('/').map((k) => MANA_GLYPHS[k.toLowerCase()] ?? k).join('')).join(' ');

export function faceOf(def: CardDef | undefined, faceIndex: number) {
  const face = def?.faces?.[faceIndex];
  return {
    name: face?.name ?? def?.name ?? '?',
    typeLine: face?.typeLine ?? def?.typeLine ?? null,
    oracleText: face?.oracleText ?? def?.oracleText ?? null,
    // (A back face without a cost of its own has none: not the front's.)
    manaCost: face?.manaCost ?? (faceIndex ? null : def?.manaCost) ?? null,
    imageNormal: face?.imageNormal ?? def?.imageNormal ?? null,
    imageSmall: face?.imageSmall ?? def?.imageSmall ?? null,
  };
}

export const CardBack = memo(function CardBack({ width }: { width: number }) {
  const styles = useThemedStyles(createStyles);
  const height = width * CARD_RATIO;
  return (
    <View style={[styles.back, { width, height, borderRadius: width * 0.06 }]}>
      <View style={[styles.backInner, { borderRadius: width * 0.04 }]}>
        <Text style={[styles.backGlyph, { fontSize: Math.max(8, width * 0.28) }]}>◆</Text>
      </View>
    </View>
  );
});

interface Props {
  def: CardDef | undefined;
  card?: CardInstance;
  width: number;
  /** Use the large image (inspecting a card). */
  large?: boolean;
  /** Read nearly full screen (CardPeek): the largest image, over the one that is here. */
  full?: boolean;
  /**
   * Battlefield zoomed in: the large image too (over the small one when that
   * is here, so the card never goes blank while the large one arrives).
   */
  sharp?: boolean;
  /** Show the card's face even when it is face down (its owner looking). */
  peek?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  /** The creature's current power/toughness (one total): coloured up / down against the printed values. */
  pt?: { power: number; toughness: number; tone: 'up' | 'down' | 'mixed' | 'same'; damage: number } | null;
  /** In combat (rules engine): attackers framed in red with whom they attack; blockers with what they block. */
  combat?: { role: 'attacker' | 'blocker'; label: string; /** A pile's words: one bit per attacker, so more lines. */ pile?: boolean; /** Two or three signs, not words: drawn larger. */ big?: boolean } | null;
  /** Summoning sick (302.6): it can't attack or use {T} abilities yet. A small mark, not a counter. 'fresh': it entered
   * this turn and isn't sick (shown while a card cares, Goro-Goro and Satoru). */
  sick?: boolean | 'sick' | 'fresh';
  /** Its keywords as small icons (rules engine), temporary ones included. */
  keywords?: KeywordIcon[];
  /** Types an effect gave it ("Bear" from Beorn), as chips across the top. */
  types?: TypeChip[];
  /**
   * A Room on the battlefield (709.5): cover each locked door's half with a big red lock. Large
   * (inspecting it), the lock is tappable to look at that door.
   */
  doors?: boolean;
  /** Badges drawn this much bigger: the table is zoomed out (badgeScale.ts). */
  badge?: number;
}

/**
 * Whether a card is drawn as it was: every message makes new objects that say the same (its size, its icons, the card
 * itself seen from another seat), and with a full table that drew every card again for a life total.
 */
export function drawnAlike<P extends object>(a: P, b: P): boolean {
  const keys = Object.keys(a) as (keyof P)[];
  return keys.length === Object.keys(b).length && keys.every((k) => Object.is(a[k], b[k])
    || (k !== 'children' && !!a[k] && !!b[k] && typeof a[k] === 'object' && typeof b[k] === 'object' && JSON.stringify(a[k]) === JSON.stringify(b[k])));
}

export const BoardCard = memo(function BoardCard({ def, card, width, large, full, sharp, peek, dimmed, selected, pt: given, combat, sick, keywords, types, doors, badge: k = 1 }: Props) {
  const styles = useThemedStyles(createStyles);
  const calm = useCombatLook() === 'calm';
  // Damage just dealt to this card floats over it (calm look; never on a peek or the dragged ghost).
  const hitNow = useHit(card?.iid ?? '');
  const hit = peek || large ? null : hitNow;
  const height = width * CARD_RATIO;
  const faceDown = !!card?.faceDown && !peek;
  // Face down (708): the card back, with what everyone can see on it: its 2/2 (and counters, pumps),
  // keywords such as ward, combat; never its name.
  const face = faceDown ? { ...faceOf(undefined, 0), name: tw('onCard.faceDown'), typeLine: null, oracleText: null, manaCost: null, imageNormal: null, imageSmall: null } : faceOf(def, card?.faceIndex ?? 0);
  // On the battlefield the board passes the layered total; elsewhere (hand, command zone) counters still count.
  const pt = given !== undefined ? given : card && !faceDown ? cardPt(def, card) : null;
  const tone = pt ? ptTone(pt) : 'same';
  const uri = faceDown ? null : face.imageSmall ?? face.imageNormal;
  // +1/+1 and -1/-1 counters as one "+2/+2" chip; other counters with a glyph and a count.
  const counters = card ? counterIcons(card) : [];
  const iconSize = Math.max(8, Math.min(13, width * 0.15)) * k;
  // Zoomed out, fewer and bigger; the rest are a tap away in the card's details.
  const kwMax = k > 1 ? 3 : width < 70 ? 4 : 8;
  const typeMax = k > 1 ? 1 : 3;
  const radius = width * 0.05;
  // A copy (707.2): drawn as the card it copies, with a small mark so the table knows it is one.
  // (A token copy of a card has the card's own definition, not a token's.)
  const isCopy = !faceDown && !!card && ((!!card.copyOf && def?.id === card.copyOf) || (card.isToken && !card.defId.startsWith('token:')));

  // The power/toughness box already shows the total, +1/+1 and -1/-1 counters included: a "+2/+2" pill
  // beside a 3/3 reads as five. With the total shown, those counters are listed in the card's details only.
  const shownCounters = pt ? counters.filter((c) => c.kind !== '+1/+1' && c.kind !== '-1/-1') : counters;
  // The card in words: one without a picture, or whose picture isn't here (yet).
  const words = () => (
    <View style={[styles.textCard, { width, height, borderRadius: radius, padding: width * 0.06 }]}>
      <Text style={[styles.textName, { fontSize: Math.max(7, width * 0.12) }]} numberOfLines={3}>
        {face.name}
      </Text>
      {/* (One line of the mana font, no discs: a whole hand may be without its pictures.) */}
      {face.manaCost ? <Text style={[styles.textType, { fontFamily: MANA_FONT, fontSize: Math.max(8, width * 0.12) }]} numberOfLines={2} accessibilityLabel={face.manaCost}>{costGlyphs(face.manaCost)}</Text> : null}
      {width > 90 && face.typeLine ? (
        <Text style={[styles.textType, { fontSize: width * 0.07 }]} numberOfLines={2}>
          {face.typeLine}
        </Text>
      ) : null}
      {width > 120 && face.oracleText ? (
        <Text style={[styles.textType, { fontSize: width * 0.065 }]} numberOfLines={8}>
          {face.oracleText}
        </Text>
      ) : null}
      {!pt && (def?.power || def?.toughness) ? (
        <Text style={[styles.textPT, { fontSize: Math.max(8, width * 0.14) }]}>
          {def.power ?? '0'}/{def.toughness ?? '0'}
        </Text>
      ) : null}
    </View>
  );
  return (
    <View style={[{ width, height }, dimmed && styles.dimmed]}>
      {faceDown ? <CardBack width={width} /> : uri ? (
        <CardPicture small={face.imageSmall} normal={face.imageNormal} sharp={large || sharp} full={full} style={{ width, height, borderRadius: radius }} words={words} />
      ) : words()}
      {isCopy ? (
        <View style={[styles.copyBadge, { bottom: width * 0.03 }]} pointerEvents="none" accessibilityLabel={tw('copy.a11y', { name: face.name })} testID="copy-badge">
          <Text style={[styles.badgeText, { fontSize: Math.max(7, Math.min(11, width * 0.12)) }]}>{tw('copy.badge')}</Text>
        </View>
      ) : null}
      {card?.isToken && uri ? (
        <View style={styles.tokenBadge}>
          <Text style={styles.badgeText}>T</Text>
        </View>
      ) : null}
      {/* One column: a chip that needs two lines pushes the keyword icons down instead of lying under them. */}
      {types?.length || keywords?.length ? (
        <View style={[styles.topNotes, { top: width * (types?.length && !sick ? 0.03 : 0.16) }]} pointerEvents="none">
        {types?.length ? (
          <View style={styles.types} pointerEvents="none" accessibilityLabel={tw('onCard.also', { name: face.name, types: types.map((t) => t.name).join(', ') })}>
            {types.slice(0, typeMax).map((t) => (
              <View key={t.name} style={styles.typeChip}>
                <Text style={[styles.badgeText, { fontSize: Math.max(7, Math.min(11, width * 0.12)) * k }, styles.typeText]} numberOfLines={k > 1 ? 3 : 2}>{t.short ?? t.name}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {keywords?.length ? (
          <View style={styles.keywords} pointerEvents="none" accessibilityLabel={`${face.name}: ${keywords.map((k) => k.name).join(', ')}`}>
            {keywords.slice(0, kwMax).map((k) => (
              <View key={k.key} style={[styles.kwIcon, k.until ? styles.kwTemp : null, { minWidth: iconSize * 1.6, height: iconSize * 1.6, borderRadius: iconSize * 0.8 }]}>
                <Text style={[styles.kwText, { fontSize: iconSize }, isManaGlyph(k.glyph) && { fontFamily: MANA_FONT }]}>{k.glyph}</Text>
              </View>
            ))}
            {k > 1 && keywords.length > kwMax ? <Text style={[styles.kwMore, { fontSize: iconSize * 0.8 }]}>{`+${keywords.length - kwMax}`}</Text> : null}
          </View>
        ) : null}
        </View>
      ) : null}
      {shownCounters.length > 0 ? (
        <View style={[styles.counters, pt ? { right: width * 0.3 } : null]} pointerEvents="none">
          {shownCounters.map((c) => (
            <View key={c.kind} style={[styles.counterPill, c.kind === '+1/+1' && (c.text.startsWith('+') ? styles.counterUp : styles.counterDown)]} accessibilityLabel={c.line}>
              <Text style={[styles.badgeText, { fontSize: Math.max(8, Math.min(12, width * 0.16)) * k }]}>
                {c.glyph && isManaGlyph(c.glyph) ? <Text style={{ fontFamily: MANA_FONT }}>{c.glyph}</Text> : c.glyph}
                {c.text}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {pt ? (
        <View style={[styles.ptWrap, { right: width * 0.035, bottom: width * 0.035 }]} pointerEvents="none">
          {/* Over the printed P/T box (bottom right), in another colour when it's higher or lower than printed; hurt, what is left of it, on red. */}
          <View style={[styles.ptBadge, { minWidth: width * 0.24 }, tone === 'up' && styles.ptUp, tone === 'down' && styles.ptDown, tone === 'mixed' && styles.ptMixed]}>
            <Text style={[styles.ptText, tone !== 'same' && styles.ptTextOn, { fontSize: Math.max(9, Math.min(15, width * 0.19)) * k }]} accessibilityLabel={ptSaid(pt)}>{ptText(pt)}</Text>
          </View>
        </View>
      ) : null}
      {sick === 'fresh' ? (
        <View style={styles.fresh} pointerEvents="none" accessibilityLabel={tw('board.freshA11y', { name: face.name })} testID="fresh-mark">
          <Text style={[styles.freshText, { fontSize: Math.max(7, Math.min(11, width * 0.13)) * k }]}>{tw('board.fresh')}</Text>
        </View>
      ) : sick ? (
        <View style={styles.sick} pointerEvents="none" accessibilityLabel={tw('onCard.sick', { name: face.name })}>
          <Text style={[styles.sickText, { fontSize: Math.max(7, Math.min(11, width * 0.13)) * k }]}>zZ</Text>
        </View>
      ) : null}
      {doors && !faceDown && layoutOf(def) === 'room' ? <RoomDoors halves={halvesOf(def)!} chosen={card?.chosen} width={width} radius={radius} tappable={!!large} /> : null}
      {combat ? <CombatBadge combat={combat} badge={k} width={width} radius={radius} name={face.name} /> : null}
      {hit && calm ? <HitFloat key={hit.key} n={hit.n} size={Math.max(12, Math.min(22, width * 0.28))} /> : null}
      {selected && <CardRing width={width} />}
    </View>
  );
}, drawnAlike);

/** The gold frame of a card that is looked at, or that a tap would pick. */
export function CardRing({ width }: { width: number }) {
  const styles = useThemedStyles(createStyles);
  return <View style={[styles.selected, { borderRadius: width * 0.05 }]} testID="card-ring" />;
}

/**
 * A Room's locked doors (709.5), each half covered by a shade and a big red lock. The card picture has
 * the first door on the bottom half and the second on the top half (the card is printed sideways).
 * Unlocked doors show as printed. Tappable when large: the shade lifts to show that door, with its cost.
 */
export function RoomDoors({ halves, chosen, width, radius, tappable }: { halves: Half[]; chosen: Record<string, string> | undefined; width: number; radius: number; tappable: boolean }) {
  const styles = useThemedStyles(createStyles);
  const [looking, setLooking] = useState<number | null>(null);
  const half = (width * CARD_RATIO) / 2;
  const lock = Math.max(14, Math.min(56, width * 0.3));
  return (
    <>
      {halves.map((h, door) => {
        if (chosen?.[`door${door}`] === '1') return null;
        const seen = looking === door;
        const words = tw('status.locked', { name: h.name });
        const where = { top: door === 1 ? 0 : half, height: half, borderTopLeftRadius: door === 1 ? radius : 0, borderTopRightRadius: door === 1 ? radius : 0, borderBottomLeftRadius: door === 0 ? radius : 0, borderBottomRightRadius: door === 0 ? radius : 0 };
        const inner = (
          <>
            {seen ? null : <Feather name="lock" size={lock} style={styles.doorLock} />}
            {tappable ? (
              <ManaText style={[styles.doorText, seen && styles.doorTextSeen]} numberOfLines={2}>
                {seen ? `${words}${h.manaCost ? ` · ${h.manaCost}` : ''}` : `${words} · ${tw('status.doorLook')}`}
              </ManaText>
            ) : null}
          </>
        );
        return tappable ? (
          <Pressable key={door} testID={`room-door-${door}`} accessibilityRole="button" accessibilityLabel={words} onPress={() => setLooking(seen ? null : door)} style={[styles.door, !seen && styles.doorShut, seen && styles.doorSeen, where]}>
            {inner}
          </Pressable>
        ) : (
          <View key={door} testID={`room-door-${door}`} pointerEvents="none" accessibilityLabel={words} style={[styles.door, styles.doorShut, where]}>
            {inner}
          </View>
        );
      })}
    </>
  );
}

/** An attacker's red frame and badge ("→ Ana", "Blocked by Bear"), or a blocker's badge ("Blocking Cobra"). */
function CombatBadge({ combat, badge: k, width, radius, name }: { badge: number; combat: NonNullable<Props['combat']>; width: number; radius: number; name: string }) {
  const styles = useThemedStyles(createStyles);
  const calm = useCombatLook() === 'calm';
  const attacker = combat.role === 'attacker';
  return (
    <>
      {attacker ? <View style={[styles.attackFrame, calm && styles.attackFrameCalm, { borderRadius: radius }]} pointerEvents="none" testID={calm ? 'attack-frame-calm' : 'attack-frame'} /> : <View style={[styles.blockFrame, calm && styles.blockFrameCalm, { borderRadius: radius }]} pointerEvents="none" />}
      <View style={[styles.combatBadge, attacker ? (calm ? styles.attackBadgeCalm : styles.attackBadge) : (calm ? styles.blockBadgeCalm : styles.blockBadge)]} pointerEvents="none" accessibilityLabel={`${name}: ${attacker ? `${tw('creatureNow.attacking')}, ` : ''}${combat.label}`}>
        <Text style={[styles.combatText, attacker && styles.attackText, calm && attacker && styles.attackTextCalm, { fontSize: Math.max(7, Math.min(11, width * 0.13)) * k * (combat.big ? 1.8 : 1) }]} numberOfLines={combat.pile ? 5 : 3}>
          {`${attacker ? '⚔ ' : '🛡 '}${combat.label}`}
        </Text>
      </View>
    </>
  );
}

const createStyles = tableStyles((T) => ({
  door: { position: 'absolute', left: 0, right: 0, alignItems: 'center', justifyContent: 'center', padding: 4 },
  doorShut: { backgroundColor: T.overlay, borderWidth: 2, borderColor: T.danger },
  doorSeen: { justifyContent: 'flex-end', borderWidth: 2, borderColor: T.danger },
  doorLock: { color: T.danger },
  doorText: { fontFamily: T.fontMedium, color: T.text, fontSize: 12, textAlign: 'center', marginTop: 4 },
  doorTextSeen: { backgroundColor: T.panel, color: T.danger, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  ptWrap: { position: 'absolute', right: 2, bottom: 2, alignItems: 'flex-end', gap: 1 },
  ptBadge: { paddingHorizontal: 4, paddingVertical: 1, borderRadius: 5, backgroundColor: T.panel, borderWidth: 1, borderColor: T.line, alignItems: 'center' },
  ptUp: { backgroundColor: T.online, borderColor: T.online },
  ptDown: { backgroundColor: T.danger, borderColor: T.danger },
  ptMixed: { backgroundColor: T.accent, borderColor: T.accent },
  ptText: { fontFamily: T.fontNumber, color: T.text },
  ptTextOn: { color: T.onAccent },
  back: {
    backgroundColor: T.raised,
    borderWidth: 1,
    borderColor: T.accentDeep,
    padding: 3,
  },
  backInner: {
    flex: 1,
    borderWidth: 1,
    borderColor: T.accentDim,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.panel,
  },
  backGlyph: { color: T.accentDim },
  textCard: {
    backgroundColor: T.text,
    borderWidth: 1,
    borderColor: T.accentDeep,
    justifyContent: 'flex-start',
  },
  textName: { fontFamily: T.fontMedium, color: T.bg },
  textType: { color: T.raised, marginTop: 2 },
  textPT: { fontFamily: T.fontMedium, color: T.bg, position: 'absolute', right: 4, bottom: 2 },
  dimmed: { opacity: 0.35 },
  sick: { position: 'absolute', top: 2, right: 2, paddingHorizontal: 3, borderRadius: 5, backgroundColor: T.overlay },
  sickText: { fontFamily: T.fontMedium, color: T.muted, fontStyle: 'italic' },
  fresh: { position: 'absolute', top: 2, right: 2, paddingHorizontal: 3, borderRadius: 5, backgroundColor: T.accent },
  freshText: { fontFamily: T.fontMedium, color: T.onAccent },
  attackFrame: { ...StyleSheet.absoluteFillObject, borderWidth: 3, borderColor: T.danger },
  // Calm (Labs "Combat damage display", the default): the theme's gold, thinner; quiet badges.
  attackFrameCalm: { borderWidth: 2, borderColor: T.accent },
  blockFrameCalm: { borderColor: T.muted },
  attackBadgeCalm: { backgroundColor: T.overlay, borderWidth: 1, borderColor: T.accent },
  blockBadgeCalm: { backgroundColor: T.overlay, borderWidth: 1, borderColor: T.line },
  attackTextCalm: { color: T.accent },
  blockFrame: { ...StyleSheet.absoluteFillObject, borderWidth: 2, borderColor: T.text, borderStyle: 'dashed' },
  combatBadge: { position: 'absolute', left: 2, right: 2, top: '38%', alignItems: 'center', paddingHorizontal: 3, paddingVertical: 1, borderRadius: 5 },
  attackBadge: { backgroundColor: T.danger },
  blockBadge: { backgroundColor: T.panel, borderWidth: 1, borderColor: T.danger },
  combatText: { fontFamily: T.fontMedium, color: T.text, textAlign: 'center' },
  attackText: { color: T.text },
  selected: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 3,
    borderColor: T.accent,
  },
  copyBadge: { position: 'absolute', left: 2, backgroundColor: T.overlay, borderWidth: 1, borderColor: T.accent, borderRadius: 6, paddingHorizontal: 4 },
  tokenBadge: {
    position: 'absolute',
    top: 2,
    left: 2,
    backgroundColor: T.overlay,
    borderRadius: 6,
    paddingHorizontal: 4,
  },
  counters: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 2,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 2,
  },
  counterPill: {
    backgroundColor: T.overlay,
    borderColor: T.accent,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 4,
  },
  badgeText: { fontFamily: T.fontMedium, color: T.text, fontSize: 10 },
  counterUp: { borderColor: T.online },
  counterDown: { borderColor: T.danger },
  topNotes: { position: 'absolute', left: 2, right: 2, gap: 2 },
  keywords: { gap: 2, alignItems: 'flex-start' },
  kwIcon: { backgroundColor: T.overlay, borderWidth: 1, borderColor: T.line, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  kwMore: { fontFamily: T.fontMedium, color: T.text, backgroundColor: T.overlay, borderRadius: 6, overflow: 'hidden', paddingHorizontal: 3 },
  kwTemp: { borderColor: T.accent },
  types: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 2 },
  typeText: { textAlign: 'center' },
  typeChip: { maxWidth: '100%', backgroundColor: T.overlay, borderWidth: 1, borderColor: T.accent, borderRadius: 6, paddingHorizontal: 4 },
  kwText: { fontFamily: T.fontMedium, color: T.text, textAlign: 'center' },
}));
