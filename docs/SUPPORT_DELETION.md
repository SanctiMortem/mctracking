# Support: deleting what someone said in a recorded match

For requests under R-D9 / R-D10 (`docs/planning/M2/PRIVACY_REQUIREMENTS.md`), as promised in the privacy policy (§8 and §10) and the read-aloud notice ("anyone can … ask About Agency to delete what they said"). Anyone may ask, with or without an account. Answer within 30 days.

## 1. Find the match
Ask for: the date, the pod or the people they played with, and (if they have one) their account email. Account players can also hide any part of a draft themselves (Hide in the recap); this procedure is for everything else, including guests and published recaps.

Find the match id in the database (`matches` by date and players) or from an account player's app (match detail URL).

## 2. Look before deleting
```bash
export DATABASE_URL='<mtg-tracker-prod connection string>'   # from neonctl, NOT .env.local (docs: reference_neon_prod_db)
npx tsx scripts/support/recording-deletion.ts show --match <matchId>
```
This prints the seats (participation id, player name, account or guest), whether a recap exists and how many transcript segments are still stored (0 after the review finished), and the speaker labels with the player each was mapped to. It prints no text.

## 3a. One person's lines (R-D9)
- They played with a player entry (account or guest player): use their seat.
- They were at the table without a player entry: use the speaker label(s) mapped to them (or "unknown" ones they can point out).
```bash
npx tsx scripts/support/recording-deletion.ts person --match <matchId> --seat <participationId> --yes
npx tsx scripts/support/recording-deletion.ts person --match <matchId> --speaker r1a2b3c4:2 --yes
```
Removes their lines from the transcript (if it still exists), the evidence quotes of life changes their seat caused, and the evidence line of their speaker labels. Game facts (who attacked whom, life totals) stay. Running it again changes nothing more.

## 3b. A child under 16 was recorded (R-D10)
```bash
npx tsx scripts/support/recording-deletion.ts child --match <matchId> --yes
```
Deletes the whole transcript, recap, explanations, flags, approvals, roast, reports and recording rows of that match. The match itself (life totals, winner) stays, as it would without a recording. Do this on the report alone; no proof is asked for.

## 4. Answer
Reply from support@aboutagency.mx saying what was deleted (no quotes of what was said) and the date. Keep a one-line note of the request (date, match id, what was done) with no transcript text.

Not covered here: audio. It never reaches our servers; leftovers on the recording player's phone are deleted after 72 hours at most.
