-- 0023: the printing a deck's owner chose to show for a card of the deck ("let me choose the art of the card").
-- Two nullable columns; nothing is backfilled, dropped or rewritten. Safe to run twice.
ALTER TABLE "deck_cards" ADD COLUMN IF NOT EXISTS "art_scryfall_id" text;
ALTER TABLE "deck_cards" ADD COLUMN IF NOT EXISTS "art_image_url" text;
