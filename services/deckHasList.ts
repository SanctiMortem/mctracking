/**
 * SQL for a deck's `hasList` (read by services/playableDeck.ts): its newest version has at least one card the app
 * knows. A removed list is a newest version with no cards, so an older list does not count. Two index lookups a deck.
 * Only for a select from `decks` with that table's own name (not an alias).
 */
import { sql } from 'drizzle-orm';

export const deckHasList = () => sql<boolean>`exists (
  select 1 from deck_cards dc
  where dc.card_id is not null
    and dc.deck_version_id = (
      select dv.id from deck_versions dv where dv.deck_id = "decks"."id" order by dv.version_number desc limit 1
    )
)`;
