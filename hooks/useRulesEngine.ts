/**
 * useRulesEngine — the rules engine on a board game (Labs "Rules engine").
 *
 * Wraps a `BoardGame` (solo on this phone, or a table game whose server runs the engine): moves made by hand still go through, but the engine
 * settles what follows (state-based actions, triggers); casting, activating, passing and
 * answering questions become engine steps. Every step is ordinary table events applied with the
 * game's own `dispatch`, so undo and the log work as before. Without a catalog (engine off or
 * still loading) the game passes through untouched.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { BoardGame } from '@/components/table/GoldfishTable';
import type { TableEvent, ZoneId } from '@/game';
import { targetSlots } from '@/rules/stack/resolve';
import type { TableCatalog } from '@/rules/engine/catalog';
import { shownDef } from '@/game/faceDown';
import { canSee } from '@/game/view';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { cantDo, modeWords, rulesStep, snapshotOf, targetCheck, stuckWords, xCantBeZero, type Payment, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { activationProblem, activationTotal, questionFirst, timingProblem, type TimedAction } from '@/rules/engine/timing';
import { creatureNow } from '@/components/table/creatureNow';
import { givenAbilities } from '@/components/table/givenAbilities';
import { groupOf } from '@/components/table/tokenGroups';
import { manaAmountText } from '@/components/table/manaAmount';
import { tiedLabel, tiedOf } from '@/components/table/tiedMana';
import { tw } from '@/components/table/words';
import { altCosts, emergeChoices, paidWithLife, type AltCost } from '@/rules/engine/altCosts';
import { withGrantedAbilities } from '@/rules/engine/statics';
import { keywordLabel, withAllGranted } from '@/rules/engine/keywordAbilities';
import { doorLocked, halvesOf, isModalDfc, isOmen, layoutOf, ownTypeLine } from '@/rules/engine/halves';
import { isPrepared, preparedHost, prepareSpellOf } from '@/rules/engine/prepared';
import { paidByLife, phyrexianIn, costTotal, manaFromEffects, manaOptions, parseCost, payFromPool, poolOf, payLots, poolText, poolTotal, poolUnits, suggestSources, unitsOf, withSnow, type CostParts, type ManaKey, type ManaSource } from '@/rules/engine/mana';
import { costChoiceOf, modalCostsOf, modeExtras, optionalCosts, optionalExtras, optionalInfo, applyPayHelp, payHelps, spellCost, spellPart, unlockCost, type CostChoice, type ExtraCost, type ModalCosts, type OptionalCost, type TargetTax } from '@/rules/engine/costs';

/** How many times each optional additional cost on the sheet is paid. */
const extraCounts = (extras: PayAsk['extras']): Partial<Record<OptionalCost['key'], number>> => Object.fromEntries((extras ?? []).map((o) => [o.key, o.count]));
/** What the sheet offers to count in when the spell can target something that makes it cost more; undefined when it targets nothing. */
function taxesOf(taxes: TargetTax[] | undefined, b: ReturnType<TableCatalog['behaviourOf']>, face: number): PayAsk['ifTargets'] {
  const aims = b?.faces[face]?.abilities.some((a) => (a.kind === 'spell' && targetSlots(a.effects).length > 0) || (a.kind === 'keyword' && a.name.toLowerCase() === 'enchant'));
  return aims && taxes?.length ? taxes.map((t) => ({ ...t, on: false })) : undefined;
}
/** Everything chosen on the sheet that changes a spell's total (601.2f): optional costs, the modes' costs, emerge's sacrifice. */
function sheetExtras(ask: Pick<PayAsk, 'modes' | 'emerge' | 'choice' | 'ifTargets'>, extras: PayAsk['extras']): ExtraCost[] {
  const paid = ask.choice?.pick !== undefined ? ask.choice.options[ask.choice.pick]?.mana : undefined;
  const em = ask.emerge?.among.find((x) => x.iid === ask.emerge?.pick);
  return [
    ...optionalExtras(extras ?? [], extraCounts(extras)),
    ...(ask.modes ? modeExtras(ask.modes, ask.modes.picked) : []),
    ...(paid ? [{ mana: paid, label: 'additional cost' }] : []),
    ...(ask.ifTargets ?? []).flatMap((t) => (t.on && t.mana ? [{ mana: t.mana, label: `it targets ${t.name}` }] : [])),
    ...(em && em.manaValue > 0 ? [{ mana: `{${em.manaValue}}`, label: `emerge: ${em.name}`, reduce: true }] : []),
  ];
}
import { charsFor, summoningSick } from '@/rules/engine/characteristics';
import { activatesAsThoughHaste, cantPayLife, cantTurnFaceUp, exiledWithGrant, playFrom, mayPlayNow } from '@/rules/engine/restrictions';
import { onlyIfText } from '@/components/table/mayPlay';
import { abilityMana, manaFromTapping, manaUsableFor, manaYields, needsChosenColor, tiedMayPay, yieldColours, type PayFor } from '@/rules/engine/manaBoost';
import { faceUpCost, faceUpWords } from '@/rules/engine/faceDown';
import type { BehaviourOf, EngineView } from '@/rules/engine/run';
import { autoPayment, sourcesFor, strictSources, tapReluctance, withoutPhyrexian } from '@/rules/engine/manaSources';
import type { Question } from '@/rules/stack/resolve';
import type { ManaPool } from '@/rules/engine/mana';
import { costProblem } from '@/rules/ai/useful';
import { payAtOnce } from './payAtOnce';

export interface CardAction {
  /** In English always: it is also how the board tells actions apart. Drawn through actionWords (components/table/actionWords.ts). */
  label: string;
  hint?: string;
  onPress: () => void;
  /** Not allowed now: why, in one line (the timing rules); the row shows greyed out. An "Activate" row's hint stays its name: rowWords (focusActions.ts) draws both. */
  disabled?: string;
}

export interface RulesControls {
  snap: RulesSnapshot;
  /** A game on this phone against the computer (no other person at the table): "stop when I could respond" is offered and on by default. */
  local?: boolean;
  catalog: TableCatalog;
  /** The last thing the engine refused, in words (cleared by the next step). */
  error: string | null;
  clearError: () => void;
  act: (action: RulesAction) => boolean;
  /** What the engine can do with this card from where it is (Cast, Activate …). */
  cardActions: (iid: string) => CardAction[];
  /** "Add a missed trigger or ability…": the card whose abilities are being picked, or null. */
  abilityPicker: string | null;
  pickAbility: (iid: string | null) => void;
  /** A card's triggered and activated abilities, as its text says them, for the picker. */
  /** `asDef`: read another def the card has (its own when it is a copy now: an ability put on the stack before it became one). */
  abilitiesOf: (iid: string, asDef?: string | null) => { label: string; index: number; face: number; kind: 'triggered' | 'activated' }[];
  /** Long-press on a card with {T} abilities: "Just tap" or one of them. The card, or null. */
  tapPicker: string | null;
  pickTap: (iid: string | null) => void;
  /** The card's untapped-able abilities with {T} in their cost (mana ones too), with their words. */
  tapAbilities: (iid: string) => { label: string; index: number; face: number; mana: boolean; cost?: string; disabled?: string }[];
  /** Cast / Activate with a mana cost the floating pool doesn't cover: the pay sheet. */
  payAsk: PayAsk | null;
  /** The mana abilities of yours that cost more than a tap ("{1}, {T}: Add {B}{R}", "{T}, Pay 1 life: …"): the pay sheet can't tap them by itself, so it offers to use them first. */
  manaFirst?: (ask: PayAsk) => ManaFirst[];
  /** Use one of them now: its own cost is asked for, its mana floats, and the sheet comes back for `ask`, with what was chosen on it. */
  useFirst?: (ask: PayAsk, src: ManaFirst) => void;
  closePay: () => void;
  /** The sheet for a cost asked for while something resolves (118.12), with X at `x`; null when the question asks for no mana. */
  resolvePay?: (q: Question, x: number) => PayAsk | null;
  /** Pay with these sources (tapped first, then the pool pays), or `self` (paid by hand), and go. */
  pay: (ask: PayAsk, how: PayHow) => void;
  /** The mana sheet: cast this way instead (the sheet stays, now for that way). */
  castVia: (row: CardAction) => void;
  /** Of a card's ways to cast it (`castWays`), the labels of those that can be paid now. */
  payableWays?: (rows: CardAction[]) => string[];
  /** A spell with {X}: set X on the pay sheet. */
  setPayX: (x: number) => void;
  /** 601.2b: pay an optional additional cost (kicker, squad, …) this many times on the sheet. */
  setPayExtra: (key: OptionalCost['key'], count: number) => void;
  /** 601.2b: choose or unchoose a mode on the sheet (spells whose modes change the total: escalate, spree, tiered, entwine). */
  togglePayMode: (mode: number) => void;
  /** 601.2b: choose which way a "discard a card or pay {5}" additional cost is paid. */
  setPayChoice: (option: number) => void;
  /** Count in (or out) what it costs more if it targets that permanent. */
  togglePayTarget: (index: number) => void;
  /** 107.4f: pay this many of its Phyrexian symbols of one kind with 2 life each. */
  setPayLife: (key: string, count: number) => void;
  /** 702.119c: the permanent to sacrifice for emerge (null: none chosen yet). */
  setPayEmerge: (iid: string | null) => void;
  /** Cast or activate through the pay step (no sheet when there's nothing to pay or the pool covers it). */
  castOrActivate: (a: { kind: 'cast' | 'activate'; iid: string; index?: number; face?: number; alt?: AltCost; half?: 0 | 1 | 'fuse'; faceDown?: 'morph' | 'megamorph' | 'disguise'; backFace?: boolean }) => void;
  /** Turn one of your face-down permanents face up (pay sheet for its cost; no stack). */
  turnFaceUp: (iid: string) => void;
  /** A card shown large from the stack (a spell, or an ability's source with the ability's words). */
  peek: { iid: string; caption?: string; ability?: string; /** The item's name when no card is at the table (a copy, an ability whose source left). */ name?: string; /** Its other side first. */ turned?: boolean } | null;
  showPeek: (p: { iid: string; caption?: string; ability?: string; /** The item's name when no card is at the table (a copy, an ability whose source left). */ name?: string; /** Its other side first. */ turned?: boolean } | null) => void;
  /** "How many?" for a group of identical tokens (sacrifice some, activate ×N), or null. */
  countAsk: CountAsk | null;
  askCount: (ask: CountAsk | null) => void;
  /** Do it to `n` of the group the card stands for. */
  doCount: (ask: CountAsk, n: number) => void;
  /** What the last engine step left to you ("do it by hand"), until dismissed. */
  recent: string[];
  dismissRecent: () => void;
  /** The question sheet was closed without answering; the bar reopens it. */
  promptHidden: boolean;
  promptNonce: number;
  /** Another engine sheet is open, or just closed: the question waits for it (iOS drops a Modal shown meanwhile). */
  promptBlocked: boolean;
  /** Show the question again, whatever covered it (closes the card peek, mounts the sheet anew). */
  reopenPrompt: () => void;
  showPrompt: (show: boolean) => void;
  /** The Mana sheet (float mana at any time): open for every source (true) or one card's, or closed (null). */
  manaSheet: string | true | null;
  openManaSheet: (only: string | true | null) => void;
  /** Mana sources this phone's seat controls (lands, dorks, artifacts, Treasures), grouped, for the Mana sheet. */
  floatSources: (only?: string) => FloatSource[];
  /** Activate one source of the group for mana (into the floating pool), with the colour picked when it makes one of several. */
  floatMana: (src: FloatSource, color?: ManaKey) => boolean;
    /** The engine got stuck on a step ("The rules engine got stuck on …: continue by hand"), or null. */
  stuck: string | null;
  /** Let the engine run again from the table as it is now. */
  resume: () => void;
}

const SEAT = 0;

/**
 * A row of the Mana sheet: identical sources (three Forests, two Treasures) of one mana ability,
 * what one of them makes now (counted: "Elvish Archdruid · {G}×5"), and whether it can be used.
 */
/** The same payment, whatever was chosen on it since. */
const sameSheet = (a: PayAsk, b: PayAsk) => a.kind === b.kind && a.iid === b.iid && a.index === b.index;

/** A row of the pay sheet: a mana ability to use before paying. `unpaid`: nothing else you have could pay its own mana cost now. */
export interface ManaFirst extends FloatSource { unpaid?: boolean }

export interface FloatSource {
  key: string;
  /** Lands that are creatures now too: listed after the plain ones. */
  alive?: true;
  /** The sources in the group that can be used, first one used first. */
  iids: string[];
  index: number;
  face: number;
  name: string;
  /** The ability's words ("{T}: Add {G} for each Elf you control."). */
  label: string;
  /** What one activation adds now, Mana Reflection and Mirari's Wake included; null when the engine can't count it. */
  makes: ManaPool | null;
  /** It makes one of several colours (a dual, any colour, Nykthos's chosen colour): which ones. */
  options?: ManaKey[];
  /** Nykthos: how much each colour would make (devotion). */
  perColor?: Partial<Record<ManaKey, number>>;
  /** Mana in its cost ("{2}" for Cabal Coffers): paid from the floating mana. */
  cost?: string;
  /** It goes away (a Treasure: "sacrifice this"): the sheet asks first. */
  sacrifice?: boolean;
  /** Its cost is more than {T} and giving itself up (mana, life, another permanent): the engine never taps it to pay a cost by itself. */
  costly?: true;
  section: 'Lands' | 'Creatures' | 'Artifacts' | 'Other';
  /** Why it can't be used now ("summoning sickness … (302.6)"). */
  disabled?: string;
}

const countsOf = (rows: PayAsk['byLife']): Record<string, number> => Object.fromEntries((rows ?? []).map((r) => [r.key, r.count]));
/** The Phyrexian symbols of a cost that this phone's player may pay with life now (119.4, 119.8), `life` being paid besides; `had`: what is chosen. */
function lifeRows(view: EngineView, behaviourOf: BehaviourOf, parts: CostParts, life: number, had: Record<string, number>): NonNullable<PayAsk['byLife']> {
  const kinds = Object.entries(phyrexianIn(parts));
  if (!kinds.length) return [];
  let room = 0;
  for (const all = kinds.reduce((n, [, k]) => n + k, 0); room < all && !cantPayLife(view, behaviourOf, SEAT, life + 2 * (room + 1));) room += 1;
  let spare = room;
  const rows = kinds.map(([key, n]) => { const count = Math.min(had[key] ?? 0, n, spare); spare -= count; return { key, n, count }; });
  return room ? rows.map(({ key, n, count }) => ({ key, count, max: Math.min(n, count + spare) })) : [];
}
/** The life a way to cast or an ability takes for sure, in numbers its cost says. */
function lifeIn(a: { kind: string; alt?: AltCost; index?: number; face?: number }, b: CardBehaviour | null, faceIndex: number, waived: number): number {
  const ab = a.kind === 'activate' ? b?.faces[a.face ?? faceIndex]?.abilities[a.index ?? -1] : undefined;
  return [...(a.alt?.costs ?? []), ...(ab?.kind === 'activated' ? ab.costs : [])].reduce((n, c) => n + (c.kind === 'pay_life' && typeof c.amount === 'number' ? c.amount : 0), waived);
}
const helpsOf = (view: EngineView, behaviourOf: BehaviourOf, iid: string, parts: CostParts, part?: Parameters<typeof payHelps>[6]) => (costTotal(parts) ? payHelps(view, behaviourOf, SEAT, iid, parts, charsFor(view, behaviourOf), part).map((h) => ({ keyword: h.keyword, max: h.max })) : []);

/**
 * The sources to tap for a cost that mana alone, or mana with convoke, improvise or delve, can pay (702.51, 702.126, 702.66): as much
 * mana as there is, the rest left to those (asked as it is cast). null: not even together.
 */
function proposed(view: EngineView, behaviourOf: BehaviourOf, iid: string, parts: CostParts, sources: ManaSource[], pool: ReturnType<typeof poolOf>, helped: boolean, part?: Parameters<typeof payHelps>[6]): string[] | null {
  const all = suggestSources(pool, parts, sources);
  if (all || !helped) return all && all.map((x) => x.iid);
  const chars = charsFor(view, behaviourOf), used = new Set<string>();
  let left = parts;
  for (const help of payHelps(view, behaviourOf, SEAT, iid, parts, chars, part)) {
    // (What makes no mana helps first.)
    const makes = new Set(sources.map((x) => x.iid)), among = help.among.filter((x) => !used.has(x)).sort((a, b) => Number(makes.has(a)) - Number(makes.has(b)));
    let last = left;
    for (let n = 1; n <= Math.min(help.max, among.length); n++) {
      const r = applyPayHelp(help, among.slice(0, n), left, chars);
      const got = suggestSources(pool, r.parts, sources.filter((x) => !used.has(x.iid) && !r.used.includes(x.iid)));
      if (got) return got.map((x) => x.iid);
      last = r.parts;
    }
    among.slice(0, help.max).forEach((x) => used.add(x));
    left = last;
  }
  return null;
}

/** "{C}{C}", "{G}×5" (manaAmount.ts): words for what a source makes ("✶" for any colour). */
export function makesWords(p: ManaPool | null | undefined): string {
  if (!p) return 'by hand';
  return manaAmountText(p) || 'nothing now';
}

/** How the pay sheet paid: the sources tapped (with the colour chosen for a dual), or "I paid it myself". */
export interface PayHow {
  sources?: string[];
  /** The colour chosen for each source that makes one of several. */
  colors?: Record<string, ManaKey>;
  self?: boolean;
  short?: { paid: number; expected: number };
}

/** Cast or activate waiting on its mana (the pay sheet). */
export interface PayAsk {
  /** 'turn_up': turning a face-down permanent face up (its morph / disguise cost, 116.2b). 'unlock': a Room's locked door (709.5e). */
  kind: 'cast' | 'activate' | 'turn_up' | 'unlock' | /** A cost asked for while something resolves (118.12): drawn inside the question itself. */ 'resolve';
  /** The cost with its Phyrexian symbols paid with life instead (107.4f), when there is life for them. */
  lifeParts?: CostParts;
  /** 107.4f: its Phyrexian symbols, by kind ("B"): how many there are to pay with 2 life each, and how many are. Out of `parts` already. */
  byLife?: { key: string; max: number; count: number }[];
  /** Life the rest of its cost takes for sure (an alternative cost's, an ability's, "pay life equal to its mana value"). */
  life?: number;
  /** Cast without paying its mana cost, because a card or a rule says so (118.9). */
  free?: boolean;
  /** 702.51, 702.126, 702.66: what may pay part of it as it is cast (asked then), and how much at most. */
  helps?: { keyword: string; max: number }[];
  /** For 'unlock': the door (0 left, 1 right). */
  door?: number;
  /** The whole of a cost with nothing to choose on the sheet (turning up, unlocking, casting face down), before floating mana kept apart paid its part. */
  whole?: CostParts;
  /** Cast face down for {3} (morph, megamorph, disguise). */
  faceDown?: 'morph' | 'megamorph' | 'disguise';
  iid: string;
  index?: number;
  face?: number;
  /** As printed ("{2}{G}{G}"), plus commander tax; or "{4}" when only the mana value is known. */
  cost: string;
  parts: CostParts;
  sources: ManaSource[];
  /** The suggested sources (null: they can't cover it). */
  suggested: string[] | null;
  /** The engine's total (after commander tax and the reductions it knows), and how it got there. */
  total: number;
  lines: string[];
  /** A spell or ability with {X}: the X chosen on the sheet (the cost above counts it). */
  x?: number;
  /** The smallest X allowed ("X can't be 0": 1). */
  xMin?: number;
  /** The card can be cast more than one way: the label of the way this sheet is for (its row in `cardActions`); the sheet offers the others. */
  way?: string;
  /** Cast with an alternative cost (118.9): which one. */
  alt?: AltCost;
  /** A split card: the half cast, or both fused (709.3, 702.102). */
  half?: 0 | 1 | 'fuse';
  /** A modal double-faced card cast as its back face (712.11b): the name on the sheet is that face's. */
  backFace?: { name: string };
  /** Mana kept apart from the floating pool (106.6) and what it does for this cost: pays first, asked, or not allowed. */
  tied?: TiedLine[];
  /** 601.2b: optional additional costs announced on the sheet (kicker, multikicker, offspring, replicate, squad) and how many times each is paid. */
  extras?: (OptionalCost & { count: number })[];
  /**
   * 601.2b before 601.2f: the modes of a spell whose total depends on them (escalate, spree, tiered, entwine), chosen
   * on the sheet so the total includes them; sent with the cast (the engine then doesn't ask).
   */
  modes?: ModalCosts & { words: string[]; picked: number[]; /** 700.2a: modes that can't be chosen now, by number, with why (no legal target): greyed on the sheet. */ unavailable?: Record<string, string> };
  /** 601.2b: an additional cost that is one of several ("discard a card or pay {5}"): chosen on the sheet, so the total includes a mana option. */
  choice?: CostChoice & { pick?: number };
  /** 601.2c before 601.2f: what it costs more if it targets a permanent ("spells that target this cost {2} more"): counted in on the sheet; the engine charges what the targets chosen really add. */
  ifTargets?: (TargetTax & { on: boolean })[];
  /** 702.119c: emerge: what may be sacrificed (with the mana value that comes off) and the one chosen. */
  emerge?: { from: string; among: { iid: string; name: string; manaValue: number }[]; pick?: string };
}

/** One lot of mana kept apart from the pool, on the pay sheet. */
export interface TiedLine {
  mana: ManaPool;
  /** How much of it is snow mana (107.4h). */
  snow?: ManaPool;
  source: string;
  /** "only for Dragon spells · stays until end of turn". */
  label: string;
  /** 'yes': it pays first; 'ask': the engine asks whether this cost counts; 'no': it can't pay for this. */
  pays: 'yes' | 'ask' | 'no';
  /** How much of it this cost takes (for 'yes'). */
  used: number;
}

export interface CountAsk {
  iid: string;
  max: number;
  what: 'sacrifice' | 'activate';
  /** Each one activated is given up for it (Treasures). */
  gives?: true;
  /** For 'activate': the ability (index in the card's record) and its words. */
  index?: number;
  label?: string;
}

/** Triggered abilities' lines in the card's text, in order ("When … / Whenever … / At …"). */
function triggeredLines(text: string | null | undefined): string[] {
  return (text ?? '').split('\n').map((l) => l.replace(/\([^)]*\)/g, '').trim()).filter((l) => /^(When|Whenever|At)\b/.test(l) || /—\s*(When|Whenever|At)\b/.test(l));
}

/**
 * The words for each activated ability of a record, in order: its line of the card's text, or for
 * a mana ability without one (a basic land type's, 305.6) "Add {G}".
 */
function abilityWords(abilities: CardBehaviour['faces'][number]['abilities'], text: string | null | undefined): Map<number, string> {
  const lines = activatedLines(text);
  const out = new Map<number, string>();
  let k = 0;
  abilities.forEach((a, index) => {
    if (a.kind !== 'activated') return;
    // A keyword the engine spelled out (crew, station, reconfigure): named by its keyword, not by a line of text.
    const kw = keywordLabel(a, abilities);
    if (kw) { out.set(index, kw); return; }
    const intrinsic = a.isManaAbility && !(lines[k] ?? '').includes('Add');
    if (intrinsic) {
      const mana = a.effects.flatMap((e) => (e.kind === 'add_mana' ? e.produces : []));
      out.set(index, `{T}: Add ${mana.join(' or ')}`);
    } else out.set(index, lines[k++] ?? `Ability ${k}`);
  });
  return out;
}

/** Activated abilities' lines in the card's text, in order ("{T}: Add {G}."). */
function activatedLines(text: string | null | undefined): string[] {
  return (text ?? '').split('\n').map((l) => l.replace(/\([^)]*\)/g, '').trim()).filter((l) => /^[^"“]*?:\s/.test(l) && !/^(Whenever|When|At)\b/.test(l));
}

/** How long the question waits after another sheet closed (its fade-out), so iOS can present it. */
export const SHEET_SETTLE_MS = 450;

export function useRulesEngine(game: BoardGame, catalog: TableCatalog | null): { game: BoardGame; rules: RulesControls | null } {
  const [error, setError] = useState<string | null>(null);
  const [promptHidden, setPromptHidden] = useState(false);
  /** Bumped by reopenPrompt: the question's sheet is mounted again (iOS can lose a Modal shown over another one). */
  const [promptNonce, setPromptNonce] = useState(0);
  const [abilityPicker, setAbilityPicker] = useState<string | null>(null);
  const [countAsk, setCountAsk] = useState<CountAsk | null>(null);
  const [tapPicker, setTapPicker] = useState<string | null>(null);
  const [payAsk, setPayAsk] = useState<PayAsk | null>(null);
  const [manaSheet, setManaSheet] = useState<string | true | null>(null);
  const [peek, setPeek] = useState<{ iid: string; caption?: string; ability?: string; /** The item's name when no card is at the table (a copy, an ability whose source left). */ name?: string; /** Its other side first. */ turned?: boolean } | null>(null);
  // The step whose notes were dismissed (the snapshot object identifies the step).
  const [dismissed, setDismissed] = useState<unknown>(null);
  const gameRef = useRef(game);
  gameRef.current = game;
  // A table game has no state until it connects.
  const state = game.state as typeof game.state | null;
  const snap = catalog && state ? snapshotOf(state) : null;
  const pendingKey = snap?.pending ? JSON.stringify([snap.pending.kind, snap.pending.seat, snap.pending.text]) : null;
  // Gabo's iPad, 2026-12-12: paying with a creature's mana set off its trigger; the pay sheet closed in the same
  // moment the trigger's question opened, and iOS never showed the question (a Modal presented while another is
  // being dismissed is dropped, though React still counts it as shown). So the question waits until no other
  // engine sheet is open, and SHEET_SETTLE_MS more after the last one closed.
  // (A picker whose card is gone, a token that died meanwhile or a card back in the library, draws nothing: it holds
  // no question back.)
  const there = (iid: string | null) => !!iid && !!state && canSee(state, iid, SEAT);
  const otherSheet = !!(payAsk || manaSheet || there(tapPicker) || there(abilityPicker) || countAsk || peek);
  const sheetWas = useRef(otherSheet);
  const sheetClosedAt = useRef(0);
  if (sheetWas.current && !otherSheet) sheetClosedAt.current = Date.now();
  sheetWas.current = otherSheet;
  const closedFor = Date.now() - sheetClosedAt.current;
  // (Less than nothing: the phone's clock was set back meanwhile. It doesn't wait for the clock to catch up.)
  const settleLeft = otherSheet || closedFor < 0 ? 0 : Math.max(0, SHEET_SETTLE_MS - closedFor);
  const [, settleTick] = useState(0);
  useEffect(() => {
    if (!settleLeft) return;
    const t = setTimeout(() => settleTick((n) => n + 1), settleLeft);
    return () => clearTimeout(t);
  }, [settleLeft]);
  const promptBlocked = otherSheet || settleLeft > 0;
  useEffect(() => setPromptHidden(false), [pendingKey]);
  // A question that comes up over the Mana sheet (which of the floating mana pays a Signet's {1}) closes it: it waited
  // unseen behind it, and every tap on the sheet was refused. (One already asked, "Make mana first", leaves it open.)
  const askedMe = snap?.pending?.seat === SEAT;
  useEffect(() => { if (askedMe) setManaSheet(null); }, [askedMe, pendingKey]);
  // Those pickers are let go, and with the engine off (or a new game, which begins without it) every sheet is: they
  // would come back over the next game, about a card of the last one.
  const running = !!snap;
  const lostTap = !!tapPicker && !there(tapPicker), lostAbility = !!abilityPicker && !there(abilityPicker);
  useEffect(() => { if (lostTap) setTapPicker(null); }, [lostTap]);
  useEffect(() => { if (lostAbility) setAbilityPicker(null); }, [lostAbility]);
  useEffect(() => {
    if (running) return;
    setTapPicker(null); setAbilityPicker(null); setPayAsk(null); setCountAsk(null); setManaSheet(null); setPeek(null);
  }, [running]);

  /** While the ways to cast a card are only being looked at (`payable`): the sheet a way would open comes here, and nothing is done. */
  const looking = useRef<((ask: PayAsk) => void) | null>(null);
  const act = useCallback((action: RulesAction) => {
    if (looking.current) return false;
    if (!catalog) return false;
    // A table game: the server runs the engine; refusals come back as the table's message.
    const remote = gameRef.current.rules;
    if (remote) return remote(action);
    // A solo game against the computer keeps a debug log (components/table/soloLog.ts); no other game has one.
    const { soloLog: log, state: before } = gameRef.current;
    const from = Date.now();
    try {
      const dice = log?.dice();
      const r = rulesStep(before, action, catalog.behaviourOf, dice?.rng);
      if (r.error) {
        setError(r.error);
        log?.refused(before, 'you', action, r.error, Date.now() - from);
        // The answer means it can't be done at all ("No" to "does a card let you cast it?", no legal target whatever the
        // answer): it isn't done, and the question goes, instead of staying up over the words that say why.
        const p = snapshotOf(before)?.pending;
        const q = p?.seat === SEAT ? snapshotOf(before)?.private[String(SEAT)]?.question : undefined;
        if (action.kind === 'answer' && p?.kind === 'replay' && q && (action.answer === false || rulesStep(before, { kind: 'answer', seat: SEAT, answer: defaultAnswer(q) }, catalog.behaviourOf).error)) {
          const drop: RulesAction = { kind: 'cancel', seat: SEAT };
          const out = rulesStep(before, drop, catalog.behaviourOf);
          if (!out.error) { log?.intent({ by: 'you', action: drop, ms: 0 }); gameRef.current.dispatch(out.events); }
        }
        return false;
      }
      setError(null);
      log?.intent({ by: 'you', action, dice, ms: Date.now() - from });
      return gameRef.current.dispatch(r.events);
    } catch (e) {
      log?.refused(before, 'you', action, `threw: ${(e as Error).message}`, Date.now() - from);
      // Never let a tap throw (a thrown error in a handler can close the app): say it instead.
      setError(`The rules engine failed: ${(e as Error).message}. Continue by hand, or undo.`);
      return false;
    }
  }, [catalog]);

  // Switch the engine on once the game is under way (after the mulligans).
  const started = useRef(false);
  useEffect(() => {
    // Once, unless this is a game that hasn't begun its first turn: "New game", or undo to before the engine started
    // (it stayed off for that whole game, and the computer never moved). Switched off by hand mid-game, it stays off.
    const fresh = !game.rules && state?.turn !== undefined && state.turn <= 1 && state.step === undefined;
    if (!catalog || (started.current && !fresh) || state?.phase !== 'playing' || state.rules) return;
    // At a table game only the host's phone switches it on, for everyone.
    if (game.rules && !game.rulesHost) return;
    started.current = true;
    // A table of two or more (a table game, or a game against the computer) gets the table's auto-pass
    // (docs/AUTO_PASS_DESIGN.md §9); solo stays as it was.
    act({ kind: 'start', ...(state.players.length > 1 ? { flow: 'auto' as const } : {}) });
  }, [catalog, state?.phase, state?.rules, state?.turn, state?.step, game.rules, game.rulesHost, act]);

  // Against the computer (two or more seats, all on this phone): nobody can read the hand from how long the
  // table waits, so the default is "stop when I could respond" (Gabo, 2026-12-12: a bounce spell resolved past
  // his free Deflecting Swat). Set once, also for a saved game; a setting he picked is kept.
  const local = !!state && state.players.length > 1 && !game.rules;
  useEffect(() => {
    if (!local || !snap || snap.flow !== 'auto' || snap.pending || snap.passLevel?.[String(SEAT)]) return;
    act({ kind: 'pass_level', seat: SEAT, level: 'respond' });
  }, [local, snap, act]);

  // Moves made by hand: applied as they are; the engine settles what follows.
  const dispatch = useCallback((input: TableEvent | TableEvent[] | null) => {
    const g = gameRef.current;
    // The engine is stuck: moves by hand (Next turn too) happen as they are.
    if (!catalog || !snapshotOf(g.state) || snapshotOf(g.state)?.stuck || !input) return g.dispatch(input);
    const events = Array.isArray(input) ? input : [input];
    // A token's picture is looks only: the engine has nothing to say about it.
    if (events.length && events.every((e) => e.type === 'token_art')) return g.dispatch(input);
    // "Next turn" by hand: the engine walks through the turn's steps instead.
    if (events.length === 1 && events[0].type === 'next_turn') return act({ kind: 'advance', seat: SEAT, until: 'next_turn' });
    if (g.rules) return g.rules({ kind: 'manual', seat: SEAT, events });
    let r: ReturnType<typeof rulesStep>;
    const action: RulesAction = { kind: 'manual', seat: SEAT, events };
    const from = Date.now();
    const dice = g.soloLog?.dice();
    try {
      r = rulesStep(g.state, action, catalog.behaviourOf, dice?.rng);
    } catch (e) {
      g.soloLog?.refused(g.state, 'you', action, `threw: ${(e as Error).message}`, Date.now() - from);
      setError(`The rules engine failed: ${(e as Error).message}. The move was made by hand.`);
      return g.dispatch(input);
    }
    if (r.error) {
      g.soloLog?.refused(g.state, 'you', action, r.error, Date.now() - from);
      // Not what the open question asks for (two of a pile, when one is to be sacrificed): it isn't moved by hand either.
      if (r.asked) { setError(r.error); return false; }
      // An instant or sorcery dragged onto the battlefield is cast; when it can't be cast now, it doesn't land there.
      const e = events[0];
      const tl = e?.type === 'move' && e.to === 'battlefield' && e.iids.length === 1 ? (g.state.defs[g.state.cards[e.iids[0]]?.defId]?.typeLine ?? '') : '';
      if (events.length === 1 && /\b(Instant|Sorcery)\b/.test(tl.split(' — ')[0]) && !/\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test(tl)) {
        setError(`${r.error}. An instant or sorcery isn't a permanent: cast it, or move it to the graveyard by hand.`);
        return false;
      }
      return g.dispatch(input); // the engine can't follow: the move still happens
    }
    g.soloLog?.intent({ by: 'you', action, dice, ms: Date.now() - from });
    return g.dispatch(r.events);
  }, [catalog, act]);

  const abilitiesOf = useCallback((iid: string, asDef?: string | null) => {
    const g = gameRef.current;
    const card = g.state.cards[iid];
    if (!catalog || !card) return [];
    // A face-down card this seat may not look at has no abilities to list (against the computer this phone holds its real card).
    if (card.faceDown && !canSee(g.state, iid, SEAT)) return [];
    const other = asDef && (asDef === card.defId || asDef === card.copyOf) ? asDef : null;
    const def = other ? g.state.defs[other] : shownDef(g.state, card);
    const b = catalog.behaviourOf(other ?? card.copyOf ?? card.defId);
    const face = b?.faces[card.faceIndex] ? card.faceIndex : 0;
    const text = def?.faces?.[card.faceIndex]?.oracleText ?? def?.oracleText;
    const tl = triggeredLines(text);
    const words = abilityWords(b?.faces[face]?.abilities ?? [], text);
    let t = 0;
    const out: { label: string; index: number; face: number; kind: 'triggered' | 'activated' }[] = [];
    (b?.faces[face]?.abilities ?? []).forEach((ab, index) => {
      if (ab.kind === 'triggered') out.push({ label: tl[t++] ?? tw('sa.trigHere', { n: t }), index, face, kind: 'triggered' });
      else if (ab.kind === 'activated' && !ab.isManaAbility) out.push({ label: words.get(index) ?? tw('sa.actHere'), index, face, kind: 'activated' });
    });
    // …and the written-out ones another card gave it, at the engine's numbers.
    const snap = snapshotOf(g.state);
    if (snap && !other && !card.faceDown) for (const x of givenAbilities(g.state, iid, { overlay: snap.overlay, behaviourOf: catalog.behaviourOf })) {
      if (x.ability.kind === 'triggered' || (x.ability.kind === 'activated' && !x.ability.isManaAbility)) out.push({ label: x.text ?? tw('sc.kind.grant'), index: x.index, face: x.face, kind: x.ability.kind });
    }
    return out;
  }, [catalog]);

  const tapAbilities = useCallback((iid: string) => {
    const g = gameRef.current;
    const s = snapshotOf(g.state);
    const card = g.state.cards[iid];
    if (!catalog || !s || !card || card.controller !== SEAT) return [];
    const def = shownDef(g.state, card);
    const b = catalog.behaviourOf(card.copyOf ?? card.defId);
    const face = b?.faces[card.faceIndex] ? card.faceIndex : 0;
    const abilities = b?.faces[face]?.abilities ?? [];
    const words = abilityWords(abilities, def?.faces?.[card.faceIndex]?.oracleText ?? def?.oracleText);
    // (And a written-out {T} ability another card gave it; given mana is on the Mana sheet.)
    const given = givenAbilities(g.state, iid, { overlay: s.overlay, behaviourOf: catalog.behaviourOf }).filter((x) => x.ability.kind === 'activated' && !x.ability.isManaAbility);
    return [...abilities.map((a, index) => ({ a, index, text: words.get(index) })), ...given.map((x) => ({ a: x.ability, index: x.index, text: x.text ?? tw('sc.kind.grant') }))].flatMap(({ a, index, text }) => (a.kind === 'activated' && a.costs.some((c) => c.kind === 'tap')
      ? [{ label: text ?? 'Ability', index, face, mana: a.isManaAbility, cost: a.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('') || undefined,
          disabled: timingProblem({ table: g.state, overlay: s.overlay }, { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain }, catalog.behaviourOf, SEAT, iid, { kind: 'activate', index, face }) ?? undefined }]
      : []));
  }, [catalog]);

  /** Untapped permanents of this phone's seat with a mana ability paid by {T} (and maybe sacrificing itself). */
  const manaSources = useCallback((exclude?: string, payFor?: PayFor): ManaSource[] => {
    const g = gameRef.current;
    const snap = snapshotOf(g.state);
    if (!catalog || !snap) return [];
    // The engine's own finder: the sheet, the computer and the engine never disagree on what can be tapped.
    return strictSources({ table: g.state, overlay: snap.overlay }, catalog.behaviourOf, SEAT, { ...(exclude ? { exclude: [exclude] } : {}), ...(payFor ? { payFor } : {}) });
  }, [catalog]);

  /**
   * The Mana sheet's sources: every permanent this phone's seat controls with a mana ability (not
   * tapped, for a {T} one), grouped when identical; what each makes counted now. A summoning-sick
   * creature's {T} ability shows greyed with why (302.6).
   */
  const floatSources = useCallback((only?: string): FloatSource[] => {
    const g = gameRef.current;
    const s = snapshotOf(g.state);
    if (!catalog || !s) return [];
    const view = { table: g.state, overlay: s.overlay };
    const chars = charsFor(view, catalog.behaviourOf);
    const by = new Map<string, FloatSource>();
    const reluctance = new Map<string, number>();
    // (And the player's own cards that make mana from their hand, Elvish Spirit Guide: only this phone sees them.)
    const inHand = new Set(g.state.players[SEAT]?.zones.hand ?? []);
    for (const iid of [...g.state.players.flatMap((p) => p.zones.battlefield), ...inHand]) {
      const c = g.state.cards[iid];
      if (!c || (!inHand.has(iid) && c.controller !== SEAT) || (only && iid !== only)) continue;
      const def = shownDef(g.state, c);
      const b = withGrantedAbilities(view, catalog.behaviourOf, iid, catalog.behaviourOf(c.copyOf ?? c.defId));
      const face = b?.faces[c.faceIndex] ? c.faceIndex : 0;
      const abilities = b?.faces[face]?.abilities ?? [];
      const words = abilityWords(abilities, def?.faces?.[c.faceIndex]?.oracleText ?? def?.oracleText);
      const typeLine = (chars(iid)?.typeLine ?? def?.typeLine ?? '').split(' — ')[0];
      const section: FloatSource['section'] = /\bLand\b/.test(typeLine) ? 'Lands' : /\bCreature\b/.test(typeLine) ? 'Creatures' : /\bArtifact\b/.test(typeLine) ? 'Artifacts' : 'Other';
      abilities.forEach((a, index) => {
        if (a.kind !== 'activated' || !a.isManaAbility || (a.zone ?? 'battlefield') !== (inHand.has(iid) ? 'hand' : 'battlefield')) return;
        const taps = a.costs.some((x) => x.kind === 'tap' || x.kind === 'untap');
        if (taps && c.tapped && a.costs.some((x) => x.kind === 'tap')) return;
        const yields = manaYields(view, catalog.behaviourOf, SEAT, iid, a.effects);
        const options = yieldColours(yields);
        // "Choose a color" with an amount that depends on it (Nykthos); not a colour chosen as it entered (a Thriving land).
        const chosen = needsChosenColor(a.effects) && !!yields?.some((y) => 'oneOf' in y.made && y.made.labels);
        const boost = (made: ManaPool | null) => (made && a.costs.some((x) => x.kind === 'tap') ? manaFromTapping(view, catalog.behaviourOf, SEAT, iid, made).pools[String(SEAT)] ?? made : made);
        let makes: ManaPool | null;
        let perColor: FloatSource['perColor'];
        if (chosen) {
          perColor = {};
          for (const k of ['W', 'U', 'B', 'R', 'G'] as const) perColor[k] = poolTotal(boost(abilityMana(view, catalog.behaviourOf, SEAT, iid, a.effects, k)) ?? {});
          makes = { any: Math.max(...Object.values(perColor).map((n) => n ?? 0)) };
        } else makes = boost(abilityMana(view, catalog.behaviourOf, SEAT, iid, a.effects));
        const cost = a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('') || undefined;
        const sacrifice = a.costs.some((x) => x.kind === 'sacrifice' && x.what.quantifier === 'this');
        const disabled = taps && summoningSick(view, chars, iid) && !activatesAsThoughHaste(view, catalog.behaviourOf, iid) ? `${def?.name ?? 'It'} has summoning sickness: it can't use {T} abilities yet (302.6)` : undefined;
        const name = def?.name ?? 'A card';
        // A land that is a creature now is its own row (never a plain Forest's).
        const alive = section === 'Lands' ? creatureNow(g.state, iid, { overlay: s.overlay, behaviourOf: catalog.behaviourOf }) : null;
        const key = JSON.stringify([name, index, makes, options, perColor, disabled ?? '', c.isToken ? 't' : '', alive?.key ?? '']);
        const had = by.get(key);
        const dear = inHand.has(iid) ? 0 : tapReluctance(view, chars, iid, a, abilities);
        reluctance.set(`${key}|${iid}`, dear);
        // "Forest ×3": a tap takes the one its player misses least (one that is a creature now, last).
        if (had) { const at = had.iids.findIndex((x) => (reluctance.get(`${key}|${x}`) ?? 0) > dear); had.iids.splice(at < 0 ? had.iids.length : at, 0, iid); return; }
        by.set(key, { key, iids: [iid], index, face, name, label: words.get(index) ?? 'Add mana', makes, ...(chosen ? { options: ['W', 'U', 'B', 'R', 'G'] as ManaKey[], perColor } : options.length ? { options } : {}), ...(cost ? { cost } : {}), ...(sacrifice ? { sacrifice } : {}), ...(a.costs.some((x) => x.kind !== 'tap' && !(x.kind === 'sacrifice' && x.what.quantifier === 'this')) ? { costly: true as const } : {}), section, ...(alive ? { alive: true } : {}), ...(disabled ? { disabled } : {}) });
      });
    }
    // (Inside a section, the order mana is tapped in for you: tapReluctance.)
    const dearOf = (r: FloatSource) => reluctance.get(`${r.key}|${r.iids[0]}`) ?? 0;
    const order = ['Lands', 'Creatures', 'Artifacts', 'Other'];
    return [...by.values()].sort((x, y) => order.indexOf(x.section) - order.indexOf(y.section) || Number(!!x.alive) - Number(!!y.alive) || (x.disabled ? 1 : 0) - (y.disabled ? 1 : 0) || dearOf(x) - dearOf(y));
  }, [catalog]);

  const castOrActivateRef = useRef<((a: { kind: 'cast' | 'activate'; iid: string; index?: number; face?: number }) => void) | null>(null);
  const floatMana = useCallback((src: FloatSource, color?: ManaKey) => {
    const iid = src.iids.find((x) => gameRef.current.state.cards[x] && !gameRef.current.state.cards[x].tapped) ?? src.iids[0];
    if (!iid) return false;
    // "{1}, {T}: Add …": the {1} is asked for first (the pay sheet), like any activation cost.
    if (src.cost) { castOrActivateRef.current?.({ kind: 'activate', iid, index: src.index, face: src.face }); return true; }
    return act({ kind: 'activate', seat: SEAT, iid, index: src.index, face: src.face, ...(color ? { color } : {}) });
  }, [act]);

  /**
   * What is left of a cost once the floating mana tied to this kind of spell or ability has paid its
   * part (106.6: the engine spends it first), with the line that says so for the sheet.
   */
  const afterTied = useCallback((parts: CostParts, payFor?: PayFor, sources: ManaSource[] = []): { parts: CostParts; lines: string[]; tied: TiedLine[] } => {
    const g = gameRef.current;
    const s = snapshotOf(g.state);
    const tied = tiedOf(s, SEAT);
    if (!catalog || !s || !tied.length) return { parts, lines: [], tied: [] };
    const view = { table: g.state, overlay: s.overlay };
    const shown: TiedLine[] = tied.map((t) => {
      const may = tiedMayPay(view, catalog.behaviourOf, t, SEAT, payFor);
      return { mana: t.mana, ...(t.snow ? { snow: t.snow } : {}), source: t.source, label: tiedLabel(t), pays: may === true ? 'yes' : may === null ? 'ask' : 'no', used: 0 };
    });
    // As the engine pays (601.2h): it goes first, on the symbols the floating mana and the sources can't pay.
    const pays = shown.filter((l) => l.pays === 'yes');
    const paid = payLots(pays.map((l) => withSnow(l.mana, l.snow)!), parts, [...poolUnits(s.pool?.[String(SEAT)]), ...sources.flatMap(unitsOf)]);
    pays.forEach((l, k) => { l.used = paid.used[k]; });
    return { parts: paid.rest, lines: pays.filter((l) => l.used).map((l) => `− ${l.used} (${poolText(l.mana)} from ${l.source})`), tied: shown };
  }, [catalog]);

  /** 106.6: what this sheet pays for, as the sources and the mana kept apart are asked. */
  const paysFor = useCallback((ask: PayAsk): PayFor | undefined => {
    if (ask.kind === 'turn_up') return { kind: 'face_up', iid: ask.iid };
    if (ask.kind === 'unlock' || ask.faceDown) return undefined;
    const { state } = gameRef.current, def = state.defs[state.cards[ask.iid]?.defId ?? ''];
    const typeLine = ask.backFace ? def?.faces?.[1]?.typeLine ?? '' : ask.half === 0 || ask.half === 1 ? halvesOf(def)?.[ask.half]?.typeLine : undefined;
    return { kind: ask.kind === 'cast' ? 'spell' : 'ability', iid: ask.iid, ...(typeLine !== undefined ? { typeLine } : {}) };
  }, []);

  /** The sheet's cost worked out again after X or an optional additional cost changed on it (601.2f). */
  const repriced = useCallback((ask: PayAsk, x: number | undefined, extras: PayAsk['extras']): PayAsk => {
    const g = gameRef.current;
    const s = snapshotOf(g.state);
    if (!catalog || !s) return ask;
    // A spell: its whole cost again (reductions apply to the generic part, X included, 601.2f); an ability: its mana cost with X.
    const askDef = g.state.defs[g.state.cards[ask.iid]?.defId ?? ''];
    const halfNow = ask.half === undefined ? null : halvesOf(askDef);
    const byLife = ask.kind === 'cast' && paidWithLife({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, ask.iid);
    const instead = byLife ? { mana: '{0}', label: '' } : ask.alt ?? (ask.backFace ? { mana: ask.cost, label: ask.backFace.name } : halfNow ? { mana: (ask.half === 'fuse' ? halfNow.map((h) => h.manaCost ?? '').join('') : halfNow[ask.half as 0 | 1].manaCost) || '{0}', label: askDef?.name ?? '' }
      : mayPlayNow({ table: g.state, overlay: s.overlay }, catalog.behaviourOf).some((m) => m.seat === SEAT && m.free && m.iids.includes(ask.iid)) ? { mana: '{0}', label: '' } : undefined);
    const part = spellPart(askDef, { back: !!ask.backFace, half: ask.half, alt: ask.alt?.alt });
    const sc = ask.kind === 'cast' ? spellCost({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, ask.iid, x ?? 0, instead, sheetExtras(ask, extras), part ? { spell: part } : {}) : (() => {
      const card = g.state.cards[ask.iid];
      const ab = card ? catalog.behaviourOf(card.copyOf ?? card.defId)?.faces[ask.face ?? card.faceIndex]?.abilities[ask.index ?? -1] : undefined;
      const now = ab?.kind === 'activated' ? activationTotal({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, ask.iid, ab, x ?? 0) : null;
      return now ? { parts: parseCost(now.mana), lines: [now.why] } : { parts: parseCost(ask.cost, x ?? 0), lines: [ask.cost] };
    })();
    if (!sc) return ask;
    const view = { table: g.state, overlay: s.overlay };
    const byLife2 = lifeRows(view, catalog.behaviourOf, sc.parts, ask.life ?? 0, countsOf(ask.byLife));
    const left = afterTied(paidByLife(sc.parts, countsOf(byLife2)).parts, paysFor(ask), ask.sources);
    const suggested = proposed(view, catalog.behaviourOf, ask.iid, left.parts, ask.sources, poolOf(s, SEAT), ask.kind === 'cast', part ?? undefined);
    return { ...ask, ...(x !== undefined ? { x } : {}), ...(extras ? { extras } : {}), byLife: byLife2.length ? byLife2 : undefined, ...(ask.helps ? { helps: helpsOf(view, catalog.behaviourOf, ask.iid, left.parts, part ?? undefined) } : {}), parts: left.parts, lines: [...sc.lines, ...left.lines], total: costTotal(left.parts), suggested, ...(left.tied.length ? { tied: left.tied } : {}) };
  }, [catalog, afterTied, paysFor]);

  /** The pay sheet of a cost asked for while something resolves (118.12, 608.2g), for the question itself to draw. */
  const resolvePay = useCallback((q: Question, x: number): PayAsk | null => {
    const g = gameRef.current;
    const s = snapshotOf(g.state);
    if (!catalog || !s || q.kind !== 'pay' || !q.mana) return null;
    const payFor: PayFor = { kind: q.mana.spell ? 'spell' : 'resolution', iid: q.mana.iid ?? '' };
    const hasX = /\{X\}/i.test(q.mana.cost);
    const view = { table: g.state, overlay: s.overlay };
    const o = { payFor, ...(q.mana.exclude ? { exclude: q.mana.exclude } : {}) };
    const pool = poolOf(s, SEAT);
    const parts = parseCost(q.mana.cost, x);
    let sources = sourcesFor(view, catalog.behaviourOf, SEAT, parts, pool, o);
    const left = afterTied(parts, payFor, sources);
    const lifeParts = left.parts.hybrid.some((h) => h.includes('life')) ? withoutPhyrexian(left.parts, q.mana.life ?? 0) : undefined;
    let suggested = suggestSources(pool, left.parts, sources);
    if (!suggested && lifeParts) { sources = sourcesFor(view, catalog.behaviourOf, SEAT, lifeParts, pool, o); suggested = costTotal(lifeParts) ? suggestSources(pool, lifeParts, sources) : []; }
    return { kind: 'resolve', iid: q.mana.iid ?? '', cost: q.mana.cost, parts: left.parts, sources, suggested: suggested ? suggested.map((y) => y.iid) : null, total: costTotal(left.parts), lines: [q.mana.cost, ...left.lines], ...(hasX ? { x, xMin: 0 } : {}), ...(left.tied.length ? { tied: left.tied } : {}), ...(lifeParts ? { lifeParts } : {}) };
  }, [catalog, afterTied]);

  /** The pay sheet for a spell with {X}: X changed on the sheet, the cost worked out again. */
  const setPayX = useCallback((xAsked: number) => {
    setPayAsk((ask) => (!ask || ask.x === undefined ? ask : repriced(ask, Math.max(ask.xMin ?? 0, xAsked), ask.extras)));
  }, [repriced]);

  /** 601.2b: an optional additional cost (kicker, multikicker, offspring, replicate, squad) paid `count` times on the sheet. */
  const setPayExtra = useCallback((key: OptionalCost['key'], count: number) => {
    setPayAsk((ask) => (!ask?.extras ? ask : repriced(ask, ask.x, ask.extras.map((o) => (o.key === key ? { ...o, count: Math.max(0, Math.min(o.max, count)) } : o)))));
  }, [repriced]);

  /** 601.2b: tap a mode on the sheet: chosen or not (at most its maximum; every mode with entwine); the total follows. */
  const togglePayMode = useCallback((mode: number) => {
    setPayAsk((ask) => {
      if (!ask?.modes) return ask;
      const m = ask.modes;
      const most = m.entwine ? m.modes : m.max;
      const on = m.picked.includes(mode);
      // 700.2a: a mode with no legal target can't be chosen (greyed on the sheet with why).
      if (!on && m.unavailable?.[String(mode)]) return ask;
      // Choose one: a tap moves the choice. Otherwise a mode is added while there's room.
      const picked = on ? m.picked.filter((k) => k !== mode) : most === 1 ? [mode] : m.picked.length < most ? [...m.picked, mode].sort((a, b) => a - b) : m.picked;
      return repriced({ ...ask, modes: { ...m, picked } }, ask.x, ask.extras);
    });
  }, [repriced]);

  /** 601.2b: the option chosen on the sheet for a "one of" additional cost; a mana option is part of the total (601.2f). */
  const setPayChoice = useCallback((option: number) => {
    setPayAsk((ask) => (!ask?.choice?.options[option] ? ask : repriced({ ...ask, choice: { ...ask.choice, pick: option } }, ask.x, ask.extras)));
  }, [repriced]);

  /** What it costs more if it targets that permanent, counted in the total or not. */
  const togglePayTarget = useCallback((index: number) => {
    setPayAsk((ask) => (!ask?.ifTargets?.[index]?.mana ? ask : repriced({ ...ask, ifTargets: ask.ifTargets.map((t, k) => (k === index ? { ...t, on: !t.on } : t)) }, ask.x, ask.extras)));
  }, [repriced]);

  /** 107.4f: so many of its Phyrexian symbols of one kind paid with 2 life each: they come off the mana (601.2b, 601.2f). */
  const setPayLife = useCallback((key: string, count: number) => {
    setPayAsk((ask) => (!ask?.byLife ? ask : repriced({ ...ask, byLife: ask.byLife.map((o) => (o.key === key ? { ...o, count: Math.max(0, Math.min(o.max, count)) } : o)) }, ask.x, ask.extras)));
  }, [repriced]);

  /** 702.119c: the permanent chosen on the sheet to sacrifice for emerge; its mana value comes off the total. */
  const setPayEmerge = useCallback((iid: string | null) => {
    setPayAsk((ask) => (!ask?.emerge ? ask : repriced({ ...ask, emerge: { ...ask.emerge, ...(iid ? { pick: iid } : { pick: undefined }) } }, ask.x, ask.extras)));
  }, [repriced]);

  /** Set by a Cast row of a card that can be cast more than one way: the cast that follows opens the mana sheet even when nothing is due, and the sheet offers the ways. */
  const chosenWay = useRef<string | null>(null);
  const payRef = useRef<((ask: PayAsk, how: PayHow) => void) | null>(null);
  const cardActionsRef = useRef<((iid: string) => CardAction[]) | null>(null);
  /** The pay sheet, unless the cast has one sensible payment and nothing to choose: then it is paid so, at once (payAtOnce.ts). */
  const askPay = useCallback((ask: PayAsk) => {
    if (looking.current) { looking.current(ask); return; }
    const { state } = gameRef.current, snap = snapshotOf(state);
    const sources = snap && catalog ? payAtOnce(ask, snap, { table: state, overlay: snap.overlay }, catalog.behaviourOf, SEAT) : null;
    // (Two or more ways to cast it, this one picked by name: the sheet, which offers the others.)
    if (sources && (cardActionsRef.current?.(ask.iid) ?? []).filter((x) => !x.disabled && /^Cast( |$)/.test(x.label)).length < 2) { payRef.current?.(ask, { sources }); return; }
    setPayAsk(ask);
  }, [catalog]);
  const castOrActivate = useCallback((a: { kind: 'cast' | 'activate'; iid: string; index?: number; face?: number; alt?: AltCost; half?: 0 | 1 | 'fuse'; faceDown?: 'morph' | 'megamorph' | 'disguise'; backFace?: boolean }) => {
    const g = gameRef.current;
    const s = snapshotOf(g.state);
    const card = g.state.cards[a.iid];
    const way = a.kind === 'cast' ? chosenWay.current : null;
    chosenWay.current = null;
    if (!catalog || !s || !card) return;
    // 702.37c / 702.168a: face down for {3}, nothing else about the card counts.
    if (a.kind === 'cast' && a.faceDown) {
      const fd = spellCost({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, a.iid, 0, null, [], { faceDown: true });
      // Mana kept apart that may pay for anything (it only stays longer) pays first, as the engine spends it.
      const sources = manaSources();
      const left = afterTied(fd?.parts ?? parseCost('{3}'), undefined, sources);
      const parts = left.parts;
      const go = () => act({ kind: 'cast', seat: SEAT, iid: a.iid, info: { faceDown: a.faceDown } });
      if (!way && (!costTotal(parts) || payFromPool(poolOf(s, SEAT), parts))) { go(); return; }
      const suggested = suggestSources(poolOf(s, SEAT), parts, sources);
      askPay({ kind: 'cast', iid: a.iid, ...(way ? { way } : {}), faceDown: a.faceDown, cost: '{3}', whole: fd?.parts ?? parseCost('{3}'), parts, sources, suggested: suggested ? suggested.map((x) => x.iid) : null, total: costTotal(parts), lines: ['{3} (face down)', ...(fd && fd.lines.length > 1 ? fd.lines.slice(1) : []), ...left.lines], ...(left.tied.length ? { tied: left.tied } : {}) });
      return;
    }
    // 712.11b: a modal double-faced card cast as its back face: that face's own name and mana cost.
    if (a.kind === 'cast' && a.backFace) {
      const def = g.state.defs[card.defId];
      const back = def?.faces?.[1];
      const go = (pay?: Payment) => act({ kind: 'cast', seat: SEAT, iid: a.iid, info: { face: 1 }, ...(pay ? { pay } : {}) });
      // A deck loaded before the faces carried their costs: the engine can't know it; the player pays by hand.
      if (!back?.manaCost) { go(); return; }
      const payFor: PayFor = { kind: 'spell', iid: a.iid, typeLine: back.typeLine ?? '' };
      // 601.2f, 712.6e: with commander tax and every cost change that fits that face.
      const backCost = paidWithLife({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, a.iid) ? '{0}' : back.manaCost;
      const xBack = /\{X\}/.test(backCost) ? 0 : undefined;
      const sc = spellCost({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, a.iid, 0, { mana: backCost, label: back.name }, [], { spell: spellPart(def, { back: true }) });
      const taxes = taxesOf(sc?.ifTargets, catalog.behaviourOf(card.copyOf ?? card.defId), 1);
      const sources = manaSources(undefined, payFor);
      const left = afterTied(sc?.parts ?? parseCost(backCost), payFor, sources);
      const lines = [...(sc?.lines ?? [backCost]), ...left.lines];
      if (!way && xBack === undefined && !taxes?.some((t) => t.mana) && (!costTotal(left.parts) || payFromPool(poolOf(s, SEAT), left.parts))) { go(); return; }
      const forIt = sourcesFor({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, left.parts, poolOf(s, SEAT), { payFor });
      const suggested = suggestSources(poolOf(s, SEAT), left.parts, forIt);
      askPay({ kind: 'cast', iid: a.iid, ...(way ? { way } : {}), backFace: { name: back.name }, ...(taxes ? { ifTargets: taxes } : {}), ...(xBack !== undefined ? { x: xBack } : {}), cost: backCost, parts: left.parts, sources: forIt, suggested: suggested ? suggested.map((x) => x.iid) : null, total: costTotal(left.parts), lines, ...(left.tied.length ? { tied: left.tied } : {}) });
      return;
    }
    const go = (pay?: { sources?: { iid: string; index: number }[]; self?: boolean }) => (a.kind === 'cast'
      ? act({ kind: 'cast', seat: SEAT, iid: a.iid, ...(pay ? { pay } : {}), ...(a.alt || a.half !== undefined ? { info: { ...(a.alt ? { alt: a.alt.alt, ...(a.alt.alt === 'warp' || a.alt.alt === 'blitz' ? { altCost: a.alt.mana } : {}) } : {}), ...(a.half !== undefined ? { half: a.half } : {}) } } : {}) })
      : act({ kind: 'activate', seat: SEAT, iid: a.iid, index: a.index!, face: a.face, ...(pay ? { pay } : {}) }));
    const def = g.state.defs[card.defId];
    let cost: string | null = null;
    let lines: string[] = [];
    let parts = parseCost('');
    let extras: PayAsk['extras'];
    let modes: PayAsk['modes'];
    let emerge: PayAsk['emerge'];
    let choice: PayAsk['choice'];
    let ifTargets: PayAsk['ifTargets'];
    // {X}: the sheet has an X stepper (107.3); the cost follows it. A spell's, or an ability's ({X}{R}{G}, {T}).
    const abilityCost = a.kind === 'activate' ? (() => {
      const ab = catalog.behaviourOf(card.copyOf ?? card.defId)?.faces[a.face ?? card.faceIndex]?.abilities[a.index!];
      return ab?.kind === 'activated' ? ab.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('') : '';
    })() : '';
    // "Without paying its mana cost" (a plotted card, 702.170d; a free grant, 118.9): only its mana cost is waived (X is 0, 107.3b).
    // ("Pay life equal to its mana value rather than its mana cost": no mana for it either, whichever half is cast.)
    const byLife = a.kind === 'cast' && paidWithLife({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, a.iid);
    const freeGrant = byLife || (a.kind === 'cast' && !a.alt && a.half === undefined && mayPlayNow({ table: g.state, overlay: s.overlay }, catalog.behaviourOf).some((m) => m.seat === SEAT && m.free && m.iids.includes(a.iid)));
    const hasX = a.kind === 'cast' ? !a.alt && !freeGrant && /\{X\}/.test(def?.manaCost ?? '') : /\{X\}/.test(abilityCost);
    const xMin = hasX && xCantBeZero(def) ? 1 : 0;
    if (a.kind === 'cast') {
      const halves = a.half !== undefined ? halvesOf(def) : null;
      const halfCost = halves ? (a.half === 'fuse' ? halves.map((h) => h.manaCost ?? '').join('') : halves[a.half as 0 | 1].manaCost) : null;
      const sc = spellCost({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, a.iid, xMin, a.alt ?? (halfCost && !byLife ? { mana: halfCost, label: def.name } : freeGrant ? { mana: '{0}', label: def.name } : null), [], (() => { const part = spellPart(def, { half: a.half, alt: a.alt?.alt }); return part ? { spell: part } : {}; })());
      if (!sc) { go(); return; }
      ifTargets = taxesOf(sc.ifTargets, catalog.behaviourOf(card.copyOf ?? card.defId), typeof a.half === 'number' && layoutOf(def) !== 'room' ? a.half : 0);
      // 601.2b: optional additional costs (kicker, squad, …) are announced on the sheet, so it opens even when nothing else is due.
      const opts = a.half === undefined ? optionalCosts({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, a.iid) : [];
      if (opts.length) extras = opts.map((o) => ({ ...o, count: 0 }));
      // 601.2b before 601.2f: modes whose costs make the total (escalate, spree, tiered, entwine) are chosen on the sheet.
      const mc = a.half === undefined && a.alt?.alt !== 'overload' ? modalCostsOf(catalog.behaviourOf, card.copyOf ?? card.defId) : null;
      if (mc) {
        const sp = catalog.behaviourOf(card.copyOf ?? card.defId)?.faces[0]?.abilities.find((x) => x.kind === 'spell');
        const modal = sp?.kind === 'spell' ? sp.effects.find((e) => e.kind === 'choose_modes') : undefined;
        const spIndex = catalog.behaviourOf(card.copyOf ?? card.defId)?.faces[0]?.abilities.findIndex((x) => x.kind === 'spell') ?? -1;
        const unavailable = spIndex >= 0 ? targetCheck(g.state, catalog.behaviourOf, SEAT, a.iid, 0, spIndex).unavailable : {};
        modes = { ...mc, words: modeWords(def?.oracleText, modal?.kind === 'choose_modes' ? modal.modes : []), picked: [], ...(Object.keys(unavailable).length ? { unavailable } : {}) };
      }
      // 601.2b before 601.2f: "discard a card or pay {5}": which one makes the total, so it is chosen on the sheet.
      const cc = a.half === undefined ? costChoiceOf(catalog.behaviourOf, card.copyOf ?? card.defId) : null;
      if (cc) choice = cc;
      // 702.119c: emerge: what to sacrifice is chosen with the cost, on the sheet; its mana value comes off.
      if (a.alt?.alt === 'emerge') {
        const view = { table: g.state, overlay: s.overlay };
        emerge = { from: a.alt.emergeFrom ?? 'creature', among: emergeChoices(view, catalog.behaviourOf, SEAT, a.alt.emergeFrom).map((c) => ({ iid: c.iid, name: shownDef(g.state, g.state.cards[c.iid])?.name ?? '?', manaValue: c.manaValue })) };
      }
      cost = sc.printed;
      parts = sc.parts;
      lines = sc.lines;
    } else {
      const b = catalog.behaviourOf(card.copyOf ?? card.defId);
      const ab = b?.faces[a.face ?? card.faceIndex]?.abilities[a.index!];
      // A mana ability with a mana cost of its own (a Signet's {1}) is paid like any other cost, before it makes mana.
      if (ab?.kind === 'activated') cost = ab.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('');
      // 702.193, 602.2b: power-up the turn its permanent entered, "costs {1} less to activate for each …": the sheet shows what the engine will charge.
      // 601.2f: and what other permanents change ("activated abilities of … cost {1} less to activate"), all in one total.
      const now = ab?.kind === 'activated' ? activationTotal({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, a.iid, ab, xMin) : null;
      if (now) { if (!hasX) cost = now.mana; parts = parseCost(now.mana); lines = [now.why]; } else parts = parseCost(cost ?? '', xMin);
    }
    // Floating mana that may only pay for this kind of thing pays first (106.6): the sheet shows what is left.
    // The spell as cast: a half has only its own types (709.3b), so mana "only for creature spells" doesn't pay for an Adventure.
    const halfType = a.kind === 'cast' && (a.half === 0 || a.half === 1) ? halvesOf(def)?.[a.half]?.typeLine : undefined;
    const payFor: PayFor = { kind: a.kind === 'cast' ? 'spell' : 'ability', iid: a.iid, ...(halfType ? { typeLine: halfType } : {}) };
    // (With the ability of each that this cost needs: a land's coloured mana, when that is the one that may pay for it.)
    const sources = sourcesFor({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, parts, poolOf(s, SEAT), { ...(a.kind === 'activate' ? { exclude: [a.iid] } : {}), payFor });
    // 107.4f: its Phyrexian symbols are shown with the ways to pay each: with mana, unless the mana there is can't, and life can.
    const view = { table: g.state, overlay: s.overlay };
    const life = lifeIn(a, catalog.behaviourOf(card.copyOf ?? card.defId), card.faceIndex, byLife ? def?.manaValue ?? 0 : 0);
    let rows = lifeRows(view, catalog.behaviourOf, parts, life, {});
    if (rows.length) {
      const whole = parts, pays = (r: typeof rows) => { const p = paidByLife(whole, countsOf(r)).parts; return !costTotal(p) || !!autoPayment(view, catalog.behaviourOf, SEAT, p, { pool: poolOf(s, SEAT), tied: tiedOf(s, SEAT) }, { ...(a.kind === 'activate' ? { exclude: [a.iid] } : {}), payFor }); };
      for (let now = rows; ;) {
        // (The least life that will do: one kind may be what the mana there can't make.)
        if (pays(now)) { rows = now.reduce((all, _, i) => { for (let out = all; ;) { const less = out.map((r, j) => (j === i ? { ...r, count: r.count - 1 } : r)); if (less[i].count < 0 || !pays(less)) return out; out = less; } }, now); break; }
        const k = now.findIndex((r) => r.count < r.max);
        const next = k < 0 ? null : now.map((r, i) => (i === k ? { ...r, count: r.count + 1 } : r));
        if (!next || cantPayLife(view, catalog.behaviourOf, SEAT, life + 2 * next.reduce((n, r) => n + r.count, 0))) break;
        now = next;
      }
      parts = paidByLife(whole, countsOf(rows)).parts;
    }
    const left = afterTied(parts, payFor, sources);
    parts = left.parts;
    lines = [...lines, ...left.lines];
    const helps = a.kind === 'cast' ? helpsOf(view, catalog.behaviourOf, a.iid, parts, spellPart(def, { half: a.half, alt: a.alt?.alt }) ?? undefined) : [];
    const free = a.kind === 'cast' && !byLife && (freeGrant || (!!a.alt && a.alt.mana === '{0}' && !a.alt.costs.length && !a.alt.ofManaCost));
    // Nothing to pay, or the floating mana covers it: one tap, no sheet.
    // (…unless the card can be cast more than one way: then the sheet opens, to choose.)
    if (!way && !rows.length && !hasX && !extras && !modes && !emerge && !choice && !ifTargets?.some((t) => t.mana) && (!cost || !costTotal(parts) || payFromPool(poolOf(s, SEAT), parts))) { go(); return; }
    const suggested = proposed(view, catalog.behaviourOf, a.iid, parts, sources, poolOf(s, SEAT), !!helps.length, spellPart(def, { half: a.half, alt: a.alt?.alt }) ?? undefined);
    const { backFace: _back, ...what } = a; // (the back face took its own path above)
    void _back;
    // From the Mana sheet (a Signet's own {1}): that sheet goes, an iPhone shows one at a time (GoldfishTable, `payHeld`).
    if (!looking.current) setManaSheet(null);
    askPay({ ...what, ...(way ? { way } : {}), ...(rows.length ? { byLife: rows } : {}), ...(life ? { life } : {}), ...(free ? { free } : {}), ...(helps.length ? { helps } : {}), cost: cost ?? '', parts, sources, suggested, total: costTotal(parts), lines, ...(hasX ? { x: xMin, xMin } : {}), ...(left.tied.length ? { tied: left.tied } : {}), ...(extras ? { extras } : {}), ...(modes ? { modes } : {}), ...(emerge ? { emerge } : {}), ...(choice ? { choice } : {}), ...(ifTargets ? { ifTargets } : {}) });
  }, [catalog, act, manaSources, afterTied, askPay]);

  castOrActivateRef.current = castOrActivate;

  /** Of these ways to cast a card, those the rules let be paid now, all of it: with the mana there is, for free, with life or convoke. */
  const payable = useCallback((rows: CardAction[]): { row: CardAction; ask: PayAsk }[] => {
    const g = gameRef.current, s = snapshotOf(g.state);
    if (!catalog || !s) return [];
    const view = { table: g.state, overlay: s.overlay }, chars = charsFor(view, catalog.behaviourOf);
    const covered = (a: PayAsk) => a.suggested !== null || !a.total;
    const pays = (a: PayAsk): boolean => {
      if (a.alt && costProblem(a.alt.costs, { view: g.state, ev: view, chars, seat: SEAT, sourceIid: a.iid })) return false;
      if (a.life && cantPayLife(view, catalog.behaviourOf, SEAT, a.life)) return false;
      // (What makes its total is chosen on the sheet: one of those choices has to be payable.)
      if (a.emerge) return a.emerge.among.some((c) => covered(repriced({ ...a, emerge: { ...a.emerge!, pick: c.iid } }, a.x, a.extras)));
      if (a.choice) return a.choice.options.some((_, k) => covered(repriced({ ...a, choice: { ...a.choice!, pick: k } }, a.x, a.extras)));
      if (a.modes?.min) return a.modes.words.some((_, k) => !a.modes!.unavailable?.[String(k)] && covered(repriced({ ...a, modes: { ...a.modes!, picked: [k] } }, a.x, a.extras)));
      return covered(a);
    };
    const named = chosenWay.current, seen: { row: CardAction; ask: PayAsk }[] = [];
    try {
      for (const row of rows) if (!row.disabled) { looking.current = (ask) => { seen.push({ row, ask }); }; chosenWay.current = row.label; row.onPress(); }
    } finally { looking.current = null; chosenWay.current = named; }
    return seen.filter((x) => pays(x.ask));
  }, [catalog, repriced]);
  /** The way the sheet opens on: the first (the plain one) when it can be paid, else a free one, else another that can, one with no other cost before the rest. */
  const openingWay = useCallback((rows: CardAction[]): CardAction => {
    const can = payable(rows);
    return (can.find((x) => x.row === rows[0]) ?? can.find((x) => x.ask.free) ?? can.find((x) => !x.ask.alt?.costs.length && !x.ask.life) ?? can[0])?.row ?? rows[0];
  }, [payable]);
  /** A way to cast picked on the mana sheet: the sheet stays, now for that way. */
  const castVia = useCallback((row: CardAction) => { chosenWay.current = row.label; try { row.onPress(); } finally { chosenWay.current = null; } }, []);
  const payableWays = useCallback((rows: CardAction[]) => payable(rows).map((x) => x.row.label), [payable]);
  const manaFirst = useCallback((ask: PayAsk): ManaFirst[] => {
    const { state } = gameRef.current, s = snapshotOf(state);
    if (!catalog || !s) return [];
    const view = { table: state, overlay: s.overlay }, have = { pool: poolOf(s, SEAT), tied: tiedOf(s, SEAT) };
    return floatSources().filter((f) => f.costly && !f.disabled && f.makes && poolTotal(f.makes)).flatMap((f) => {
      const iids = f.iids.filter((x) => x !== ask.iid);
      const c = state.cards[iids[0]];
      const a = c && withGrantedAbilities(view, catalog.behaviourOf, iids[0], catalog.behaviourOf(c.copyOf ?? c.defId))?.faces[f.face]?.abilities[f.index];
      if (a?.kind !== 'activated' || !manaUsableFor(view, catalog.behaviourOf, SEAT, iids[0], a.effects, paysFor(ask))) return [];
      const unpaid = !!f.cost && !autoPayment(view, catalog.behaviourOf, SEAT, parseCost(f.cost), have, { exclude: [iids[0]], payFor: { kind: 'ability', iid: iids[0] } });
      return [{ ...f, iids, ...(unpaid ? { unpaid } : {}) }];
    });
  }, [catalog, floatSources, paysFor]);

  /** A pay sheet left to make mana first: it comes back once the table has moved on from `seen` with nothing asked (118.3a, 605.3a). */
  const comeBack = useRef<{ ask: PayAsk; seen: unknown } | null>(null);
  const useFirst = useCallback((ask: PayAsk, src: ManaFirst) => {
    comeBack.current = { ask, seen: gameRef.current.state.rules };
    // (No colour named: the engine asks what the ability leaves to choose, before anything is paid.)
    floatMana(src);
  }, [floatMana]);
  /** The same sheet on the table as it is now: what is floating, what is still untapped, what is left to pay. */
  const again = useCallback((was: PayAsk): PayAsk | null => {
    const { state } = gameRef.current, s = snapshotOf(state);
    if (!catalog || !s || !state.cards[was.iid]) return null;
    const { tied: _t, ...ask } = was;
    void _t;
    const view = { table: state, overlay: s.overlay }, pool = poolOf(s, SEAT), payFor = paysFor(was);
    const from = (parts: CostParts) => sourcesFor(view, catalog.behaviourOf, SEAT, parts, pool, { ...(ask.kind === 'cast' ? {} : { exclude: [ask.iid] }), ...(payFor ? { payFor } : {}) });
    if (!ask.whole) return repriced({ ...ask, sources: from(repriced({ ...ask, sources: [] }, ask.x, ask.extras).parts) }, ask.x, ask.extras);
    const left = afterTied(ask.whole, payFor, from(ask.whole)), sources = from(left.parts);
    const suggested = suggestSources(pool, left.parts, sources);
    return { ...ask, parts: left.parts, sources, suggested: suggested ? suggested.map((x) => x.iid) : null, total: costTotal(left.parts), ...(left.tied.length ? { tied: left.tied } : {}) };
  }, [catalog, repriced, afterTied, paysFor]);
  useEffect(() => {
    const back = comeBack.current;
    if (!back) return;
    if (!snap) { comeBack.current = null; return; }
    // The ability's own cost is being asked for; or nothing has happened yet (a table game: the server hasn't answered).
    if (payAsk && !sameSheet(payAsk, back.ask)) return;
    // What the ability asks (which colour, what to sacrifice) comes up where the sheet was.
    if (snap.pending) { if (payAsk) setPayAsk(null); return; }
    if (payAsk && snap === back.seen) return;
    comeBack.current = null;
    setPayAsk(again(payAsk ?? back.ask));
  }, [snap, payAsk, again]);
  /** Closing the sheet of an ability used first goes back to the sheet it was opened from. */
  const closePay = useCallback(() => {
    const back = comeBack.current;
    comeBack.current = null;
    setPayAsk((now) => (back && now && !sameSheet(now, back.ask) ? back.ask : null));
  }, []);

  const pay = useCallback((ask: PayAsk, how: PayHow) => {
    // (Back to the sheet this one was opened from in the same moment: an iPhone drops a sheet that comes up while one goes away.)
    const back = comeBack.current && !sameSheet(ask, comeBack.current.ask) ? comeBack.current : null;
    comeBack.current = back && { ask: back.ask, seen: gameRef.current.state.rules };
    setPayAsk(back ? back.ask : null);
    const sources = (how.sources ?? []).flatMap((iid) => { const s = ask.sources.find((x) => x.iid === iid); return s ? [{ iid, index: s.index, ...(how.colors?.[iid] ? { color: how.colors[iid] } : {}) }] : []; });
    const p = how.self ? { self: true } : { sources, ...(how.short ? { short: how.short } : {}), ...(ask.byLife ? { byLife: countsOf(ask.byLife) } : {}) };
    if (ask.kind === 'turn_up') { act({ kind: 'turn_face_up', seat: SEAT, iid: ask.iid, pay: p }); return; }
    if (ask.kind === 'unlock') { act({ kind: 'unlock', seat: SEAT, iid: ask.iid, door: ask.door, pay: p }); return; }
    if (ask.kind === 'cast' && ask.faceDown) { act({ kind: 'cast', seat: SEAT, iid: ask.iid, pay: p, info: { faceDown: ask.faceDown } }); return; }
    if (ask.kind === 'cast' && ask.backFace) { act({ kind: 'cast', seat: SEAT, iid: ask.iid, pay: p, info: { face: 1, ...(ask.x !== undefined ? { x: ask.x } : {}) } }); return; }
    if (ask.kind === 'cast') act({ kind: 'cast', seat: SEAT, iid: ask.iid, pay: p, ...(ask.modes?.picked.length ? { modes: ask.modes.picked } : {}), ...(ask.x !== undefined || ask.alt || ask.half !== undefined || ask.extras || ask.choice?.pick !== undefined ? { info: { ...(ask.choice?.pick !== undefined ? { costChoice: ask.choice.pick } : {}), ...(ask.extras ? optionalInfo(ask.extras, extraCounts(ask.extras)) : {}), ...(ask.x !== undefined ? { x: ask.x } : {}), ...(ask.alt ? { alt: ask.alt.alt, ...(ask.alt.alt === 'warp' || ask.alt.alt === 'blitz' ? { altCost: ask.alt.mana } : {}), ...(ask.emerge?.pick ? { emergeWith: ask.emerge.pick } : {}) } : {}), ...(ask.half !== undefined ? { half: ask.half } : {}) } } : {}) });
    else act({ kind: 'activate', seat: SEAT, iid: ask.iid, index: ask.index!, face: ask.face, pay: p, ...(ask.x !== undefined ? { x: ask.x } : {}) });
  }, [act]);

  payRef.current = pay;

  const turnFaceUp = useCallback((iid: string) => {
    const g = gameRef.current;
    const s = snapshotOf(g.state);
    if (!catalog || !s) return;
    const up = faceUpCost(g.state, catalog.behaviourOf, iid, s.overlay.castOf?.[iid]?.faceDown);
    if (!up) { act({ kind: 'turn_face_up', seat: SEAT, iid }); return; }
    const sources = manaSources(iid, { kind: 'face_up', iid });
    const left = afterTied(parseCost(up.cost), undefined, sources);
    const parts = left.parts;
    if (!costTotal(parts) || payFromPool(poolOf(s, SEAT), parts)) { act({ kind: 'turn_face_up', seat: SEAT, iid }); return; }
    // (Listed with the ability of each permanent that pays this cost: a Forest that is a Swamp too, 305.6.)
    const forIt = sourcesFor({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, parts, poolOf(s, SEAT), { exclude: [iid], payFor: { kind: 'face_up', iid } });
    const suggested = suggestSources(poolOf(s, SEAT), parts, forIt);
    setPayAsk({ kind: 'turn_up', iid, cost: up.cost, whole: parseCost(up.cost), parts, sources: forIt, suggested: suggested ? suggested.map((x) => x.iid) : null, total: costTotal(parts), lines: [up.cost, ...left.lines], ...(left.tied.length ? { tied: left.tied } : {}) });
  }, [catalog, act, manaSources, afterTied]);

  /** Unlock a Room's door (709.5e: a special action): the pay sheet for that door's mana cost. */
  const unlockDoor = useCallback((iid: string, door: number) => {
    const g = gameRef.current;
    const s = snapshotOf(g.state);
    const card = g.state.cards[iid];
    const halves = card ? halvesOf(g.state.defs[card.copyOf ?? card.defId]) : null;
    if (!catalog || !s || !halves) return;
    // The unlock cost after "unlock costs you pay cost {1} less" (709.5e), as the engine will charge it.
    const cost = unlockCost({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, halves[door]?.manaCost ?? '{0}').cost;
    const sources = manaSources(iid);
    const left = afterTied(parseCost(cost), undefined, sources);
    const parts = left.parts;
    if (!costTotal(parts) || payFromPool(poolOf(s, SEAT), parts)) { act({ kind: 'unlock', seat: SEAT, iid, door }); return; }
    const forIt = sourcesFor({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, parts, poolOf(s, SEAT), { exclude: [iid] });
    const suggested = suggestSources(poolOf(s, SEAT), parts, forIt);
    setPayAsk({ kind: 'unlock', iid, door, cost, whole: parseCost(cost), parts, sources: forIt, suggested: suggested ? suggested.map((x) => x.iid) : null, total: costTotal(parts), lines: [`${cost} (unlock ${halves[door].name})`, ...left.lines], ...(left.tied.length ? { tied: left.tied } : {}) });
  }, [catalog, act, manaSources, afterTied]);

  const cardActions = useCallback((iid: string): CardAction[] => {
    const g = gameRef.current;
    const s = snapshotOf(g.state);
    if (!catalog || !s) return [];
    const card = g.state.cards[iid];
    // "You may play / cast that card" (an impulse draw, a card exiled from another player's library): a grant covers it wherever it is.
    const grant = mayPlayNow({ table: g.state, overlay: s.overlay }, catalog.behaviourOf).find((m) => m.seat === SEAT && m.iids.includes(iid)) ?? exiledWithGrant({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, iid) ?? undefined;
    // A permission that holds only some turns, and not now: shown greyed, with what it waits for.
    const waits = !grant && card && !s.stuck ? (s.overlay.mayPlay ?? []).find((m) => m.seat === SEAT && m.when !== undefined && m.iids.includes(iid)) : undefined;
    if (waits) { const why = onlyIfText(waits.when!); return [{ label: tw(waits.mode === 'play' ? 'mayPlay.playIt' : 'mayPlay.castIt'), hint: why, disabled: why, onPress: () => {} }]; }
    // 723.3c: the copy of a prepared permanent's prepare spell, on the permanent and on the copy in exile alike.
    const castPrepared = (host: string): CardAction[] => {
      const h = g.state.cards[host];
      const spell = h && h.controller === SEAT && !h.faceDown && isPrepared(h) ? prepareSpellOf(g.state.defs[h.copyOf ?? h.defId]) : null;
      if (!spell) return [];
      const off = timingProblem({ table: g.state, overlay: s.overlay }, { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain }, catalog.behaviourOf, SEAT, host, { kind: 'cast', typeLine: spell.typeLine, half: 1 }) ?? undefined;
      return [{ label: `Cast ${spell.name}`, hint: off ?? `${spell.manaCost} · its prepare spell (it stops being prepared)`, disabled: off, onPress: () => { castOrActivate({ kind: 'cast', iid: host, alt: { alt: 'other', label: spell.name, mana: spell.manaCost || '{0}', costs: [] } }); } }];
    };
    const host = preparedHost(card);
    if (host) return s.stuck ? [] : castPrepared(host);
    if (!card || (card.controller !== SEAT && !grant) || s.stuck) return [];
    // An emblem (114) isn't a card: it can't be cast, played or activated.
    if (/^Emblem\b/.test(g.state.defs[card.defId]?.typeLine ?? '')) return [];
    const me = g.state.players[SEAT];
    const zone = (Object.keys(me.zones) as ZoneId[]).find((z) => me.zones[z].includes(iid))
      ?? (grant ? g.state.players.flatMap((p) => (Object.keys(p.zones) as ZoneId[]).filter((z) => p.zones[z].includes(iid)))[0] : undefined);
    // Phased out (702.26b): it's treated as though it doesn't exist; nothing can be done with it until it phases in.
    if ((zone as string) === 'phased') return [];
    const def = shownDef(g.state, card);
    const b = catalog.behaviourOf(card.copyOf ?? card.defId);
    const out: CardAction[] = [];
    const onStack = s.stack.items.some((i) => i.source.iid === iid && i.kind === 'spell');
    // A double-faced card is its front face everywhere but the battlefield (712.8a): "Instant // Land"
    // is an instant in the hand, not a land. Split / adventure cards: the joined line or the permanent half.
    const frontType = def?.faces?.[0]?.typeLine ?? ownTypeLine(def);
    const isLand = /\bLand\b/.test(frontType.split(' — ')[0]);
    // 712.3 / 712.12: a modal double-faced card with a land face may be played as that face; a transforming one may not (712.8a).
    const mdfc = !!def?.faces && def.faces.length === 2 && isModalDfc(def);
    const landFace = (k: number) => mdfc && /\bLand\b/.test((def!.faces![k]?.typeLine ?? '').split(' — ')[0]);
    const whenOf = (what: TimedAction, of = iid) => timingProblem({ table: g.state, overlay: s.overlay }, { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain }, catalog.behaviourOf, SEAT, of, what) ?? undefined;
    // Its timing, then whether it could work at all (tapped, summoning sick, too little loyalty, nothing to sacrifice,
    // no legal target): said on the button, not after the pay sheet. Only looked at when the timing is right.
    const why = (what: TimedAction, of = iid) => whenOf(what, of) ?? cantDo(g.state, catalog.behaviourOf, SEAT, of, what) ?? undefined;
    // "You may play lands from your graveyard", "you may play lands and cast spells from the top of your library".
    /** The permanent whose rule lets it be cast from there, and from where: on its Cast button. */
    let byCard: string | undefined, castFromTop = false;
    if (zone && zone !== 'hand' && zone !== 'battlefield' && !onStack) {
      const from = playFrom({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, iid, isLand ? 'land' : 'cast');
      const where = from?.zone === 'library' ? 'the top of your library' : `your ${from?.zone}`;
      if (from && !isLand && zone !== 'library') byCard = `from ${where} (${from.source})`;
      if (from && isLand) { const d = why({ kind: 'land' }); out.push({ label: 'Play land', hint: d ?? `from ${where} (${from.source})`, disabled: d, onPress: () => { act({ kind: 'play_land', seat: SEAT, iid }); } }); }
      if (from && !isLand && zone === 'library') { castFromTop = !from.used; const d = why({ kind: 'cast' }); out.push({ label: 'Cast', hint: d ?? `from ${where} (${from.source})`, disabled: d, onPress: () => { castOrActivate({ kind: 'cast', iid }); } }); }
    }
    if (zone && zone !== 'battlefield' && (zone !== 'library' || grant) && !onStack) {
      // 716.3d: a land exiled on an adventure is played from there (a land drop), by the player who cast its Adventure.
      const landAway = isLand && zone === 'exile' && !grant && (s.adventures ?? []).includes(iid) && card.owner === SEAT;
      if (isLand && (zone === 'hand' || grant?.mode === 'play' || landAway)) { const d = why({ kind: 'land' }); out.push({ label: landFace(1) ? `Play as land: ${def!.faces![0].name}` : 'Play land', hint: d ?? 'your land for the turn', disabled: d, onPress: () => { act({ kind: 'play_land', seat: SEAT, iid, ...(landFace(1) ? { face: 0 } : {}) }); } }); }
      // 305.9, 716.3: a land with an Adventure: the land is played, its Adventure is cast as a spell.
      const landTrip = isLand && layoutOf(def) === 'adventure' && b?.faces.length === 2 && !landAway ? halvesOf(def)?.[1] : undefined;
      if (landTrip && (zone === 'hand' || grant)) {
        const d = why({ kind: 'cast', typeLine: landTrip.typeLine, half: 1 });
        out.push({ label: `Cast ${landTrip.name}`, hint: d ?? `${landTrip.typeLine.split(' — ')[1] ?? 'Adventure'} ${landTrip.manaCost ?? ''} · then exiled, to play the land later`.trim(), disabled: d, onPress: () => { castOrActivate({ kind: 'cast', iid, half: 1 }); } });
      }
      // 712.12: a modal double-faced card with a land back face can be played as that land.
      const back = def?.faces?.[1];
      // (From exile too when an effect says "you may play that card": either face, 712.12. Not from a graveyard: there it is only its front face, 712.8a.)
      // Shown greyed out with why when the land drop is used or it isn't the time (305.1-2), never hidden.
      if ((zone === 'hand' || grant?.mode === 'play') && back && landFace(1)) {
        const d = why({ kind: 'land' });
        out.push({ label: `Play as land: ${back.name}`, hint: d ?? 'your land for the turn', disabled: d, onPress: () => { act({ kind: 'play_land', seat: SEAT, iid, face: 1 }); } });
      }
      if (!isLand) {
        // A modal double-faced card's front is cast at its own face's timing (an instant // land at instant speed).
        const plainCast: TimedAction = mdfc ? { kind: 'cast', typeLine: frontType } : { kind: 'cast' };
        const d = why(plainCast);
        const dPlain = whenOf(plainCast), plainOff = d;
        // 601.3: from a graveyard or exile a card is cast only when something lets you; with nothing the engine sees, the button says so (the engine then asks).
        const unseen = (zone === 'graveyard' || zone === 'exile') && !grant && !playFrom({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, iid, 'cast')
          && !(zone === 'exile' && (s.adventures ?? []).includes(iid)) && !b?.faces[0].abilities.some((x) => x.kind === 'static' && x.effect.kind === 'play_from' && x.effect.zone === zone);
        // 709.3: a split card offers each half, and both when it has fuse and is in your hand. An adventurer
        // card offers the permanent and its Adventure (only the permanent once it's exiled on an adventure);
        // a Room (709.5) offers each door. Each half is greyed out by its own timing.
        const halves = halvesOf(def);
        const layout = layoutOf(def);
        const dHalf = (k: number) => (halves ? why({ kind: 'cast', typeLine: halves[k].typeLine, half: k }) : d);
        if (halves && layout === 'split' && b && b.faces.length === 2) {
          // 702.127: a half with aftermath is cast only from the graveyard (then exiled): greyed out anywhere else, with why.
          const aftermath = (k: number) => b.faces[k].abilities.some((x) => x.kind === 'keyword' && x.name.toLowerCase() === 'aftermath');
          halves.forEach((h, k) => {
            const dk = dHalf(k) ?? (aftermath(k) && zone !== 'graveyard' ? tw('cast.aftermathOnly') : undefined);
            out.push({ label: k === 0 ? 'Cast' : `Cast ${h.name}`, hint: dk ?? `${h.name} ${h.manaCost ?? ''}${aftermath(k) ? ` · ${tw('cast.aftermath')}` : ''}`.trim(), disabled: dk, onPress: () => { castOrActivate({ kind: 'cast', iid, half: k as 0 | 1 }); } });
          });
          if (zone === 'hand' && b.faces.some((f) => f.abilities.some((x) => x.kind === 'keyword' && x.name.toLowerCase() === 'fuse'))) {
            const df = dHalf(0) ?? dHalf(1);
            out.push({ label: 'Cast fused', hint: df ?? `both halves ${halves.map((h) => h.manaCost ?? '').join('')}`, disabled: df, onPress: () => { castOrActivate({ kind: 'cast', iid, half: 'fuse' }); } });
          }
        } else if (halves && layout === 'adventure' && b && b.faces.length === 2) {
          const away = zone === 'exile' && (s.adventures ?? []).includes(iid);
          out.push({ label: 'Cast', hint: dHalf(0) ?? (away ? `${halves[0].name} ${halves[0].manaCost ?? ''} · back from its adventure`.trim() : `${halves[0].name} ${halves[0].manaCost ?? ''}`.trim()), disabled: dHalf(0), onPress: () => { castOrActivate({ kind: 'cast', iid, half: 0 }); } });
          if (!away) out.push({ label: `Cast ${halves[1].name}`, hint: dHalf(1) ?? `${halves[1].typeLine.split(' — ')[1] ?? 'Adventure'} ${halves[1].manaCost ?? ''} · ${isOmen(def) ? tw('cast.omenThen') : `then exiled, to cast ${halves[0].name} later`}`.trim(), disabled: dHalf(1), onPress: () => { castOrActivate({ kind: 'cast', iid, half: 1 }); } });
        } else if (halves && layout === 'room') {
          halves.forEach((h, k) => out.push({ label: `Cast ${h.name}`, hint: dHalf(k) ?? `${h.manaCost ?? ''} · that door enters unlocked`.trim(), disabled: dHalf(k), onPress: () => { castOrActivate({ kind: 'cast', iid, half: k as 0 | 1 }); } }));
        } else out.push({ label: mdfc ? `Cast ${def!.faces![0].name}` : 'Cast', hint: d ?? (unseen ? tw('cast.needsPermission') : byCard ?? 'onto the stack'), disabled: d, onPress: () => { castOrActivate({ kind: 'cast', iid }); } });
        // 712.11b: a modal double-faced card's back face that isn't a land is cast as that face (its cost is paid by hand).
        if (back && isModalDfc(def) && !/\bLand\b/.test((back.typeLine ?? '').split(' — ')[0])) {
          const db = why({ kind: 'cast', typeLine: back.typeLine ?? '', half: 1 });
          out.push({ label: `Cast ${back.name}`, hint: db ?? (back.manaCost ? `${tw('cast.backFace')} ${back.manaCost}` : tw('cast.backFaceByHand')), disabled: db, onPress: () => { castOrActivate({ kind: 'cast', iid, backFace: true }); } });
        }
        // 118.9: each alternative cost possible now (overload, dash, free with a commander, …).
        for (const alt of altCosts({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, iid)) {
          // (601.3b: bestowed, it is an Aura spell: its timing is judged as one.)
          // (Cast these ways it aims at the same things as from the hand; overload, cleave, bestow and disturb change that.)
          const same = !['overload', 'cleave', 'bestow', 'disturb', 'sneak'].includes(alt.alt);
          const d = same ? plainOff :alt.alt === 'bestow' ? whenOf({ kind: 'cast', typeLine: `${(def?.typeLine ?? '').split(' — ')[0].replace(/\s*\bCreature\b/i, '').trim()} — Aura` }) : alt.alt === 'sneak' ? whenOf({ kind: 'cast', typeLine: 'Instant' }) /* 702.190a: whenever an instant could be cast (offered only in your declare blockers step) */ : dPlain;
          out.push({ label: `Cast · ${alt.label}`, hint: d ?? (alt.alt === 'overload' ? 'no targets: each one' : alt.alt === 'dash' ? 'haste; back to your hand at the end step' : alt.alt === 'warp' ? 'exiled at the next end step; cast it from exile on a later turn' : alt.alt === 'blitz' ? 'haste; draw a card when it dies; sacrificed at the next end step' : alt.alt === 'emerge' ? tw('cast.emergeHint') : alt.alt === 'jump-start' ? tw('cast.jumpStartHint') : 'instead of its mana cost'), disabled: d, onPress: () => { castOrActivate({ kind: 'cast', iid, alt }); } });
        }
      }
    }
    // 118.9: "pay life equal to its mana value rather than pay its mana cost": what every way of casting it costs here.
    if (paidWithLife({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, SEAT, iid)) out.forEach((x, k) => { if (x.label.startsWith('Cast') && !x.disabled) out[k] = { ...x, hint: tw('cast.payLife') }; });
    // 702.143a: a foretold card (face down in your exile): its foretell cost is the way to cast it, so it comes first
    // (never the plain "Cast · needs permission"); on the turn it was foretold it is greyed out with why.
    if (zone === 'exile' && card.faceDown && card.owner === SEAT && card.chosen?.foretoldTurn !== undefined && !grant && !onStack) {
      const plain = out.findIndex((a) => a.label === 'Cast');
      if (plain >= 0) out.splice(plain, 1);
      const fi = out.findIndex((a) => a.label.startsWith('Cast · Foretell'));
      if (fi > 0) out.unshift(...out.splice(fi, 1));
      else if (fi < 0) out.unshift({ label: 'Cast · Foretell', hint: tw('mayPlay.foretoldWait'), disabled: tw('mayPlay.foretoldWait'), onPress: () => {} });
    }
    // 702.170d: a plotted card: cast free from exile, in your own main phase with an empty stack, from the turn after
    // it became plotted; greyed out with why otherwise (a plotted instant too).
    const plotted = grant && 'plotted' in grant && grant.plotted ? grant : null;
    if (zone === 'exile' && plotted && !onStack) {
      const plain = out.findIndex((x) => x.label === 'Cast');
      const wait = (plotted.turn ?? 0) >= g.state.turn ? tw('cast.plottedWait')
        : g.state.activeSeat !== SEAT || !/^main/.test(g.state.step ?? '') || s.stack.items.length ? tw('cast.plottedTiming') : undefined;
      const d = wait ?? out[plain]?.disabled;
      if (plain >= 0) out[plain] = { ...out[plain], label: `Cast · ${tw('cast.plotted')}`, hint: d ?? tw('cast.plottedFree'), disabled: d };
    }
    // 702.37c / 702.168a: morph, megamorph, disguise: cast face down for {3} from the hand.
    // (From the top of the library too, when a card lets you cast it from there: the face-down spell is a creature spell, 708.4.)
    if ((zone === 'hand' || (zone === 'library' && castFromTop)) && !onStack) {
      const up = faceUpCost(g.state, catalog.behaviourOf, iid);
      if (up && up.how !== 'manifest' && up.how !== 'cloak') {
        const d = whenOf({ kind: 'cast' });
        out.push({ label: 'Cast face down · {3}', hint: d ?? `a 2/2 with no name; turn it face up for ${faceUpWords(up)}`, disabled: d, onPress: () => { castOrActivate({ kind: 'cast', iid, faceDown: up.how as 'morph' }); } });
      }
    }
    // Your face-down permanent: turn it face up (116.2b special action, no stack).
    if (zone === 'battlefield' && card.faceDown) {
      const up = faceUpCost(g.state, catalog.behaviourOf, iid, s.overlay.castOf?.[iid]?.faceDown);
      const stopped = up ? cantTurnFaceUp({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, iid) : null;
      const d = stopped ? `It can't be turned face up (${stopped})` : s.pending ? questionFirst(s.pending, SEAT) : s.stack.priority !== SEAT ? 'Wait until you have priority (116.2b)' : !up ? "It can't be turned face up (no morph or disguise; not a creature card)" : undefined;
      out.push({ label: up ? `Turn face up · ${faceUpWords(up)}` : 'Turn face up', hint: d ?? 'a special action: no stack', disabled: d, onPress: () => turnFaceUp(iid) });
    }
    // Abilities activated from the hand (ninjutsu 702.49a, channel).
    // …and the keywords that work from a hand, graveyard or command zone (cycling 702.29, unearth, eternalize, commander ninjutsu).
    if ((zone === 'hand' || zone === 'graveyard' || zone === 'command' || zone === 'exile') && b && !onStack) {
      const list = (b.faces[card.faceIndex] ?? b.faces[0]).abilities;
      const said = abilityWords(list, def?.faces?.[card.faceIndex]?.oracleText ?? def?.oracleText);
      list.forEach((a, index) => {
        if (a.kind !== 'activated' || a.zone !== zone) return;
        const d = why({ kind: 'activate', index, face: card.faceIndex });
        const kw = a.keyword === 'ninjutsu' ? 'Ninjutsu' : keywordLabel(a, list);
        out.push({ label: kw ?? 'Activate', hint: !kw && said.get(index) ? said.get(index) : d ?? (a.keyword === 'ninjutsu' ? tw('ninjutsu.hint', { cost: a.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('') }) : a.keyword === 'foretell' ? 'pay {2}: exile it face down; cast it on a later turn for its foretell cost' : a.keyword === 'plot' ? tw('cast.plotHint') : `from your ${zone === 'command' ? 'command zone' : zone}`), disabled: d, onPress: () => { castOrActivate({ kind: 'activate', iid, index, face: card.faceIndex }); } });
      });
    }
    // A Room's locked doors (709.5e): unlock one by paying its mana cost, as a sorcery; no stack.
    if (zone === 'battlefield' && !onStack) out.push(...castPrepared(iid));
    if (zone === 'battlefield' && !card.faceDown && layoutOf(def) === 'room') {
      const halves = halvesOf(def)!;
      const main = g.state.step === undefined || g.state.step === 'main1' || g.state.step === 'main2';
      const d = s.pending ? questionFirst(s.pending, SEAT) : s.stack.priority !== SEAT ? 'Wait until you have priority (117)' : g.state.activeSeat !== SEAT ? 'Only on your turn (709.5e)' : !main ? 'Only in a main phase (709.5e)' : s.stack.items.length ? 'Only when the stack is empty (709.5e)' : undefined;
      halves.forEach((h, door) => {
        if (card.chosen?.[`door${door}`] === '1') return;
        out.push({ label: `Unlock ${h.name}${h.manaCost ? ` · ${h.manaCost}` : ''}`, hint: d ?? 'a special action: no stack', disabled: d, onPress: () => unlockDoor(iid, door) });
      });
    }
    if (zone === 'battlefield' && b) {
      const face = b.faces[card.faceIndex] ?? b.faces[0];
      const words = abilityWords(face.abilities, def?.faces?.[card.faceIndex]?.oracleText ?? def?.oracleText);
      // Its mana abilities: one "Mana" row, opening the Mana sheet on this card (counted amounts, colour asked, Treasures confirmed).
      const mana = floatSources(iid);
      if (mana.length) {
        const ready = mana.filter((m) => !m.disabled);
        out.push({ label: 'Mana', hint: ready.length ? `into your floating mana · ${ready.map((m) => makesWords(m.makes)).join(' or ')}` : mana[0].disabled, disabled: ready.length ? undefined : mana[0].disabled, onPress: () => setManaSheet(iid) });
      }
      face.abilities.forEach((a, index) => {
        // (708.2: a face-down permanent has none of its card's abilities.)
        if (card.faceDown || a.kind !== 'activated' || a.isManaAbility || (a.zone && a.zone !== 'battlefield') || doorLocked(card.chosen, a)) return;
        const text = words.get(index) ?? 'Ability';
        const d = why({ kind: 'activate', index, face: card.faceIndex });
        out.push({ label: 'Activate', hint: text.length > 60 ? `${text.slice(0, 57)}…` : text, disabled: d, onPress: () => { castOrActivate({ kind: 'activate', iid, index, face: card.faceIndex }); } });
      });
    }
    if (zone === 'battlefield') {
      // Abilities it was given ("Vehicles you control have crew 1", "has “{X}: …”", 113.2c): after its own, at the engine's number.
      const own = b?.faces[card.faceIndex]?.abilities.length ?? 0;
      const all = withAllGranted({ table: g.state, overlay: s.overlay }, catalog.behaviourOf, iid, b)?.faces[card.faceIndex]?.abilities ?? [];
      const given = all.length > own ? givenAbilities(g.state, iid, { overlay: s.overlay, behaviourOf: catalog.behaviourOf }) : [];
      all.forEach((a, index) => {
        if (index < own || a.kind !== 'activated' || a.isManaAbility) return;
        const d = why({ kind: 'activate', index, face: card.faceIndex });
        const text = a.keyword ? keywordLabel(a, all) ?? 'Ability' : given.find((x) => x.index === index)?.text ?? tw('sc.kind.grant');
        out.push({ label: 'Activate', hint: text.length > 60 ? `${text.slice(0, 57)}…` : text, disabled: d, onPress: () => { castOrActivate({ kind: 'activate', iid, index, face: card.faceIndex }); } });
      });
    }
    // A group of identical tokens (shown as one card): act on several at once.
    const group = zone === 'battlefield' ? groupOf(g.state, iid) : [iid];
    if (group.length > 1) {
      const untapped = group.filter((x) => !g.state.cards[x].tapped);
      const tapped = group.filter((x) => g.state.cards[x].tapped);
      if (untapped.length) out.push({ label: `Tap all ${untapped.length}`, hint: `${group.length} identical tokens`, onPress: () => { dispatch({ type: 'tap', seat: SEAT, iids: untapped, tapped: true }); } });
      if (tapped.length) out.push({ label: `Untap all ${tapped.length}`, onPress: () => { dispatch({ type: 'tap', seat: SEAT, iids: tapped, tapped: false }); } });
      out.push({ label: 'Sacrifice some…', hint: 'how many', onPress: () => setCountAsk({ iid, max: group.length, what: 'sacrifice' }) });
      // "Activate ×N": the same ability of several of them (Treasures: tap, sacrifice, add mana each).
      const face = b?.faces[card.faceIndex] ?? b?.faces[0];
      const words = abilityWords(face?.abilities ?? [], def?.faces?.[card.faceIndex]?.oracleText ?? def?.oracleText);
      face?.abilities.forEach((a, index) => {
        if (a.kind !== 'activated') return;
        const text = words.get(index) ?? 'Ability';
        const able = a.costs.some((c) => c.kind === 'tap') ? untapped : group, ready = able.length;
        // (They came in this order: when neither the oldest nor the newest can, none can.)
        const act1: TimedAction = { kind: 'activate', index, face: card.faceIndex };
        const d = ready > 0 ? why(act1, able[0]) && why(act1, able[ready - 1]) : undefined;
        if (ready > 0) out.push({ label: `Activate ×N`, hint: text.length > 60 ? `${text.slice(0, 57)}…` : text, disabled: d, onPress: () => setCountAsk({ iid, max: ready, what: 'activate', index, label: text, ...(a.costs.some((c) => c.kind === 'sacrifice') ? { gives: true as const } : {}) }) });
      });
    }
    // The escape hatch: any of its abilities (or free text) onto the stack, for what the engine missed.
    // From any public zone (a graveyard trigger, a card in exile, the command zone); never from a hand or a library.
    if (zone !== 'hand' && zone !== 'library') out.push({ label: 'Add a missed trigger or ability…', hint: 'for anything the engine missed', onPress: () => setAbilityPicker(iid) });
    // Two or more ways to cast it that can be done now: its Cast button opens the mana sheet, which offers them all (the choice is
    // made there, not behind More). A way picked by name (a menu row, the sheet itself) is that way. One way only: as before, one
    // tap casts when nothing is left to pay.
    const ways = out.filter((x) => /^Cast( |$)/.test(x.label));
    if (ways.filter((x) => !x.disabled).length >= 2) {
      const first = ways.find((x) => !x.disabled)!;
      const press = first.onPress;
      // (Read by the cast it starts, in the same call; cleared after, so nothing is left behind.)
      // Opened by its Cast button, the sheet stands on a way that can be paid; picked by name, on that one.
      first.onPress = () => {
        if (chosenWay.current !== null) { press(); return; }
        const plain = { ...first, onPress: press }, way = openingWay(ways.filter((x) => !x.disabled).map((x) => (x === first ? plain : x)));
        chosenWay.current = way.label;
        try { way.onPress(); } finally { chosenWay.current = null; }
      };
    }
    return out;
  }, [catalog, act, dispatch, castOrActivate, floatSources, turnFaceUp, unlockDoor, openingWay]);

  cardActionsRef.current = cardActions;

  const doCount = useCallback((ask: CountAsk, n: number) => {
    const g = gameRef.current;
    const group = groupOf(g.state, ask.iid);
    if (ask.what === 'sacrifice') {
      const some = group.slice(0, Math.max(0, Math.min(n, group.length)));
      if (some.length) dispatch({ type: 'move', seat: SEAT, iids: some, to: 'graveyard', sacrifice: true });
    } else if (ask.index !== undefined) {
      act({ kind: 'activate_many', seat: SEAT, iids: group.filter((x) => !g.state.cards[x].tapped).slice(0, n), index: ask.index });
    }
    setCountAsk(null);
  }, [act, dispatch]);

  // Off in the middle of a game (switched off, or its start undone or refused): the menu can switch it on again.
  const canStart = !!catalog && !!state && state.phase === 'playing' && !state.rules && !state.players[SEAT]?.lost && (!game.rules || !!game.rulesHost);
  const several = (state?.players.length ?? 0) > 1;
  const wrapped = useMemo<BoardGame>(() => ({ ...game, dispatch, ...(canStart ? { engineOn: () => { act({ kind: 'start', ...(several ? { flow: 'auto' as const } : {}) }); } } : {}) }), [game, dispatch, canStart, several, act]);
  const rules = useMemo<RulesControls | null>(
    () => (catalog && snap ? { snap, local, catalog, error, clearError: () => setError(null), act, cardActions, castVia, payableWays, peek, showPeek: setPeek, payAsk, resolvePay, closePay, manaFirst, useFirst, pay, setPayX, setPayExtra, togglePayMode, setPayChoice, togglePayTarget, setPayLife, setPayEmerge, castOrActivate, turnFaceUp, recent: snap.recent && dismissed !== snap ? snap.recent : [], dismissRecent: () => setDismissed(snap), tapPicker, pickTap: setTapPicker, tapAbilities, countAsk, askCount: setCountAsk, doCount, abilityPicker, pickAbility: setAbilityPicker, abilitiesOf, promptHidden, showPrompt: (v: boolean) => setPromptHidden(!v), promptNonce, promptBlocked, reopenPrompt: () => { comeBack.current = null; setPeek(null); setPayAsk(null); setManaSheet(null); setTapPicker(null); setAbilityPicker(null); setCountAsk(null); setPromptHidden(false); setPromptNonce((n) => n + 1); }, stuck: snap.stuck ? stuckWords(snap.stuck.what, snap.stuck.action === 'cancel') : null, resume: () => { act({ kind: 'resume', seat: SEAT }); }, manaSheet, openManaSheet: setManaSheet, floatSources, floatMana } : null),
    [catalog, snap, local, error, dismissed, act, cardActions, castVia, payableWays, peek, payAsk, closePay, manaFirst, useFirst, pay, setPayX, setPayExtra, togglePayMode, setPayChoice, togglePayTarget, setPayLife, setPayEmerge, castOrActivate, tapPicker, tapAbilities, countAsk, doCount, abilityPicker, abilitiesOf, promptHidden, promptNonce, promptBlocked, manaSheet, floatSources, floatMana, turnFaceUp],
  );
  return { game: catalog ? wrapped : game, rules };
}
