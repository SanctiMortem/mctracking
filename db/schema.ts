import {
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  integer,
  real,
  jsonb,
  timestamp,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ─────────────────────────────────────────────
// enums — EPIC-03
// E-006 · TRACK-001
// ─────────────────────────────────────────────
export const eventTypeEnum = pgEnum('event_type', [
  'life_change',
  'poison_change',
  'commander_damage',
  'player_died',
  'turn_passed',
]);

// ─────────────────────────────────────────────
// enums
// E-005 · E-007 · E-008
// ─────────────────────────────────────────────
export const matchStatusEnum = pgEnum('match_status', [
  'in_progress',
  'completed',
  'abandoned',
]);

// NULL in DB means abandoned or in_progress (BR-MATCH-06)
export const participationResultEnum = pgEnum('participation_result', [
  'win',
  'lose',
  'draw',
]);

// BR-MATCH-09
export const winConditionEnum = pgEnum('win_condition', [
  'combat_damage',
  'commander_damage',
  'infect',
  'combo',
  'mill',
  'scoop',
  'concede',
  'other',
]);

// ─────────────────────────────────────────────
// enums — EPIC-05
// E-003 · E-011 · PLAT-001
// ─────────────────────────────────────────────
export const groupRoleEnum = pgEnum('group_role', ['owner', 'member']);

export const languageEnum = pgEnum('language', ['en', 'es', 'auto']);

// ─────────────────────────────────────────────
// enums — "Killed by" (migration 0016)
// docs/STATS_REDESIGN_SPEC.md section 1a
// ─────────────────────────────────────────────
// Why a player died. NULL in the column means "not specified".
export const deathCauseEnum = pgEnum('death_cause', ['opponent', 'self']);

// ─────────────────────────────────────────────
// groups
// E-003 · BR-GROUP-04 · BR-GROUP-05 · PLAT-001
// Defined before players/decks/matches (FK source)
// ─────────────────────────────────────────────
export const groups = pgTable(
  'groups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    ownerId: text('owner_id').notNull(), // Clerk user ID
    // BR-GROUP-05: unique invite link with expiration
    inviteCode: text('invite_code').notNull(),
    inviteExpiresAt: timestamp('invite_expires_at'),
    // null = active; non-null = archived (BR-GROUP-04)
    archivedAt: timestamp('archived_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('groups_invite_code_unique').on(table.inviteCode),
    index('groups_owner_id_idx').on(table.ownerId),
  ],
);

// ─────────────────────────────────────────────
// commanders
// E-001 · BR-ENTITY-01 · BR-ENTITY-03 · BR-DECK-03
// Commanders are pulled from Scryfall — scryfallId is the stable source of truth.
// ─────────────────────────────────────────────
export const commanders = pgTable(
  'commanders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    // Scryfall card UUID — globally unique across users
    scryfallId: text('scryfall_id'),
    name: text('name').notNull(),
    // Scryfall color_identity — subset of W|U|B|R|G (never 'C'; [] = colorless)
    colorIdentity: text('color_identity').array().notNull().default([]),
    // Scryfall image_uris.art_crop URL (may be null if card has faces with no top-level image)
    artCrop: text('art_crop'),
    isPartner: boolean('is_partner').notNull().default(false),
    createdBy: text('created_by').notNull(), // Clerk user ID
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('commanders_created_by_idx').on(table.createdBy),
    // Scryfall id is globally unique (when present)
    uniqueIndex('commanders_scryfall_id_unique').on(table.scryfallId),
    index('commanders_name_idx').on(table.name),
  ],
);

// ─────────────────────────────────────────────
// players
// E-009 · BR-ENTITY-01 · BR-ENTITY-03
// ─────────────────────────────────────────────
export const players = pgTable(
  'players',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    // null = personal player (not group-owned)
    groupId: uuid('group_id').references(() => groups.id),
    createdBy: text('created_by').notNull(), // Clerk user ID
    // Non-null = account player (linked to Clerk user); null = guest
    accountUserId: text('account_user_id'),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('players_created_by_idx').on(table.createdBy),
    index('players_group_id_idx').on(table.groupId),
    uniqueIndex('players_account_user_id_unique').on(table.accountUserId),
  ],
);

// ─────────────────────────────────────────────
// decks
// E-002 · BR-ENTITY-01 · BR-ENTITY-03 · BR-DECK-03 (partner)
// ─────────────────────────────────────────────
export const decks = pgTable(
  'decks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    commanderId: uuid('commander_id')
      .notNull()
      .references(() => commanders.id),
    // Nullable: only set when primary commander has is_partner = true
    commanderId2: uuid('commander_id_2').references(() => commanders.id),
    description: text('description'),
    // Optional link to the list on moxfield.com. Shown as a tappable link only —
    // the app never requests anything from Moxfield (DECK-006).
    moxfieldUrl: text('moxfield_url'),
    // null = personal deck (not group-owned)
    groupId: uuid('group_id').references(() => groups.id),
    createdBy: text('created_by').notNull(), // Clerk user ID
    // null = active; non-null = archived (hidden from pickers, history preserved)
    archivedAt: timestamp('archived_at'),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('decks_created_by_idx').on(table.createdBy),
    index('decks_commander_id_idx').on(table.commanderId),
    index('decks_group_id_idx').on(table.groupId),
  ],
);

// ─────────────────────────────────────────────
// cards — Scryfall cache (DECK-001)
// One row per Scryfall card, shared by every deck. Filled lazily by decklist
// imports so a card is only ever fetched from Scryfall once.
// ─────────────────────────────────────────────
export const cards = pgTable(
  'cards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    scryfallId: text('scryfall_id').notNull(),
    oracleId: text('oracle_id'),
    // Full canonical name. Double-faced / split cards keep "Front // Back".
    name: text('name').notNull(),
    // Lowercased front-face name — what a decklist line is matched against.
    nameKey: text('name_key').notNull(),
    // Faces joined with "\n//\n" for multi-faced cards.
    oracleText: text('oracle_text'),
    typeLine: text('type_line'),
    // Scryfall cmc (mana value). Null on rows cached before migration 0013
    // until the report endpoint refetches them.
    cmc: real('cmc'),
    colors: text('colors').array().notNull().default([]),
    colorIdentity: text('color_identity').array().notNull().default([]),
    // Scryfall image_uris.normal (front face for multi-faced cards)
    imageUrl: text('image_url'),
    // ── Virtual table (migration 0017, docs/VIRTUAL_TABLE_PLAN.md §3.8) ──
    // Null on rows cached before it until the backfill refetches them.
    layout: text('layout'), // Scryfall layout: normal, transform, modal_dfc, split, adventure…
    faces: jsonb('faces').$type<CardFaceData[]>(),
    imageSmall: text('image_small'),
    manaCost: text('mana_cost'),
    power: text('power'),
    toughness: text('toughness'),
    loyalty: text('loyalty'),
    fetchedAt: timestamp('fetched_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('cards_scryfall_id_unique').on(table.scryfallId),
    index('cards_name_key_idx').on(table.nameKey),
  ],
);

// ─────────────────────────────────────────────
// deck_versions — dated history of a deck's list (DECK-007)
// Every import that changes the list adds a version; the highest
// version_number is the current deck. Versions are never edited or deleted.
// An empty version (no deck_cards rows) means the list was removed.
// ─────────────────────────────────────────────
export const deckVersions = pgTable(
  'deck_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    deckId: uuid('deck_id').notNull().references(() => decks.id),
    // 1-based, increasing per deck
    versionNumber: integer('version_number').notNull(),
    createdBy: text('created_by').notNull(), // Clerk user ID of whoever uploaded it
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('deck_versions_deck_number_unique').on(table.deckId, table.versionNumber),
  ],
);

// ─────────────────────────────────────────────
// deck_cards — the cards of one deck version (DECK-001, DECK-007)
// card_id is null when Scryfall could not resolve raw_name; the line is kept
// so the user can see and fix it. Off-colour-identity is computed on read
// from the deck's current commander(s), never stored.
// ─────────────────────────────────────────────
export const deckCards = pgTable(
  'deck_cards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    deckId: uuid('deck_id').notNull().references(() => decks.id),
    // Nullable only for rows written by a server older than migration 0012;
    // the migration backfills them and every read filters on it.
    deckVersionId: uuid('deck_version_id').references(() => deckVersions.id),
    cardId: uuid('card_id').references(() => cards.id),
    // The name as the user pasted it (after parsing)
    rawName: text('raw_name').notNull(),
    quantity: integer('quantity').notNull().default(1),
    // The printing the deck's owner chose to show for this card (migration 0023): its Scryfall id and picture.
    // Null: the card's own picture (cards.image_url). The card itself (card_id) never changes with it.
    artScryfallId: text('art_scryfall_id'),
    artImageUrl: text('art_image_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('deck_cards_version_raw_name_unique').on(table.deckVersionId, table.rawName),
    index('deck_cards_deck_id_idx').on(table.deckId),
    index('deck_cards_deck_version_id_idx').on(table.deckVersionId),
  ],
);

// ─────────────────────────────────────────────
// matches
// E-005 · BR-MATCH-01 · BR-MATCH-06
// ─────────────────────────────────────────────
/**
 * Seat arrangement for a match: which variant of the grid, what order the
 * players sit in, and which way each frame faces. `rotations` is keyed by
 * playerId and holds degrees (0 / 90 / 180 / 270).
 *
 * Canonical home for this shape — services/matchLayout.ts re-exports it for
 * the client-side SecureStore helpers.
 */
export interface MatchLayout {
  rotations: Record<string, number>;
  playerOrder: string[];
  layoutVariant: string;
}

export const matches = pgTable(
  'matches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    status: matchStatusEnum('status').notNull().default('in_progress'),
    createdBy: text('created_by').notNull(), // Clerk user ID
    // null = personal match (not group-owned)
    groupId: uuid('group_id').references(() => groups.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    // Set when match transitions to completed or abandoned
    endedAt: timestamp('ended_at'),
    // Seat layout captured at setup. Acts as the cross-device DEFAULT: a phone
    // opening an in-progress match reproduces the table arrangement instead of
    // prompting for it. Per-device overrides still live in SecureStore and win
    // over this, so the mid-match layout editor stays local to one device.
    // Nullable — matches created before this column, and casual/guest matches,
    // simply have no server-side layout.
    layout: jsonb('layout').$type<MatchLayout>(),
    // "Turn timers" option chosen at setup. false = pure life tracker: no turn
    // timers, turn counts or active-player highlight. Default true, so every
    // match created before this column keeps its turn timers.
    tracksTurns: boolean('tracks_turns').notNull().default(true),
    // 'paper' = the tracker; 'table' = a virtual table game (migration 0017).
    mode: text('mode').$type<'paper' | 'table'>().notNull().default('paper'),
  },
  (table) => [index('matches_group_id_idx').on(table.groupId)],
);

// ─────────────────────────────────────────────
// participations
// E-008 · ADR-002 · ADR-003 · BR-TRACK-02 · BR-TRACK-05
// life_total + commander_damage are the source of truth (ADR-002, ADR-003 Option A)
// ─────────────────────────────────────────────
export const participations = pgTable(
  'participations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    playerId: uuid('player_id').notNull().references(() => players.id),
    deckId: uuid('deck_id').notNull().references(() => decks.id),
    // The deck's list version when the match was created. NULL = unknown:
    // the match predates versioning or the deck had no list (DECK-007).
    deckVersionId: uuid('deck_version_id').references(() => deckVersions.id),
    // NULL means match is in_progress or abandoned (BR-MATCH-06)
    result: participationResultEnum('result'),
    lifeTotal: integer('life_total').notNull().default(40),
    poisonCounters: integer('poison_counters').notNull().default(0),
    // Structure: { [commander_id: string]: number } — validated in API
    // Partners have separate counters per commander_id (BR-TRACK-03)
    commanderDamage: jsonb('commander_damage').notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('participations_match_id_idx').on(table.matchId),
    index('participations_player_id_idx').on(table.playerId),
    index('participations_deck_id_idx').on(table.deckId),
  ],
);

// ─────────────────────────────────────────────
// match_events
// E-006 · ADR-002 (Option A) · ADR-003 (Option A)
// BR-TRACK-09 (debounce) · BR-TRACK-11 (undo)
// ─────────────────────────────────────────────
/**
 * The match_events columns that exist in every deployed database (migrations
 * 0000–0008). Kept apart from the "Killed by" columns below so the tracker's
 * hot paths can go through `matchEventsCore` (db/matchEventsCore.ts) and send
 * exactly the SQL they sent before migration 0016 existed.
 *
 * A new column that EVERY event write must carry goes here. A column that
 * only one feature reads or writes goes on `matchEvents` itself.
 */
export const matchEventCoreColumns = {
  id: uuid('id').defaultRandom().primaryKey(),
  matchId: uuid('match_id').notNull().references(() => matches.id),
  participationId: uuid('participation_id').notNull().references(() => participations.id),
  eventType: eventTypeEnum('event_type').notNull(),
  // positive = gained, negative = lost (life/poison). For commander_damage always positive.
  delta: integer('delta').notNull(),
  // Required when event_type = 'commander_damage'. Validated at API layer.
  commanderIdSource: uuid('commander_id_source').references(() => commanders.id),
  // Soft undo: event stays in log, marked undone (BR-TRACK-11)
  isUndone: boolean('is_undone').notNull().default(false),
  // How many seconds the outgoing player spent on the turn that just ended.
  // Only populated on event_type = 'turn_passed' events recorded by clients
  // running the per-turn-time feature (migration 0008+). Older events stay
  // null and are silently excluded from time-based stats.
  turnDurationSeconds: integer('turn_duration_seconds'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
};

export const matchEvents = pgTable(
  'match_events',
  {
    ...matchEventCoreColumns,
    // ── "Killed by" (migration 0016) ──
    // Meaningful only on event_type = 'player_died' rows; NULL on every other
    // row and on every death nobody has annotated.
    //
    // RULE FOR READERS: a killer counts only on a player_died row that is NOT
    // undone. Undo does not clear these columns (neon-http has no
    // transactions, so a clear could half-fail and readers would need the
    // filter anyway); an undone death simply has no killer. Use
    // `loadDeathKillers` in services/deathKillers.ts rather than reading the
    // columns directly.
    //
    // Who dealt the killing blow. NULL when unspecified or self-inflicted.
    killerParticipationId: uuid('killer_participation_id').references(() => participations.id),
    // Which of the killer's commanders, for partner decks. NULL = not specified.
    killerCommanderId: uuid('killer_commander_id').references(() => commanders.id),
    // NULL = not specified. 'opponent' always comes with killerParticipationId;
    // 'self' always comes with both killer columns NULL.
    deathCause: deathCauseEnum('death_cause'),
    // ── Undo groups (migration 0018) ──
    // Every event written by one debounce flush of one player (life + poison +
    // each commander-damage source) shares this id, and Undo reverts them
    // together (BR-TRACK-09). NULL = a group of one: events from before 0018,
    // from older app bundles, and one-shot events (player_died, turn_passed).
    // Written and read only through db/matchEventsCore.ts `matchEventsGrouped`
    // and services/matchEventGroups.ts, which fail soft without the column.
    debounceGroupId: uuid('debounce_group_id'),
  },
  (table) => [
    // Supports: find last non-undone event for undo, and event log queries
    index('match_events_match_id_is_undone_idx').on(table.matchId, table.isUndone),
  ],
);

// ─────────────────────────────────────────────
// match_results
// E-007 · BR-MATCH-08 · BR-MATCH-09
// ─────────────────────────────────────────────
export const matchResults = pgTable(
  'match_results',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    // One result per match — enforced by unique index below
    matchId: uuid('match_id').notNull().references(() => matches.id),
    // NULL when is_draw=true (BR-MATCH-08) — result is set on all Participations instead
    winnerParticipationId: uuid('winner_participation_id').references(
      () => participations.id,
    ),
    winCondition: winConditionEnum('win_condition').notNull(),
    isDraw: boolean('is_draw').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('match_results_match_id_unique_idx').on(table.matchId)],
);

// ─────────────────────────────────────────────
// match_narrations — LABS: AI recap of a match (ANL-003, RCP-001)
// One per match. Built from the annotated log; the transcript itself is
// never stored here.
// ─────────────────────────────────────────────
export interface NarrationSpeaker {
  label: string;
  player: string | null;
  confidence: number;
  evidence: string;
}
/** What the official rules say about a debate (services/rulesCheck, docs/ROAST_ACCURACY_DEC24.md part C). */
export interface RulesRuling {
  /** unsettled = the table never agreed, the rules do; unconfirmed = could not confirm with the rules. */
  verdict: 'table_right' | 'table_wrong' | 'unsettled' | 'unconfirmed';
  /** What should have happened, one sentence. */
  should: string;
  explanation: string;
  /** Comprehensive Rules numbers, "702.19b". */
  rules: string[];
  /** Cards whose Oracle text or rulings were used. */
  cards: string[];
  confidence: number;
  /** Edition of the rules, "2026-11-06". */
  edition: string | null;
  /** Unconfirmed only: the one thing that is missing, in a plain line. */
  missing?: string;
  /** What to ask the player: which card it was, or what happened. */
  ask?: 'card' | 'fact';
  /** Cards from the decks that could be the one. */
  options?: string[];
  /** What a player answered, kept for the next check. */
  told?: string;
  /** When it was saved, set by the server: a play fixed later clears it. */
  checked_at?: string;
}

/** Stored inside match_narrations.rules_debates (jsonb): the optional fields need no migration. */
export interface NarrationRulesDebate {
  question: string;
  /** What the table agreed on. */
  outcome: string;
  /** What each side argued. Absent in recaps from before Dec 24. */
  argued?: string;
  ruling?: RulesRuling;
}

export const matchNarrations = pgTable(
  'match_narrations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    // 'draft' = visible to the match's players only; 'published' = pod-visible
    status: text('status').notNull().default('draft'),
    model: text('model'),
    headline: text('headline').notNull(),
    narrative: text('narrative').notNull(),
    keyMoments: jsonb('key_moments').$type<string[]>().notNull().default([]),
    rulesDebates: jsonb('rules_debates').$type<NarrationRulesDebate[]>().notNull().default([]),
    speakers: jsonb('speakers').$type<NarrationSpeaker[]>().notNull().default([]),
    createdBy: text('created_by').notNull(), // Clerk user ID of whoever ran the analysis
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('match_narrations_match_id_unique').on(table.matchId)],
);

// ─────────────────────────────────────────────
// match_event_annotations — LABS: why a log entry happened (ANL-002)
// At most one per event; a new analysis run replaces the previous rows.
// The log entry itself (amount, target, time) is never changed.
// ─────────────────────────────────────────────
export const matchEventAnnotations = pgTable(
  'match_event_annotations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    eventId: uuid('event_id').notNull().references(() => matchEvents.id),
    // Who caused it — a participation in the same match, when identified
    sourceParticipationId: uuid('source_participation_id').references(() => participations.id),
    // English card name as said at the table, when one was named
    sourceCard: text('source_card'),
    // combat | commander | spell | ability | lifegain | other
    damageType: text('damage_type').notNull(),
    confidence: real('confidence').notNull(),
    evidenceQuote: text('evidence_quote'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('match_event_annotations_event_id_unique').on(table.eventId),
    index('match_event_annotations_match_id_idx').on(table.matchId),
  ],
);

// ─────────────────────────────────────────────
// narration_flags — LABS: a part of a narration a player asked to hide (RCP-003)
// kind + key name the part: 'paragraph' | 'moment' | 'debate' use its index
// in the saved narration ("0", "1", …); 'event' uses the match_events id.
// A flagged part is left out of every read. Saving a new narration for the
// match must delete its flags, since the indexes no longer mean the same.
// ─────────────────────────────────────────────
export const narrationFlags = pgTable(
  'narration_flags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    kind: text('kind').notNull(),
    key: text('key').notNull(),
    createdBy: text('created_by').notNull(), // Clerk user ID
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('narration_flags_part_unique').on(table.matchId, table.kind, table.key)],
);

// ─────────────────────────────────────────────
// narration_approvals — LABS: a player's OK on the draft (RCP-003)
// When every account player seated in the match has a row, the narration is
// published. Flagging clears the flagger's own approval.
// ─────────────────────────────────────────────
export const narrationApprovals = pgTable(
  'narration_approvals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    userId: text('user_id').notNull(), // Clerk user ID
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('narration_approvals_match_user_unique').on(table.matchId, table.userId)],
);

// ─────────────────────────────────────────────
// match_roasts — LABS: the optional satirical retelling (RCP-005)
// One per match; regenerating replaces it. Written on a phone from the
// visible narration only, and deleted whenever a part is flagged so a hidden
// moment cannot live on inside it.
// ─────────────────────────────────────────────
export const matchRoasts = pgTable(
  'match_roasts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    length: text('length').notNull(), // 'short' | 'long'
    content: text('content').notNull(),
    model: text('model'),
    createdBy: text('created_by').notNull(), // Clerk user ID
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('match_roasts_match_id_unique').on(table.matchId)],
);

// ─────────────────────────────────────────────
// narration_plays — LABS (M2): "what happened", the structured plays the
// analysis found (services/recording/plays.ts). One row per match; written
// with the draft and never edited afterwards: people's fixes go to
// narration_corrections and are laid over it on every read. Migration 0022.
// ─────────────────────────────────────────────
export const narrationPlays = pgTable(
  'narration_plays',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    plays: jsonb('plays').$type<unknown[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('narration_plays_match_id_unique').on(table.matchId)],
);

// ─────────────────────────────────────────────
// narration_corrections — LABS (M2): one fix a player made to the recap's
// facts. kind: 'play' (change fields of a line) | 'delete' | 'add' |
// 'speaker' (that voice is this player, learned for the whole match) |
// 'cause' (who / which card caused a log entry) | 'text' (a part of the recap) |
// 'debate' | 'debate_add' | 'debate_delete' (a rules debate as it really was). Append-only overlay; undo
// deletes the row. A new analysis run deletes every kind but 'speaker'.
// ─────────────────────────────────────────────
export const narrationCorrections = pgTable(
  'narration_corrections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    kind: text('kind').notNull(),
    target: text('target').notNull(),
    patch: jsonb('patch').$type<Record<string, unknown>>().notNull().default({}),
    createdBy: text('created_by').notNull(), // Clerk user ID
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('narration_corrections_match_id_idx').on(table.matchId)],
);

// ─────────────────────────────────────────────
// stats_reports — LABS: the last AI stats report per user and subject (RPT-004)
// One row per (user, kind, subject); re-analysing replaces it. `data` is the
// data package the report was written from, so the saved numbers always
// match the saved words. Private to user_id.
// ─────────────────────────────────────────────
export const statsReports = pgTable(
  'stats_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull(), // Clerk user ID
    kind: text('kind').notNull(), // 'deck' | 'player'
    subjectId: uuid('subject_id').notNull(), // deck id or player id
    data: jsonb('data').notNull(),
    report: jsonb('report').notNull(),
    model: text('model'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('stats_reports_user_subject_unique').on(table.userId, table.kind, table.subjectId),
  ],
);

// ─────────────────────────────────────────────
// group_members
// E-004 · PLAT-001
// ─────────────────────────────────────────────
export const groupMembers = pgTable(
  'group_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    groupId: uuid('group_id').notNull().references(() => groups.id),
    userId: text('user_id').notNull(), // Clerk user ID
    role: groupRoleEnum('role').notNull().default('member'),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('group_members_group_user_unique').on(table.groupId, table.userId),
    index('group_members_user_id_idx').on(table.userId),
  ],
);

// ─────────────────────────────────────────────
// user_settings
// E-011 · BR-I18N-01 · BR-TRACK-08 · BR-TRACK-10 · PLAT-001
// debounce_threshold_ms validated 200–2000 at API layer (BR-TRACK-10)
// ─────────────────────────────────────────────
export const userSettings = pgTable(
  'user_settings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull(), // Clerk user ID — UNIQUE enforced by index below
    language: languageEnum('language').notNull().default('auto'),
    swipeGesturesEnabled: boolean('swipe_gestures_enabled').notNull().default(true),
    debounceThresholdMs: integer('debounce_threshold_ms').notNull().default(500),
    requireCommander: boolean('require_commander').notNull().default(true),
    defaultLifeTotal: integer('default_life_total').notNull().default(40),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_settings_user_id_unique').on(table.userId)],
);

// ─────────────────────────────────────────────
// Virtual table (migration 0017, docs/VIRTUAL_TABLE_PLAN.md §3.5, §4)
// ─────────────────────────────────────────────

/** One face of a card as stored in cards.faces. */
export type CardFaceData = {
  name: string;
  manaCost: string | null;
  typeLine: string | null;
  oracleText: string | null;
  power: string | null;
  toughness: string | null;
  loyalty: string | null;
  imageSmall: string | null;
  imageNormal: string | null;
};

/**
 * Every event of a table game, copied from the table server about every 10 s.
 * seq 0 is the table before any event ('table_created', private = initial
 * state), so the log can be replayed. `private` holds hidden card identities
 * and shuffle orders: read by the server and stats code only, never sent to
 * a phone. Undo sets undone_at; nothing is deleted.
 */
export const tableEvents = pgTable(
  'table_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    seq: integer('seq').notNull(),
    // Events from one request share the seq of the first (they undo together).
    groupSeq: integer('group_seq').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull(),
    // null = the server (the opening shuffle and deal).
    actorSeat: integer('actor_seat'),
    turn: integer('turn').notNull(),
    type: text('type').notNull(),
    public: jsonb('public').notNull(),
    private: jsonb('private'),
    undoneAt: timestamp('undone_at', { withTimezone: true }),
  },
  (table) => [uniqueIndex('table_events_match_seq_unique').on(table.matchId, table.seq)],
);

/** Who sits where at a table game, and the device that last connected. */
export const tableSeats = pgTable(
  'table_seats',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    seat: integer('seat').notNull(),
    participationId: uuid('participation_id').notNull().references(() => participations.id),
    connectedAt: timestamp('connected_at', { withTimezone: true }),
    deviceId: text('device_id'),
  },
  (table) => [uniqueIndex('table_seats_match_seat_unique').on(table.matchId, table.seat)],
);

// ─────────────────────────────────────────────
// match_recordings — M2: one phone recording one match (REC-002)
// Metadata only. There is no audio column anywhere in this schema: audio
// stays on the recording phone and goes from there to the recording
// player's own Deepgram account (ADR-009).
// status: recording | handed_off | transcribing | analyzing | draft | failed | cancelled
// ─────────────────────────────────────────────
export const matchRecordings = pgTable(
  'match_recordings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    userId: text('user_id').notNull(), // Clerk user ID of the recording player
    // When "Everyone at the table agrees — start recording" was tapped
    consentedAt: timestamp('consented_at').notNull(),
    status: text('status').notNull().default('recording'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('match_recordings_match_id_idx').on(table.matchId)],
);

// ─────────────────────────────────────────────
// recording_segments — M2: when each local audio file started and ended
// (REC-002, REC-004). Times are wall-clock, the same clock as match_events.
// A paused stretch is simply the gap between two segments.
// ─────────────────────────────────────────────
export const recordingSegments = pgTable(
  'recording_segments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recordingId: uuid('recording_id').notNull().references(() => matchRecordings.id),
    segmentIndex: integer('segment_index').notNull(),
    startedAt: timestamp('started_at').notNull(),
    endedAt: timestamp('ended_at'),
  },
  (table) => [uniqueIndex('recording_segments_unique').on(table.recordingId, table.segmentIndex)],
);

// ─────────────────────────────────────────────
// match_transcripts — M2: TEMPORARY text of one segment (TRN-002, D1)
// Kept only until the review is finished (the recap is published), then
// deleted; `delete_after` (match end + 10 days) is the hard cap, enforced by
// services/recordings.ts on every read and by the daily cron route.
// Readable only by the player who recorded it.
// ─────────────────────────────────────────────
export interface TranscriptUtterance {
  /** Wall-clock ms (same clock as match_events.created_at). */
  start: number;
  end: number;
  /** Namespaced per recording: "r<recording short id>:<deepgram speaker>". */
  speaker: string;
  text: string;
}

export const matchTranscripts = pgTable(
  'match_transcripts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    recordingId: uuid('recording_id').notNull().references(() => matchRecordings.id),
    segmentIndex: integer('segment_index').notNull(),
    utterances: jsonb('utterances').$type<TranscriptUtterance[]>().notNull(),
    deleteAfter: timestamp('delete_after').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('match_transcripts_segment_unique').on(table.recordingId, table.segmentIndex),
    index('match_transcripts_match_id_idx').on(table.matchId),
    index('match_transcripts_delete_after_idx').on(table.deleteAfter),
  ],
);

// ─────────────────────────────────────────────
// recap_reports — M2 (R-A4, Play AI-generated content policy): a player reports AI output to the
// developer. Only WHICH part (kind + key) and who; never the text itself.
// kind: 'recap' (the whole recap, key 'all') | 'paragraph' | 'moment' | 'debate' | 'event' | 'roast'
// ─────────────────────────────────────────────
export const recapReports = pgTable(
  'recap_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id').notNull().references(() => matches.id),
    kind: text('kind').notNull(),
    key: text('key').notNull(),
    userId: text('user_id').notNull(), // Clerk user ID of the reporter
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('recap_reports_match_id_idx').on(table.matchId)],
);

// ─────────────────────────────────────────────
// push_devices — migration 0021: a signed-in phone that may get "X started a table with you"
// (Labs table games). One row per Expo push token; the token moves to whoever signs in on that
// phone. Deleted on sign-out and account deletion, pruned after 30 days without a launch
// (services/pushDevices.ts). Only the token, the phone's language and the switch: no device name,
// no model, no location.
// ─────────────────────────────────────────────
export const pushDevices = pgTable(
  'push_devices',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull(), // Clerk user ID
    token: text('token').notNull(),
    locale: text('locale').notNull().default('en'), // 'en' | 'es'
    tableInvites: boolean('table_invites').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('push_devices_token_unique').on(table.token),
    index('push_devices_user_id_idx').on(table.userId),
    index('push_devices_last_seen_idx').on(table.lastSeenAt),
  ],
);
