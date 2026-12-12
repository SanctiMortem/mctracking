# Native build 1.1.0: push for live tables + the base for M2 recording

> Branch: `claude/native-1-1-0-push-mic-c44ae0`, on `develop` 58206c9 (prepared 2026-12-11). Nothing on
> it has been built, submitted, deployed, migrated or merged.

## Why this branch must stay off `develop` until the binary is live

The runtime version policy is `appVersion`. This branch sets `version: 1.1.0`, so every OTA published
from a commit that contains it targets runtime **1.1.0**. If it reached `develop` early, the next
`eas update` would go only to 1.1.0 binaries, which do not exist yet. Every 1.0.2 phone (iOS build 6,
Android versionCode 4) would stop getting updates. The version bump lands on `develop` only after the
1.1.0 binary is approved and live. The cut-over steps are at the end of this file.

## What is on the branch

| Commit | What |
|---|---|
| Native config | `expo-audio`, `expo-clipboard`, `expo-file-system`, `expo-notifications`, `expo-device` (+ `expo-asset`, a peer of expo-audio; `expo-constants` / `expo-application` pinned so there is one copy of each). Version 1.1.0, iOS build **7**, Android versionCode **5**. |
| Table server push | `table-server/src/push.ts` (pure policy, unit tested) + hooks in `src/table.ts`. Tokens are kept in the Durable Object's storage, with no Neon table and no migration. |
| Phone push | `services/push.ts`, `hooks/usePushToken.ts`, `hooks/useTableNotificationRouting.ts`, small additions to `hooks/useSharedTable.ts`, the live table screen, `app/_layout.tsx` and Labs. |
| This file | |

### Config: which file counts

- `npx expo config --type public` shows that **`app.config.ts` is what EAS reads**. It spreads `app.json`
  first, but each key it sets replaces app.json's whole value. Before this branch, app.json's `plugins`
  lacked `expo-web-browser` and `./plugins/withAdiRegistration`, said `web.output: static` (the real
  value is `server`), and had iPad orientation keys plus `requireFullScreen`. Those keys never reached
  build 6. app.json now mirrors app.config.ts exactly. The dead iPad keys are gone, which keeps build 6's
  behaviour; if iPad rotation is wanted, that is a separate decision.
- `ios/` and `android/` are **gitignored**, and the main checkout's `ios/` is a local prebuild leftover.
  There is no `.easignore`, so EAS uploads what git tracks and **prebuilds on the server**: a managed
  workflow. Nothing native is checked in that could drift from the config.
- Resolved native output (from `APP_ENV=production npx expo prebuild --no-install`, since deleted):
  - iOS: `CFBundleShortVersionString 1.1.0`, `CFBundleVersion 7`, `NSMicrophoneUsageDescription` (EN in
    Info.plist, ES in `es.lproj/InfoPlist.strings` together with the Face ID string),
    `UIBackgroundModes: [audio]`, `aps-environment: production`. Non-production profiles get
    `development`.
  - Android: `versionName 1.1.0`, `versionCode 5`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`,
    `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, `POST_NOTIFICATIONS`, the
    `AudioRecordingService` (foregroundServiceType `microphone`), and FCM default channel `table`. No
    media-playback service, because `enableBackgroundPlayback: false`.
  - The template also adds `SYSTEM_ALERT_WINDOW` and the storage permissions (capped at SDK 32), as
    1.0.2 already did. Unchanged.
- `npx expo-doctor`: 18/20. The two failures predate this branch: patch versions behind SDK 55 latest
  (`npx expo install --fix` would align them; not done, to keep this build close to 1.0.2), and the
  local Xcode version, which is irrelevant on EAS.
- `npx tsc --noEmit -p .`: 23 errors (the worktree baseline on `develop`) before and after; none added.

## What changes for users in 1.1.0

Everyone on 1.1.0 (not only Labs):

- **Settings → Features** (new section, EN/ES): **New player frames**, **New stats**, **Killed by**, and
  **AI features** with the two API key cards under it (Claude and Deepgram: save and test, test, remove,
  "Get a key"; keys only in this phone's keychain). These are the **same device flags** as the Labs
  switches (`labs_frame_experiment`, `labs_new_stats`, `labs_killed_by`, `labs_enabled`), so every
  device keeps exactly what it had. New installs: all **off**, as before (open decision below). No API
  route is gated on these flags: stats v2, narration, roast and sync (`?killers=1`) are only called by
  devices with the switch on, so they keep working unchanged.
- **First switch-on of AI features** goes through `services/aiConsent.ts` (`ensureAiConsent`): for now a
  plain placeholder explanation with Cancel / Turn on. When `docs/planning/M2/PRIVACY_REQUIREMENTS.md`
  and the `docs/legal/` consent copy land, replace `askAiConsent` there and bump `AI_CONSENT_VERSION`
  (which also re-asks everyone who accepted the placeholder). People who already had AI features on
  are not asked until they switch it off and on, or the version is bumped.
- **Labs** (still hidden: long-press the version line on About) keeps only **Virtual table**, its
  **Rules engine** and **Game notifications**. "Open Labs" in the stats report and "in Labs" in the
  roast errors now point to Settings.

Labs "Virtual table" only:

- **Pod screen → Table games**: that pod's table games, in progress (Resume for your own seat) and
  finished (opens the match), plus **Start a table game** (the table games screen with this pod chosen,
  created with `group_id`). Server: `GET /api/tables?group_id=` with the pod-membership check the pod's
  members and decks routes use (403 for others); a table made without a pod is in no pod. No schema
  change. With the switch off, the pod screen is exactly as before (no section, no request). Table
  games stay out of stats and the match history.
- **Game notifications** (push, above).

Tests: `__tests__/unit/settings/features.test.tsx` (old values kept for every switch, same keys
written, consent asked once and a no turns nothing on, the screen shows stored values) and
`__tests__/unit/groups/podTableGames.test.tsx` (non-member 403, member list, no section and no request
with the switch off, resume / view / start).

### Not ready for all users (decide before 1.1.0 goes out)

- **New stats**: step B of `docs/STATS_REDESIGN_SPEC.md`. The signed-in stats screens have never been
  run with it on (only the components with sample data); ratings are parked; the old-vs-new comparison
  should be rerun before showing it to everyone. Step C (make it the default) is not done.
- **Killed by**: live since 2026-11-27 but never tried in a real match.
- **New player frames**: no open item found in the code or notes; not checked beyond that.
- **AI features**: the consent is a placeholder; the privacy requirements and legal copy are not
  written yet; narration from recordings needs the recorder (not built); the stats report and the roast
  work with a Claude key. Keep it off by default until the real consent ships.
- Defaults for new installs (all off) are Gabo's call: see open decisions.

## How push works

1. You sit at a live table (`app/table/live/[matchId].tsx`). The first time, if notification permission
   is undecided, the screen shows a short explanation with **Not now** and **Turn on**. Only "Turn on"
   opens the system prompt. Either answer is remembered, and nothing is asked on app launch.
2. With permission, the phone gets its Expo push token (EAS `projectId` from `app.config.ts`) and sends
   `{t:'push', token, locale, enabled}` over the table socket, again after every reconnect. The app also
   sends `{t:'app', state:'active'|'background'}`.
3. The Durable Object keeps that seat's token (`kv.pushRegs`). After every accepted action it reads
   **whom the table waits on** from the engine's own snapshot, after auto-pass has run: `pending.seat`
   (a question; `combat` for the defending seat means blockers), `stack.mustOrder[0]` (triggers to
   order), or `stack.priority`. With the engine off, it reads `activeSeat`. These are the same fields
   the phone shows as "Waiting for X". Nothing is re-derived.
4. It sends nothing while that seat's phone is connected and in the foreground. It waits **8 s** from
   the start of the wait, or from when the phone left, so quick auto-resolves and glances send nothing.
   It sends **one push per wait**, at most **one per seat per 30 s** unless it is a new turn, and gives
   every push from a table the same `collapseId` (iOS) and `tag` (Android), so a new push replaces the
   old one.
5. Texts carry no card names. Title: "Gabo's table" / "Mesa de Gabo". Body: "Your turn" / "Te toca",
   "Waiting for you" / "Te están esperando", "A choice is waiting for you" / "Tienes una decisión
   pendiente", "You are being attacked: declare blockers" / "Te están atacando: declara bloqueadores".
6. Tapping a push opens that table, on both cold and warm start. If that table is already open, it does
   not open a second copy, which would kick the first socket off as "moved to another device".
7. `DeviceNotRegistered` in the push ticket removes the token. Receipts, which Expo's docs suggest
   checking about 15 minutes later, are not polled.
8. Labs → Virtual table → **Game notifications** (default on) turns it off per device. The switch only
   appears on a binary that has the module.
9. On web and on the 1.0.2 binary all of this is a no-op: `expo-notifications` is required only after
   its native module is found.

Server env (optional): `PUSH_OFF=true` stops sending (the local default in `.dev.vars.example`),
`PUSH_URL` points at another endpoint, and `EXPO_ACCESS_TOKEN` is needed only if "enhanced push
security" is turned on in the Expo dashboard.

### Tested here

- `npx jest --watchAll=false --selectProjects unit --testPathPattern 'unit/(services|table)/push'`:
  26 tests. They cover turn change, priority stop, question, blockers, triggers to order, connected and
  foreground suppression, the delay, one push per wait, the rate limit with the new-turn exception,
  words, token validation, and Expo ticket handling with an injected `fetch`.
- The existing unit tests for hooks, game, table, components and i18n still pass (418).
- `table-server/scripts/rules-smoke.cts` against `wrangler dev`: ALL GOOD, with a new line for
  registering a token and going to the background.
- **`table-server/scripts/push-smoke.cts`** (new) against `wrangler dev` with a fake Expo API: ALL GOOD.
  It covers no push while the app is open; nothing in the first seconds, then one push after the delay;
  Spanish; collapse id / tag / data; no repeat for the same wait; a new turn within 30 s; a dead token
  forgotten; a disconnected phone. This exercises the real Durable Object alarm path.
- `npx expo export --platform ios --platform android`: both bundles build.

### Not verified (needs devices and credentials)

- A real push arriving on iPhone and Android, and tapping it on cold and warm start.
- The iOS and Android permission prompts, and the Spanish microphone string on a Spanish-language
  device.
- Whether iOS sends `background` before suspending the socket. If not, the socket closing still counts
  as away, just later.
- Recording with the screen locked. Nothing records yet (see M2 below).
- Android 13+ channel creation before the token, which depends on `google-services.json` being present.

## M2: what this build unblocks, and what already exists

This build carries only the **native base**. The recording feature itself is not built here: no
recorder service, no recording toggle or consent screen, no transcript capture.

| Issue | State after this build |
|---|---|
| REC-001 Native build 1.1.0 | Config done on this branch. Still open: EAS builds, recording with the screen locked on a physical device of each platform, and privacy answers. **Formally blocked by SPIKE-001** (below). |
| KEY-001 Connect Claude and Deepgram keys | **Already exists in Labs** (`services/labs/aiKeys.ts`, `app/labs.tsx`, with keys in SecureStore). Clipboard detection can now use `expo-clipboard`. |
| DECK-007 Moxfield clipboard assist | Unblocked: `expo-clipboard`. |
| REC-004 Recorder service | Unblocked: `expo-audio` (background recording) and `expo-file-system` (5-minute files). Not started. REC-005, REC-006 and REC-007 follow it. |
| TRN-001 Deepgram client | Unblocked for uploading local files (`expo-file-system`). |
| ANL-006, RCP-001/003/005 | **Server side already exists in Labs**: `services/narration.ts`, `app/api/matches/[id]/narration+api.ts`, `roast+api.ts`, `services/labs/roast.ts`. |
| SPIKE-001 | Scripts exist (`scripts/spike-narration/`, last commit 39515cd "recorded result and players' corrections"). I found **no written go/no-go** in `docs/`. |

Code search: no recorder, audio or transcript-capture code under `app/`, `components/`, `hooks/` or
`services/`. No branch or worktree name mentions recording or transcripts. `feature/decklists` is EPIC-07.

## Open decisions for Gabo

1. **Background audio without a recorder: App Review risk.** `UIBackgroundModes: audio` plus a
   microphone string that mentions "Record for AI recap" will be reviewed against a binary where nothing
   records. Apple rejects unused background modes under guideline 2.5.4. Options:
   - **(a)** Build REC-003/REC-004 (at least behind Labs) on this branch before submitting, so the
     reviewer can see recording with the screen locked. Recommended: the build then does what it
     declares.
   - (b) Submit as-is with review notes, and rebuild without `enableBackgroundRecording` if rejected.
   - (c) Ship push first, with `enableBackgroundRecording: false` and no microphone, and do a second
     native build for M2.
2. **SPIKE-001 go/no-go.** REC-001 says it is blocked by the spike. Write down the result, or confirm
   it is a go.
3. Android notification icon: optional, a 96×96 all-white PNG for `expo-notifications` `icon`. Without
   it Android uses the app icon, which may show as a white blob in the status bar.
4. Defaults for new installs of the four Settings features: all off today, kept off. AI features must
   stay off until the real consent screen ships; the other three are yours to choose.
5. iPad: the old app.json orientation keys never applied. Keep it that way, or add them to
   app.config.ts on purpose.

## Checklist: only Gabo can do these

### Apple

- [ ] developer.apple.com → Identifiers → `com.aboutagency.mtgtracker` → turn on **Push
      Notifications**. This step is needed because `eas.json` production sets
      `EXPO_NO_CAPABILITY_SYNC=1` (commit ddbecaf, for Apple Sign In), so **EAS will not turn it on for
      you**. Keep Sign In with Apple on.
- [ ] `eas credentials -p ios` → production → **Push Notifications: set up a push key** (APNs key,
      stored by EAS). Then remove the current **provisioning profile** in the same menu so the next
      build makes one with the push entitlement. The old profile has no `aps-environment`, and signing
      would fail.
- [ ] App Store Connect → App Privacy: add **Audio Data**. Recorded only after the player turns it on;
      used for app functionality; sent to Deepgram and Anthropic with the user's own key; transcript
      kept temporarily (TRN-002). Decide whether it is "linked to the user". Push tokens are normally not
      declared.
- [ ] Review notes: Game notifications are Labs-only (how to reach them), the microphone is used only
      for the opt-in match recording, and how to test it (see decision 1).

### Android / Firebase

- [ ] Firebase console → project → add an Android app `com.aboutagency.mtgtracker` → download
      `google-services.json`.
- [ ] Store it as an EAS file variable (not in git):
      `eas env:create --environment production --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret`
      (and `--environment preview` too if preview builds should get push).
- [ ] Firebase → Project settings → Service accounts → generate a key (JSON) →
      `eas credentials -p android` → production → **Google Service Account → FCM V1** → upload.
- [ ] Play Console → App content: **foreground service** declaration for `microphone` (Play asks for a
      short video) and **Data safety** (audio recordings, collected and shared as above; device IDs if
      you count the push token).
- [ ] Upload the 1.1.0 AAB to the **same closed-testing track** as 1.0.2 so the 14-day clock is not
      restarted on a new track.

### EAS

- [ ] `eas env:list --environment production` shows `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`,
      `EXPO_PUBLIC_API_URL` and `GOOGLE_SERVICES_JSON` (and anything else 1.0.2 OTAs use).
- [ ] Before building, merge the current `develop` **into this branch**, never the other way, so the
      JS embedded in the binary is current. Re-run the tests.
- [ ] `eas build --platform ios --profile production` and `eas build --platform android --profile production`
- [ ] `eas submit --platform ios --latest`, then the Android AAB to the closed-testing track (above).

### Table server (can go any time)

- [ ] The server change is backward compatible: 1.0.2 phones never send `push` or `app`, and with no
      token nothing is sent. It can be deployed before the binary by putting **only the
      `table-server/` commit** on `develop` (cherry-pick 786c802; no version bump), then
      `cd table-server && pnpm run deploy`. No new secret is required.

## Cut-over order

1. Both binaries are approved: iOS App Store and Android closed testing.
2. Release 1.1.0 on the App Store.
3. **Before merging**, tag the last 1.0.2 commit on `develop`: `git tag runtime-1.0.2 develop`, then
   `git push origin runtime-1.0.2`.
4. Merge this branch into `develop` and push. Vercel deploys. Wait until it is Ready.
5. `eas update --channel production --environment production --message "1.1.0 …"`. This reaches only
   1.1.0 binaries.
6. 1.0.2 phones keep the last 1.0.2 OTA until they update. To fix something for them later:
   ```bash
   git switch -c hotfix-1.0.2 runtime-1.0.2      # app.config.ts says 1.0.2 here
   # make the fix (JS only), commit
   eas update --channel production --environment production --message "1.0.2 hotfix: …"
   ```
   EAS serves each update to the matching runtime on the same channel, so both runtimes coexist. Never
   cherry-pick code that needs a 1.1.0 native module into the 1.0.2 line. The push code is safe there
   because it checks for the module first.
7. After that, the M2 features (recorder, transcript, recap) ship as OTAs on runtime 1.1.0.

## Commands to re-check this branch

```bash
npx expo config --type public | grep -E "version|buildNumber|versionCode"
npx expo-doctor
APP_ENV=production npx expo prebuild --no-install && rm -rf ios android   # inspect, then remove
npx tsc --noEmit -p .                                                     # 23 here, same as develop
npx jest --watchAll=false --selectProjects unit --testPathPattern 'unit/(services|table)/push'
cd table-server && npx tsc --noEmit -p . \
  && npx wrangler dev --port 8792 --ip 127.0.0.1 --var PUSH_OFF:false --var PUSH_URL:http://127.0.0.1:8799/push
pnpm push-smoke      # in table-server, in another terminal
```

## M2 recorder progress (branch `claude/recorder-m2-cf8573`)

Resume from here if a run is interrupted. Design: ADR-009 / ADR-010 in `docs/planning/07_ARCHITECTURE.md`.
Code: `services/recording/*` (phone), `services/recordings.ts` + routes under `app/api/matches/[id]/` (server),
`components/recording/*`, `app/match/[id]/record.tsx`. Tests: `__tests__/unit/services/recording/` (65).

Done:
- [x] Schema + hand-written migration `docs/migrations/0020_match_recordings.sql` (**not applied anywhere**)
- [x] Server: `recordings`, `transcripts`, `recap-input` routes, `PUT narration`; JSON only, 2 MB cap; transcript deleted when the recap publishes, at the 10-day cap on read, and by the daily cron (`vercel.json` crons, needs `CRON_SECRET` in Vercel)
- [x] Phone: recorder (AAC mono 32 kbps, ~5-minute files cut only in the foreground, pause, interruption → paused, background audio / Android FGS), local store in the private cache folder
- [x] Phone: Deepgram client (`mip_opt_out=true` on every request, key only to api.deepgram.com), backoff retry, audio deleted the moment Deepgram answers, text kept locally only until the server stored it
- [x] Phone: Claude analysis with the player's key (`claude-opus-5-5`, one call, strict JSON, validated), draft saved
- [x] UI: Record button + indicator in the tracker header, tell-your-table screen (+ mic pre-screen, Android notification permission, key test, 5-second "say yes" banner), pipeline card on results and match detail, launch sweep (72 h + leftovers prompt), recap "AI-written" label and "quotes are kept" note
- [x] `purgeRecordingData()` (`services/recording/purge.ts`); also called automatically when the app sees a sign-out
- [x] `deleteRecordingRows(userId, matchIds)` in `services/recordings.ts` for the account-deletion code
- [x] REC-006: starting a recording marks any other running recording of the match `handed_off`; the first phone checks every 30 s, stops and keeps its files for upload at match end, and says so in the header
- [x] R-A4: "Report this recap" link (whole recap) and "Report" next to Hide on long-press; stores only kind + key in `recap_reports` (added to migration 0020), never text
- [x] `npx tsc --noEmit -p .` = 23 errors (baseline); `npx expo export` iOS + Android bundles build; 67 recording tests

Left (other session / owner / device):
- [ ] Settings session: mount `<RecordingStorageRow />` (components/recording) in Settings → AI features; call `purgeRecordingData()` in sign-out and account deletion; call `deleteRecordingRows(userId, personalMatchIds)` in `services/account.ts` before deleting matches
- [ ] Apply migration 0020 to `mtg-tracker-prod` before the server deploy; set `CRON_SECRET` in Vercel
- [ ] Phone test on a real iPhone and Android (see the report / below)

Choices made without asking (Gabo away), each with its reason:
- **Transcript readable only by the player(s) who recorded the match**, not by every player (TRN-002 / R-D5 say match players). Reason: only the recording phone runs the analysis; the narrower rule satisfies R-D5b and keeps the text out of every other phone.
- **No rewrite of the recap at publish (RCP-004).** Reason: flagged parts are already left out of every read for everyone, so publishing needs neither the transcript nor the uploader's phone to be online; a rewrite would also keep the transcript alive longer than the review.
- **Recording starts in the match, by a tap, not by a setup toggle (REC-003).** Reason: Gabo's decision; the tell-your-table screen shows every time, which also covers a restart and a hand-off (R-C5).
- **Files are cut only while the app is in the foreground.** Reason: Android 14+ forbids starting a microphone foreground service from the background, so cutting with the screen locked would stop the recording; a locked stretch becomes one longer file.
- **Interrupted or killed recording = new recording.** Reason: after a crash there is no consent on screen; a new one needs the tap (R-C5). The cut-off file is tried; if Deepgram cannot read it, it is deleted at once.
- **Audio deleted on Deepgram's answer; text kept on the phone only until the server stored it** (TRN-001 said "when safely stored"). Reason: Gabo's decision / R-D1, without losing a paid transcript to a server hiccup.
- **Leftovers: 72 hours from the start of the recording** (REC-007 said 10 days). Reason: D3.
- **Analysis: one Opus call, threshold 0.6, no chunking** (ADR-010). Reason: the spike's numbers with that shape; chunking only if a match ever exceeds the context window.
- **No `match_events.occurred_at` (REC-002).** Reason: the spike lined audio and log up with server time and the ±60 s window absorbs the debounce delay; it would add a column on a hot table for no measured gain.
- **No guided roll-call (REC-003, optional).** Reason: the spike mapped speakers at 0.8–0.9 from decklists alone.
- **No "Wi-Fi only" default (ANL-004).** Reason: needs a network-state native module not in the 1.1.0 build; segments are small (≈2.4 MB per 5 min).
- **Android notification text is expo-audio's fixed "Recording audio / Tap to return to app"** (R-I4 wanted custom copy). Reason: not configurable without patching the native module; the on-screen indicator carries the full wording.
- **ANL-005 (fix who is who and rerun) not built.** Reason: P2; a wrong cause can be hidden by any player in review; a rerun costs a full Claude call. Can ship as an OTA before review closes.
- **Hand-off merge:** whichever recording phone finishes last writes the final draft from all recordings' text (later drafts replace earlier ones, as RCP-003 already resets flags/approvals).
- **"Report this recap" goes to a table only**, no email/alert to the developer. Reason: keeps text out of any other channel; read it with `select * from recap_reports order by created_at desc`.

### Phone test (each platform, 1.1.0 dev or store build)

1. Settings → AI features on (consent), connect both keys. Start an account match.
2. Tracker header shows **● Record**. Tap it → tell-your-table → **Everyone agrees** → mic prompt (first time) → Android: notification prompt → "Say yes out loud now" for 5 s → back to the tracker with the red **● Recording** pill and a running clock. Android: a "Recording audio" notification is shown.
3. Lock the screen for 10 minutes, talking at the table. Unlock: the pill is still red and the clock counts ~10 minutes more.
4. Tap the pill: it turns grey (Paused). Tap again → menu → Resume.
5. Close the match (win). On results the **AI recap** card shows Transcribing n of m → Writing the recap → Draft ready.
6. Match detail shows the draft recap with "Written by AI…" and the "quotes are kept" note. Every seated account player approves → the recap is published.
7. Confirm deletion: no `match-recordings` folder content (Settings line reads "No recorded audio"), and in the DB `select count(*) from match_transcripts where match_id = '<id>'` is 0. Also try: abandon a recorded match → audio gone at once; sign out mid-recording → nothing left.
