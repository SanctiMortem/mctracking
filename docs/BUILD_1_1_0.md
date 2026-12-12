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
  - **Push mode (privacy finding G12).** The finding read `app.json`, which said `"mode": "development"`.
    EAS does not use that value: `app.config.ts` replaces the plugin list and sets
    `mode: APP_ENV === 'production' ? 'production' : 'development'`, and `eas.json`'s production
    profile sets `APP_ENV=production`. Checked: `APP_ENV=production npx expo config --type introspect`
    gives `aps-environment: production`; without `APP_ENV` it gives `development`, as a development
    build should. `app.json`'s mirror now says `"production"` too, so it cannot mislead. At store
    signing EAS uses the distribution profile, which must include Push (see the Apple checklist: the
    capability is enabled by hand because of `EXPO_NO_CAPABILITY_SYNC=1`).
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
  "Get a key"). These are the **same device flags** as the Labs switches (`labs_frame_experiment`,
  `labs_new_stats`, `labs_killed_by`, `labs_enabled`). No API route is gated on these flags: stats v2,
  narration, roast and sync (`?killers=1`) are only called by devices with the switch on.
- **Defaults (Gabo, 2026-12-11).** New player frames, New stats and Killed by are **on** for a new
  install; AI features stays **off** until its consent. A device keeps what it has stored: turning
  one of the three off now stores `'0'` (a stored off stays off), `'1'` is on as before, nothing stored
  is on (`services/labs/aiKeys.ts` `readDefaultOn`). **Edge:** 1.0.2 *deleted* the key when a switch
  went off, so a phone that turned one off on 1.0.2 has nothing stored and reads as on after 1.1.0. It
  cannot be told apart from a new install; these were Labs-only switches, so it affects only Labs users
  who tried one and turned it off again.
- **AI features consent** (`app/ai-consent.tsx`, `services/aiConsent.ts`): a full-screen page with the
  copy of `docs/legal/APP_REVIEW_NOTES_1_1_0.md` §3 in EN/ES, revision of 2026-12-11 (names Anthropic
  and Deepgram and what each receives, keys and terms, "we never receive your audio or your keys",
  what we keep: the transcript on our server at most 10 days, approved recaps with short quotes; no age
  line). Two real choices: only **Turn on AI features** is a yes; **Not now**, Android back or leaving
  the screen any other way is a no. Privacy policy and Terms links (the Terms page,
  `/terms`, is drafted in `docs/legal/TERMS_DRAFT.md` and **not published yet**: it 404s until then).
  `AI_CONSENT_VERSION` is now `'1'` (was `'placeholder-1'`), so nobody counts as having agreed to the
  real copy. Asked on turning AI features on in Settings, and before a **stats report** (`app/report.tsx`)
  or a **roast** (`components/labs/MatchNarration.tsx`); the services themselves (`runStatsReport`,
  `runSummary`, `runRoast`) also refuse without consent (`no_consent`, EN/ES message), so nothing goes
  to Claude without that yes, even for phones that had AI features on before 1.1.0.
- **Key wording** (`settings.aiKeysIntro`, EN/ES, from §6 of the review notes): "stored only on this
  phone, in its secure storage", true on both platforms (iOS Keychain, Android Keystore-backed storage);
  "keychain" is gone from the app and its comments.
- **Sign-out and account deletion** remove both AI keys and the consent from the phone
  (`forgetAiOnThisPhone`, before Clerk signs out). **Uninstall:** on iPhone, Keychain items can
  survive deleting the app, so keys saved by someone who uninstalled without signing out can still be
  there after a reinstall. Not handled in this build (it would need a first-launch marker outside the
  Keychain); the wording promises removal only on remove, sign-out and deletion.
- **Account deletion** (`services/account.ts`) now empties every table with a foreign key to a personal
  match before the match (annotations, flags, approvals, roasts, narrations, table seats and events,
  results, events, participations, children before parents), plus the user's own `stats_reports` and
  `narration_approvals`. Before, a personal match with a narration (or a table game) made the delete
  fail on a foreign key. No schema change; sequential and safe to rerun. AI rows on pod matches stay
  with the pod, like the matches.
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

Tests: `__tests__/unit/settings/features.test.tsx` (fresh install: three on, AI off; a stored off stays
off; same keys written; consent screen opened once, a no turns nothing on, a placeholder yes does not
count; sign-out removes both keys before Clerk signs out), `__tests__/unit/settings/aiConsentScreen.test.tsx`
(accept is the only yes, Not now and leaving are a no, report / summary / roast send nothing without
consent), `__tests__/unit/services/account.test.ts` (every table with a foreign key to matches is
emptied, children before parents, before the matches and before Clerk) and
`__tests__/unit/groups/podTableGames.test.tsx`.

### Checked before turning New stats on by default

- **Old-vs-new comparison, rerun 2026-12-11** on the prod pod (read-only,
  `scripts/stats-compare/compare.ts`): player ranking, matches and wins agree for every player;
  head-to-head 15 of 15 pairs identical; deck best / worst matchups 65 of 65 identical. Different by
  design (the spec's new rules): top decks order (23 of 53 at another position, because of the new
  minimum and tie-breaks) and colour chips (25 of 53 decks).
- **Not checked:** the signed-in stats screens with v2 on. The web preview cannot sign in (Clerk), so
  only the components have been seen with sample data. Open them on a phone before submitting.

### Still open before 1.1.0 goes out

- **Killed by** still needs **one real match** (live since 2026-11-27, never used in one).
- **New player frames**: no open item found in the code or notes; not checked beyond that.
- **AI features**: narration from recordings needs the recorder and transcript (not built). The
  "Remove your Deepgram key?" confirmation of §6 belongs with recording and is not added. The Terms page
  must be published before submission (the consent links to it).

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

1. ~~Background audio without a recorder: App Review risk.~~ **Settled (Gabo, 2026-12-11):** 1.1.0 is
   **not submitted until the recorder and transcript are built**, so one review covers push and
   recording and the binary does what `UIBackgroundModes: audio` and the microphone string declare. The
   recorder is built in a separate session on a branch cut from this one.
2. **SPIKE-001 go/no-go.** REC-001 says it is blocked by the spike. Write down the result, or confirm
   it is a go.
3. Android notification icon: optional, a 96×96 all-white PNG for `expo-notifications` `icon`. Without
   it Android uses the app icon, which may show as a white blob in the status bar.
4. ~~Defaults for new installs.~~ **Settled (2026-12-11):** frames, new stats and Killed by on; AI
   features off until consent (above).
5. iPad: the old app.json orientation keys never applied. Keep it that way, or add them to
   app.config.ts on purpose.

## Choices made without asking (Gabo away, 2026-12-11)

Each is the option recommended at the time; change any of them freely.

- **1.0.2 "off" edge on the new defaults:** accepted, not worked around. A migration marker cannot tell a
  1.0.2 "off" from a new install either (1.0.2 stored nothing), and it only affects Labs users.
- **iPhone keys surviving an uninstall:** not handled in 1.1.0; the key wording promises removal only on
  remove, sign-out and deletion, which is what the code does. A first-launch cleanup needs a marker
  outside the Keychain and can come with the recorder.
- **Consent is cleared on sign-out and deletion**, with the keys, so the next person on the phone is asked.
- **AI rows on pod matches stay on account deletion** (recaps, roasts, flags), like the pod matches; only
  the user's own approvals and stats reports go.
- **`app.json` mirror set to production push** rather than left as is, so nobody else reads it as a bug.
- **Terms link points at `/terms`** before the page exists, so it works once `docs/legal/TERMS_DRAFT.md`
  is published; publish it before submitting.
- **"Remove your Deepgram key?" confirmation** (review notes §6) left for the recorder session.

## Checklist: only Gabo can do these

### Apple

- [x] *(Done 2026-12-11: Push enabled on the app ID by hand.)* developer.apple.com → Identifiers → `com.aboutagency.mtgtracker` → turn on **Push
      Notifications**. This step is needed because `eas.json` production sets
      `EXPO_NO_CAPABILITY_SYNC=1` (commit ddbecaf, for Apple Sign In), so **EAS will not turn it on for
      you**. Keep Sign In with Apple on.
- [x] *(Push key done 2026-12-11: APNs key attached in EAS, team 3GDMWA93Y3. Still to check: the provisioning profile is regenerated with `aps-environment` before the store build.)* `eas credentials -p ios` → production → **Push Notifications: set up a push key** (APNs key,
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

- [x] *(Done 2026-12-11.)* Firebase console → project → add an Android app `com.aboutagency.mtgtracker` → download
      `google-services.json`.
- [x] *(Done 2026-12-11: `GOOGLE_SERVICES_JSON` exists as a production file variable in EAS.)* Store it as an EAS file variable (not in git):
      `eas env:create --environment production --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret`
      (and `--environment preview` too if preview builds should get push).
- [ ] *(In progress 2026-12-11: the FCM key is being attached.)* Firebase → Project settings → Service accounts → generate a key (JSON) →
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
`components/recording/*`, `app/match/[id]/record.tsx`. Tests: `__tests__/unit/services/recording/`, `__tests__/unit/services/account.test.ts`, `__tests__/unit/table/retention.test.ts`, `__tests__/unit/settings/`.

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

Second pass (2026-12-11, after merging `claude/native-1-1-0-push-mic-c44ae0` at 2472329; this branch now owns settings, consent and account deletion):
- [x] One consent flow: `app/ai-consent.tsx` with the final copy of `APP_REVIEW_NOTES_1_1_0.md` §3; recording screens with §4–§5; `AI_CONSENT_VERSION` bumped once to `'2'`
- [x] Sign-out and account deletion: `purgeRecordingData()`, keys and consent forgotten, push token invalidated (`forgetPushOnThisPhone`, R-PUSH3)
- [x] Account deletion (`services/account.ts`): pod recaps scrubbed first (the user's quotes removed, name → "Former player", R-D6; `services/recording/formerPlayer.ts`), then `deleteRecordingRows`, `recap_reports`, and the M2 tables in `PERSONAL_MATCH_CHILDREN`; every step re-runnable
- [x] Settings → Data → "Recorded audio on this phone" (`RecordingStorageRow`, R-D7)
- [x] "Remove your Deepgram key?" / Claude key confirmations say what happens to a recording in progress; removing a key or turning AI features off stops it (R-K4)
- [x] Review finished = every account player approved, **or** the recording player taps *Publish now* once the draft has been visible 24 h (`publishNarrationEarly`, POST narration `{action:'publish'}`), else the 10-day cap
- [x] Phone copy of the transcript deleted as soon as the server confirms it stored it (already so: `pipeline.ts` deletes the local text right after the POST succeeds)
- [x] Table server (G15 / R-T1): ended or abandoned tables delete their Durable Object storage once the events are in Neon, leaving a tombstone with no personal data; push tokens dropped 30 days after last use (`table-server/src/retention.ts`, unit tests, `scripts/retention-smoke.cts` 8/8 on `wrangler dev`)
- [x] Android recording notification: own title/text/channel/Stop in EN and ES (`patches/expo-audio@55.0.18.patch`, pnpm `patchedDependencies`) — **native**, compiles only in a new build, not verified here
- [x] `/terms` and the new `/privacy` (`public/terms.html`, `public/privacy.html`, built by `node scripts/legal-pages.mjs` from `docs/legal/*_DRAFT.md`, EN + ES); Terms link in About & Legal; review notes' test steps rewritten to the built flow

Only Gabo can fill (marked on the pages, regenerate with `node scripts/legal-pages.mjs` after editing the drafts):
- [ ] Company legal name and address — Terms intro (EN/ES), Privacy §1 and §15 (EN/ES)
- [ ] Publication date — Terms and Privacy, EN and ES
- [ ] Lawyer review of both drafts (⚖️ points) before the pages are deployed

Left (owner / device):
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
- ~~Android notification text fixed~~ → **patched** in the second pass (see above). Text "Open the match to pause" rather than the notes' "Tap to pause". Reason: tapping the notification opens the app, it does not pause; the system Stop button stops the recorder natively and the app then shows it as paused.
- **ANL-005 (fix who is who and rerun) not built.** Reason: P2; a wrong cause can be hidden by any player in review; a rerun costs a full Claude call. Can ship as an OTA before review closes.
- **Hand-off merge:** whichever recording phone finishes last writes the final draft from all recordings' text (later drafts replace earlier ones, as RCP-003 already resets flags/approvals).
- **Former player:** a "quote of theirs" = the evidence quote of a life change their seat caused, and the evidence line of a speaker the analysis mapped to them; their name is replaced (whole word, any case) in headline, narrative, moments, debates, speakers and roast. Reason: those are the only places a quote is tied to a person; free text has no speaker field. Runs before the player is renamed, because it needs the old name.
- **Publish after 24 h measured from when the draft was saved** (`match_narrations.updated_at`), so a re-analysis restarts the 24 h. Reason: the others must have had 24 h with the text that gets published.
- **Removing a key / turning AI off stops a recording in progress but keeps its audio** (72 h at most). Reason: R-K4 says stop; deleting would lose a game the table agreed to record, and a key put back in time can still transcribe it.
- **Ended tables: storage deleted right after the Neon copy**, not after a grace period, with a tombstone so phones still hear "ended" and `/setup` cannot recreate the table (409). Reason: the policy says "within 14 days"; nothing reads an ended table, so there is no reason to wait. A live table is never touched: any action or reconnect moves its 14-day clock.
- **Push tokens: `usedAt` set on registration, last use = later of that and the last notification sent.** Tokens stored before this change count from now (kept), since they would otherwise all drop at once.
- **Sign-out invalidates the push token** with `unregisterForNotificationsAsync` instead of telling each table. Reason: the phone does not know which tables hold its token; the next send to an invalid token gets DeviceNotRegistered and the table forgets it.
- **Terms and privacy pages are one page per document, English then Spanish** (`#en` / `#es`), generated from the drafts by a script. Reason: one source of truth the lawyer edits; the app's links stay `/terms` and `/privacy`.
- **Legal drafts copied into this branch** (`docs/legal/`, `docs/planning/M2/PRIVACY_REQUIREMENTS.md`), as they were untracked in the main checkout. Reason: the pages are generated from them.
- **ANL-005 still not built** (second look): the recap flow is complete without it — wrong causes can be hidden by any player, *Report* exists, and the draft already shows each speaker's mapped player, confidence and evidence. It needs the transcript, the recording player's phone and a full Claude call; it can ship as an OTA. Other M2 items not built, same reasoning: guided roll-call (REC-003, optional), Wi-Fi-only (ANL-004, needs a native module), `occurred_at` (REC-002). DECK-*, DSTAT-*, STAT-*, CMDR-*, ANL-006 are other epics, not part of the recording flow.
- **R-K3 (keys `WHEN_UNLOCKED_THIS_DEVICE_ONLY`) not changed.** Reason: on iOS the read query must carry the same accessibility, so changing it would make keys already saved unreadable; needs a migration path tested on a device.
- **"Report this recap" goes to a table only**, no email/alert to the developer. Reason: keeps text out of any other channel; read it with `select * from recap_reports order by created_at desc`.

### Phone test (each platform, 1.1.0 dev or store build)

1. Settings → AI features on (consent), connect both keys. Start an account match.
2. Tracker header shows **● Record**. Tap it → tell-your-table → **Everyone agrees** → mic prompt (first time) → Android: notification prompt → "Say yes out loud now" for 5 s → back to the tracker with the red **● Recording** pill and a running clock. Android: a "Recording the table for the AI recap" notification is shown (Spanish phone: "Grabando la mesa para el resumen con IA").
3. Lock the screen for 10 minutes, talking at the table. Unlock: the pill is still red and the clock counts ~10 minutes more.
4. Tap the pill: it turns grey (Paused). Tap again → menu → Resume.
5. Close the match (win). On results the **AI recap** card shows Transcribing n of m → Writing the recap → Draft ready.
6. Match detail shows the draft recap with "Written by AI…" and the "quotes are kept" note. Every seated account player approves → the recap is published.
7. Confirm deletion: no `match-recordings` folder content (Settings line reads "No recorded audio"), and in the DB `select count(*) from match_transcripts where match_id = '<id>'` is 0. Also try: abandon a recorded match → audio gone at once; sign out mid-recording → nothing left.

## Trial integration `integration/1-1-0-preview` (2026-12-11)

Cut from `claude/recorder-m2-cf8573` at 2bb5a3c, then merged `claude/match-fixes-copy-mdfc-hold-pass-6c86c7` (08fc71e) and `claude/theme-default-new-theme-shine` (d8bd222). Not merged anywhere, not pushed.

Conflicts and how they were resolved:
- match fixes: **none** (`app/_layout.tsx`, locales, `table-server/scripts/rules-smoke.cts` merged on their own).
- theme: **`app/labs.tsx` only**. The theme side still had the Labs API-key cards and added the Gold shine card; the 1.1.0 side had moved keys to Settings → Features. Kept Virtual table, Rules engine, Game notifications, then Gold shine; dropped the old key cards; `Pressable` import added. `app/settings.tsx`, `app/_layout.tsx` and the locale files merged on their own and parse.

Checks on the merged tree:
- `npx jest --watchAll=false rules game table hooks i18n settings theme recording account`: 255 suites passed (1 skipped), 2,600 tests passed, 9 skipped, 8 todo.
- `npx tsc --noEmit -p .`: 23 errors = the baseline; `table-server` typecheck clean.
- `scripts/push-smoke.cts`: all good. `scripts/retention-smoke.cts`: 8/8.
- `scripts/rules-smoke.cts`: **3 failures, all in the `[flow]` block** (Ana passed for on a Shock that targets her; Hold: All stop; Pass ends Hold: All). The same 3 fail on `claude/match-fixes-copy-mdfc-hold-pass-6c86c7` alone, so the merge did not cause them; left for the match-fixes owner (`rules/`, `game/` were not touched here).
- `npx expo export` iOS (entry-fdf4a3c…hbc, 9.7 MB) and Android (entry-123a91e…hbc, 9.8 MB): built.
- Noticed in passing: `rules/engine/conditions.ts` has two `case 'commander_identity_colors'` clauses (esbuild warns; the second is dead). Present on every branch.

### Re-run after the match-fixes smoke fix (match-fixes af8decf merged, no conflicts)
- jest (same set): 256 suites passed (1 skipped), 2,602 tests passed.
- `npx tsc --noEmit -p .`: 23 = baseline; `table-server` typecheck clean.
- `scripts/rules-smoke.cts`: ALL GOOD three runs in a row (the `[flow]` failures were the smoke assuming who wins the opening roll, fixed on match-fixes ea3070c). The duplicate `commander_identity_colors` case is gone (af8decf).
- `scripts/push-smoke.cts`: ALL GOOD. `scripts/retention-smoke.cts`: 8/8.
- `npx expo export`: iOS (entry-7fbf93d…hbc, 9.7 MB) and Android (entry-7eee289…hbc, 9.8 MB) built.

## Crash check without Gabo's phone (2026-12-12, `integration/1-1-0-preview`)

What was done here, and what a phone still has to prove. Builds use the `crashcheck-ios` / `crashcheck-android` profiles in `eas.json`: production API and production Clerk key, `APP_ENV=production`, update channel `crashcheck` (nothing on `production`), internal distribution, uploaded from this worktree (no push).

### Static checks
- `npx expo-doctor`: 18/20. Failed: (1) local Xcode 11.5 is too old for SDK 55 (irrelevant: EAS builds with its own Xcode); (2) 16 packages are a few patch versions behind SDK 55's expected ones (expo 55.0.14 → ~55.0.32, react-native 0.83.4 → 0.83.10, expo-updates, expo-router…). `npx expo install --check` lists the same 16. **Choice: not upgraded before this check.** Reason: the check is meant to prove the tree that will ship; a 16-package bump is its own change and needs its own build and test round. Worth doing right after 1.1.0 or before the store build if a crash points at one of them.
- Clean `pnpm install --frozen-lockfile` in a scratch copy applies `patches/expo-audio@55.0.18.patch` (values + values-es strings present, the service reads them). EAS installs with the same pnpm `patchedDependencies`, no `postinstall` needed.
- `APP_ENV=production npx expo prebuild --no-install --clean` (scratch copy) for both platforms:
  - iOS Info.plist: `UIBackgroundModes = [audio]` only; `NSMicrophoneUsageDescription` EN, Spanish in `es.lproj/InfoPlist.strings`; entitlements `aps-environment = production`; no Sign in with Apple entitlement (as before: Apple sign-in goes through Clerk's web flow; prebuild warns that `usesAppleSignIn` needs expo-apple-authentication).
  - AndroidManifest: `RECORD_AUDIO`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, `POST_NOTIFICATIONS`, `MODIFY_AUDIO_SETTINGS`; `expo.modules.audio.service.AudioRecordingService` with `foregroundServiceType="microphone"`; default notification channel `table`. Also `SYSTEM_ALERT_WINDOW` (Expo template default, was in 1.0.2 too).
- Firebase missing on Android (no `google-services.json`): read the code. At launch only `setNotificationHandler`, `getLastNotificationResponseAsync` (caught) and the response listener run; none needs Firebase. The token is asked for only when a live table is joined, inside `getPushToken`'s try/catch (returns null, logs one line). Confirm on the APK: join a table on Android → no crash, no push.

### Launch tests in the cloud: not run
EAS Workflows can run Maestro on a cloud iOS simulator / Android emulator from a local upload (`eas workflow:run` packages the local folder, no push). But expo.dev/pricing shows "Run Maestro end-to-end test jobs" as **not available on the Free plan** (Starter and up: $0.05 per run plus CI minutes), and the `sanctimortem` account is on Free. Per the brief (no paying, no new accounts), stopped here. A flow is ready in `.maestro/launch.yml` (cold launch → sign-in screen → guest tracker, with screenshots) for Maestro on a device. This Mac has `adb` but no Android emulator or system image (an old `Android_Accelerated_Oreo` AVD definition without its image); installing them is a ~2 GB download that needs Gabo's OK.

### If a phone is connected by USB
Android (Gabo's Android phone, USB debugging on):
```bash
adb devices                                   # the phone must show as "device"
curl -L -o /tmp/crashcheck.apk "<APK URL from the crashcheck-android build page>"
adb uninstall com.aboutagency.mtgtracker      # only if the Play build is installed: signatures differ; deletes its local data
adb install -r /tmp/crashcheck.apk
adb logcat -c
adb shell monkey -p com.aboutagency.mtgtracker -c android.intent.category.LAUNCHER 1
adb logcat -v time AndroidRuntime:E ReactNativeJS:V ReactNative:V ExpoModulesCore:V '*:S'   # live; Ctrl-C to stop
adb logcat -b crash -d                        # native crashes since the clear
adb shell dumpsys activity services expo.modules.audio | grep -i foreground   # while recording: the FGS runs
adb shell dumpsys notification --noredact | grep -A3 -i "recording the table"  # the recording notification text
```
With Maestro installed (`curl -Ls https://get.maestro.mobile.dev | bash`, needs OK): `maestro test .maestro/launch.yml`.

iPhone, from this Mac (Xcode 11.5 cannot install or debug current iOS builds):
- Install: an internal (ad hoc) build needs the iPhone's UDID registered (`eas device:create`, then a build with an ad hoc profile) and opens from the build page's QR code; or TestFlight from a store build. Either way, no cable is needed.
- Logs: the Mac's Console.app can stream a cabled, trusted iPhone's log (pick the device in the sidebar, filter "MTGSliverTracker"); this may or may not work with macOS 13 and a newer iOS. Crash reports: on the iPhone, Settings → Privacy & Security → Analytics & Improvements → Analytics Data → `MTGSliverTracker-*.ips`, share by AirDrop.

### Only a real phone can show
- recording keeps going with the screen locked for 10+ minutes (iOS background audio; Android microphone FGS started from the foreground and kept while locked);
- the Android recording notification shows the patched text (EN and ES) and its Stop button leaves the app in a sane, paused state;
- the microphone prompt in Spanish on iOS;
- real push delivery (needs `google-services.json` and the APNs key, neither set up yet);
- audio from a real table good enough for Deepgram, and the whole recap flow on two phones.

## Legal changes R2 (recorder branch, 2026-12-11)

Source: `docs/planning/M2/PRIVACY_REQUIREMENTS.md` §7.1/§7.2 and the six final drafts in `docs/legal/` (copied from the main checkout). What was built for each item, and the choices made without asking:

1. **16+ at the table (R-C7).** Start button: "Everyone at the table is 16+ and agrees — start recording" / "Todos en la mesa tienen 16+ y están de acuerdo — empezar a grabar". Rule: "Don't record if anyone at the table is under 16." No age check for account holders (D6).
2. **Read-aloud notice (R-A8).** New quote from APP_REVIEW_NOTES §5 (About Agency, at most 10 days, only approving account players quoted, anyone can hide or ask About Agency to delete, 16+ question); extra rule line linking `/privacy` (tappable).
3. **Quotes at publish (R-A6).** `services/recording/publishQuotes.ts` (pure, tested) + `scrubQuotesForPublish` in `services/narration.ts`, run before every publish (all approved, early publish, 10-day cap). Evidence quotes kept only when the life change's source seat belongs to an approving account player; speaker evidence kept only for speakers mapped to an approving player; any quoted span of 4+ words left in the headline / narrative / moments / debates becomes "[…]". *Choice:* guests' words are **removed**, not reworded by AI — rewording would need a second Claude call with the user's key at publish time, which the server does not have. The analysis prompt now also forbids quoting outside evidence fields, so the story rarely loses anything.
4. **Deletion on request (R-D9, R-D10).** *Choice:* support tooling, not an app route (no new way in): `scripts/support/recording-deletion.ts` (`show` / `person` / `child`, dry run without `--yes`), logic in `services/recording/supportDeletion.ts`, procedure in `docs/SUPPORT_DELETION.md`. One person: their utterances (by seat → mapped labels, or given labels), their seat's evidence quotes, their speaker evidence. Child: the match's whole transcript, recap, annotations, flags, approvals, roast, reports and recording rows; the match log stays.
5. **Terms acceptance by tap (R-K9).** Notice with blue underlined links above the sign-in buttons ("By tapping Create account, or continuing with Google or Apple, you agree…"); one-time **Agree and continue** sheet (`components/legal/TermsGate.tsx`) for every signed-in account that has not accepted `TERMS_VERSION` (`services/legal/terms.ts`, now `1.1.0-r2`); **Agree and connect** sheet with an unticked box linking the provider's terms and ours before a key is saved (`components/legal/ConnectKeySheet.tsx`). *Storage choice:* **Clerk public metadata** (`terms`: version, acceptedAt, last 50 acceptances with context), written only by the server (`POST /api/legal/terms`, server sets time and version) — **no migration 0021**. *Choices:* the app has no separate "Create account" button (OAuth and the email button create accounts), so the binding tap for new accounts is the same Agree and continue sheet right after first sign-in, and the notice names all three buttons; offline, the sheet is skipped and asked again next launch. Needs `CLERK_SECRET_KEY` on Vercel (already set).
6. **No profanity (R-A7).** Recap analysis, roast and stats-report prompts forbid profanity and crude language; roast and recap also forbid quoting (tested).
7. **Review access (R-P4).** *Fallback built:* "Sample AI recap" row in Settings → AI features, shown only to Clerk ids in the server env **`REVIEW_USER_IDS`** (comma-separated; 404 for everyone else), opening a read-only recap of a made-up game (`services/legal/reviewSample.ts`, EN/ES, no AI call, no DB). **Full review connection: NOT built.** Reason: it would put an API key on our server for the first time (an Anthropic "App Review" workspace key used by a server proxy route, and a Deepgram key-minting route), needs two provider accounts only Gabo can create with spend limits, and changes the "we never hold a key" statement in the privacy policy and review notes for one reviewer. Not small, and not safe to build blind. APP_REVIEW_NOTES steps 3–4 and the App access text now describe the sample + demo video; the 2.1 "could not test" risk stays (noted there).
8. **Store answers (Apple 9+, Google E10+ / PEGI 7).** Nothing to build. Checked: no copy in the app states an age rating or adult content; the 16+ line is about who is at a recorded table; the prompts now forbid profanity.

Also: `scripts/legal-pages.mjs --published=YYYY-MM-DD` fills `{{PUBLISHED}}` (without it the token stays as a marked placeholder); pages regenerated. AI consent copy updated (tick-box wording, quotes only of approving account players, 72 h). The key screen intro no longer claims connecting = acceptance (the sheet does that).

**Only Gabo:** set `REVIEW_USER_IDS` on Vercel production to the review account's Clerk user id; pick the publishing date and run `node scripts/legal-pages.mjs --published=…`; record the demo video.

### Crash check: cloud builds (EAS, Free plan, channel `crashcheck`, not for stores)

- **iOS simulator build** (9e89157): FINISHED — https://expo.dev/accounts/sanctimortem/projects/mtg-commander-tracker/builds/c929abc0-0131-411e-bf85-b7d1e55aa158
- **Android APK** (9e89157): **ERRORED** — https://expo.dev/accounts/sanctimortem/projects/mtg-commander-tracker/builds/879c8c40-bcf6-476a-8d22-abbcb883c6da. `:app:lintVitalRelease` failed: `values-b+es/strings.xml` carried `NSMicrophoneUsageDescription` and `NSFaceIDUsageDescription` (ExtraTranslation), because `locales/native/es.json` was a flat file and Expo writes flat locale keys to **both** platforms. **The store AAB would have failed the same way** (release builds run lintVital). Fix 4dd292d (recorder branch): the keys sit under `"ios"`; prebuild now writes an empty Android `values-b+es` and the same iOS `es.lproj/InfoPlist.strings`. The branch `claude/native-1-1-0-push-mic-c44ae0` on its own still has the flat file.
- **Android APK rebuild** (5f586d8, with the fix): **FINISHED** — https://expo.dev/accounts/sanctimortem/projects/mtg-commander-tracker/builds/e4543f4f-4f03-4aaa-a97c-963cec73f46a. The iOS build was not redone: the fix changes no iOS output (prebuild compared) and the legal changes are JS only.
- No launch test ran: Maestro on EAS Workflows is not on the Free plan, and there is no local emulator image (downloading one needs Gabo's OK).

### Checks after merging the legal changes (integration 5f586d8)
- tsc: 23 errors (baseline). table-server tsc: clean.
- jest (`rules game table hooks i18n settings theme recording account legal`): 261 suites passed (1 skipped), 2,618 tests passed. Whole suite: the same 10 suites fail as at 2b99414 (the known DB-mocking suites, red since August), nothing new.
- rules smoke: ALL GOOD three runs in a row. push smoke: ALL GOOD. retention smoke: all passed.
- `expo export` iOS + Android: both bundles built.
- Migration waiting: **none** (Terms acceptance lives in Clerk public metadata).

## Recording consent, Gabo's flow (recorder branch, 2026-12-11)

Replaces items 1–2 of "Legal changes R2" above: there is no read-aloud notice and no "say yes out loud" step any more (R-C8 dropped). Copy is the exact EN/ES text of `docs/legal/APP_REVIEW_NOTES_1_1_0.md` §5 (final drafts copied again from the main checkout; pages regenerated).

- **Match setup:** a "Record for AI recap" On/Off row (`components/recording/RecordSetupToggle.tsx`), shown only when the recording gate is open (account match, AI features on, consent, both keys; R-O3), Off by default. Turning it on opens **"Record this match?"** (`components/recording/RecordConsent.tsx`): what is recorded, Deepgram and deletion from the phone, at most 10 days on our server, only approving account players quoted, **"Tell everyone at the table before you start."**, one unticked box "Everyone at the table knows this match is being recorded, agrees, and is 16 or older", **Start recording** disabled until ticked, Cancel, privacy link, suggested words small and optional. It stays On only after the tick.
- **Microphone:** the one-button pre-screen and the system prompt come right after Start recording in the popup, the first time only (R-C3). *Choice:* after the tick rather than before the popup, so nobody is asked for the microphone for a recording they then cancel.
- **Start:** the tick time goes from setup to the tracker (`recordConsentedAt`), which opens `app/match/[id]/record.tsx?consentedAt=…`: keys tested, recorder started with that consent time (the server's `consented_at`). If the tick is older than 8 minutes (the server accepts 10), the popup is shown again with "Please confirm again".
- **After the match began / hand-off / restart (R-C5):** the header **Record** button opens the same popup (requirements do not say setup only).
- **On screen (R-A8):** `components/recording/RecordingStartBanner.tsx` — large red notice for 5 seconds once per recording ("● This table is being recorded for an AI recap · Say stop to pause · mctracker-about-agency.vercel.app/privacy", link tappable, tap to close), then the existing small red "● Recording · tap to pause" pill until recording ends. Not shown again on Resume; the 10-minute Resume reminder is unchanged.
- Removed: the "tell your table" screen, its read-aloud quote and rules, the 5-second "Say yes out loud now" screen and their locale keys.
- Unchanged: transcript deleted when the review is done or at 10 days; quotes only of approving account players; deletion on request; AI consent screen; Terms sheets.
- Tests: `__tests__/unit/recording/` (popup box gating and mic pre-screen, consent freshness, banner once per recording for 5 s).
- Note for the next native build: `GOOGLE_SERVICES_JSON` now exists in EAS production, so a `crashcheck-android` or production build picks it up (the earlier crash-check APK was built without it).

### Checks after merging the consent flow (integration f0d8064)
- tsc: 23 errors (baseline). table-server tsc: clean.
- jest (`rules game table hooks i18n settings theme recording account legal`): 264 suites passed (1 skipped), 2,625 tests passed. Whole suite: the same 10 known DB-mocking suites fail as before, nothing new.
- rules smoke: ALL GOOD three runs in a row. push smoke: ALL GOOD. retention smoke: all passed.
- `expo export` iOS + Android: both bundles built. No new cloud build (no native change since e4543f4f).

## Store builds 1.1.0 (from integration 7a41fa5, local upload, 2026-12-11)

Gabo approved building for the stores ("just send it", no TestFlight round). Nothing submitted: `eas submit` and store uploads are the lead session's, with Gabo.

- **Env check:** `eas env:list --environment production` has `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`, `GOOGLE_SERVICES_JSON`. The app reads nothing else at build time (`APP_ENV` and the two public values are also in the profile; `EAS_PROJECT_ID` has a fallback). *Choice:* the `production` profile now says `"environment": "production"` explicitly (7a41fa5), so the Android build certainly gets `GOOGLE_SERVICES_JSON`.
- **iOS credentials:** EAS found the old App Store profile invalid (Push was enabled on the app ID) and regenerated it non-interactively with the stored App Store Connect API key: new profile **B96V3HNPDC**. No Apple login was needed.
- **iOS store build** (1.1.0, build 7, channel `production`, runtime 1.1.0): **FINISHED** — https://expo.dev/accounts/sanctimortem/projects/mtg-commander-tracker/builds/2b8c4a34-fa54-43e6-9a5f-fb852006830c — .ipa https://expo.dev/artifacts/eas/VeNLygjjRilfhEBTpQMqivs1II3maOGOLfBtyqZo8Fc.ipa
- **Android store build** (1.1.0, versionCode 5, AAB): **FINISHED** — https://expo.dev/accounts/sanctimortem/projects/mtg-commander-tracker/builds/4a18c74e-4fdb-4189-a09c-12190bc62892 — .aab https://expo.dev/artifacts/eas/f20_DFkpjmWHveU5KfiOkjGVKkAZrNPI-_6CpswvjcU.aab (the lint fix 4dd292d held).
- **Ad hoc iPhone build** (`adhoc-ios` profile: internal distribution, production API URL and Clerk key, channel `crashcheck`; profile 3B5G5CR89W lists Gabo's iPhone and iPad): **ERRORED** — https://expo.dev/accounts/sanctimortem/projects/mtg-commander-tracker/builds/6490889a-c4f0-4e91-8a98-043f04c8330a — "Provisioning profile '*[expo] com.aboutagency.mtgtracker AdHoc 1776020310277' doesn't include the Push Notifications capability / the aps-environment entitlement". The stored ad hoc profile is from before Push was enabled, and non-interactive builds do not regenerate it (EAS still reports it "active"). Not worked around. **To fix (interactive, once):** `eas credentials -p ios` → build profile `adhoc-ios` → Provisioning Profile → remove it from the project, then `eas build --profile adhoc-ios --platform ios`; EAS makes a new ad hoc profile with push for the registered devices using the stored API key.

### Server side: branch `server-1-1-0` (cut from `develop` 6d26188, tip 64fda2f, not pushed or merged)
Only the server: new and changed `app/api/**` routes and their services, `db/schema.ts` for migration 0020 (applied), the nightly purge cron, account-deletion changes, the review-sample allowlist, the Terms acceptance endpoint, `/terms` and `/privacy` published 2026-12-11. No version change, no native config, no screens. Details, the 1.0.2 response differences and the Vercel variables are in `docs/SERVER_1_1_0.md` on that branch. Checks there: tsc = `develop`'s 23; server tests 32 passed; whole suite = `develop`'s 10 known red suites; `expo export -p web` builds.
New Vercel variables: **`CRON_SECRET`** (daily transcript purge) and **`REVIEW_USER_IDS`** (the review account's Clerk id). `CLERK_SECRET_KEY` (Terms acceptance) is already set.

### Table server for 1.1.0
The worker deployed from `develop` 6d26188 is **enough to play**: it ignores the two new message types 1.1.0 phones send (`push`, `app`), so tables work, but with **no "your turn" pushes** and **no data retention** (ended tables keep their Durable Object storage; push tokens are never dropped). For push and G15/R-T1 retention, deploy the `table-server/` changes of **786c802** (push) and **e68b815** (retention; only its `table-server/` files, the rest of that commit is the app). Safe for 1.0.2 phones: they never send `push` or `app`; an ended or wiped table still answers with the same `{t:'ended'}` and close code 4410 they already handle; `/setup` refuses only an id that already ended (Vercel always makes a new one). No new secret (`EXPO_ACCESS_TOKEN` only if enhanced push security is turned on; leave `PUSH_OFF` unset). Smokes on integration: rules ALL GOOD ×3, push ALL GOOD, retention all passed.

## Phone test round (2026-12-12, lead session)

- First test on Gabo's iPhone (ad hoc build `37477cdd`, channel `crashcheck`): recording never started. Prod showed three `match_recordings` rows cancelled ~200 ms after creation, no segments. Cause: `setAudioModeAsync` with `allowsRecording` but without `playsInSilentMode` (iOS refuses it). Fixed in `1995fca`.
- OTA to `crashcheck` only, runtime 1.1.0 (cannot reach 1.0.2 phones or the `production` channel): update group `4fa58b57` (mic fix), then a second one with the commit that makes a failed start say where it stopped (`server` / `files` / `audio_mode` / `open`) plus the native error text, small, under the message on the record screen and in `console.warn`.
- Native calls re-read against `expo-audio` 55.0.18 (`ios/AudioModule.swift`, `AudioRecorder.swift`, `AudioUtils.swift`, Android `AudioModule.kt`, `AudioRecorder.kt`): constructor options, `prepareToRecordAsync()`, `record()`, `stop()`, `uri`, `getStatus().isRecording`, interruption (iOS pauses the recorder, our 2 s tick then closes the file and shows Paused), `UIBackgroundModes: audio` from the plugin, Android foreground service + notification permission. No second blocker found by reading; only the phone can confirm.
- The store builds (iOS build 7 `2b8c4a34`, Android versionCode 5 `4a18c74e`) predate both commits: rebuild before submitting.
- Probable review account: prod player "Tester", Clerk id `user_3CmUtVELf4JbNEoWHIQ5zhhxrdz` (confirm in Clerk before setting `REVIEW_USER_IDS`).

## Store submission round (2026-12-12, lead session)

- **Recording works on the phone** after the two `crashcheck` OTAs: prod has a recording in `draft` with 2 segments and 2 transcript rows. Gabo recorded three screen videos (kept outside the repo in `~/Desktop/AboutAgency/review-videos/`); joined there into one file, `MTG-Sliver-Tracker-1.1.0-review.mp4` (4 min 16 s, 139 MB): 0:00 Terms + AI consent, 0:51 full recording flow to the draft recap, 4:07 Settings > Data. No full API key on screen. Not shown: lock/unlock, hiding a line, the approve tap.
- **New store builds from `1791db9`** (these replace `2b8c4a34` / `4a18c74e`): iOS 1.1.0 build 7 `83d54e84-f1c4-497f-9d25-aab8c431c1f4` FINISHED; Android versionCode 5 `c10150e6-241f-4e43-bd8e-a838a6f781e2`.
- **iOS uploaded** with `eas submit` (submission `4bc7b412`; `eas.json` now carries `ascAppId`). In App Store Connect: version 1.1.0 created, build 7 attached, What's New and review notes saved (notes describe the one attached video), App Privacy published with Other User Content and Device ID added, age rating answers saved (9+).
- **Play Console:** Data safety updated (voice recordings, other user content, device IDs) and ready to send. Target audience already 18+. Content rating questionnaire not sent (needs the IARC terms tick, Gabo's). The microphone foreground-service declaration only appears once the new AAB is uploaded.
- **Not done, waiting on Gabo:** attach the video file in App Store Connect and press Add for Review; Vercel `CRON_SECRET` + `REVIEW_USER_IDS` (sign-in to Vercel and Clerk); a link for the video for Play's microphone declaration (unlisted YouTube needs his yes and sign-in); the IARC tick; Apple's EU trader-status answer.

## Submitted to Apple (2026-12-12, lead session)

- **Compact recording indicator** (`5251cbd`, "● REC 12:34", shrinks before the header buttons; iOS build number 8), OTA'd to `crashcheck` (group `a5c97763`), then both store builds rebuilt from it: iOS build 8 `7270e772`, Android versionCode 5 `66046409`. These replace `83d54e84` / `c10150e6` (cancelled).
- **iOS 1.1.0 (build 8) submitted to App Review** 2026-12-12, status "Waiting for Review". Manual release after approval. Review video attached as one file.
- **Review account:** the old one only existed in the old *development* Clerk app. A new `feedback@aboutagency.mx` user was created in production Clerk (`user_3NNYSv9CFZtZ7eYuOUolzzQM42B`); its password is in App Store Connect's sign-in information and Play's "Sign in details" (Gabo typed it). It has no pod or players yet.
- **Vercel production:** `CRON_SECRET` and `REVIEW_USER_IDS` set; deployed with the empty commit `3ee945e` on `develop` (the dashboard Redeploy button did not start a deploy from the Browser pane).
- **Play:** bundle `5 (1.1.0)` uploaded to the closed-testing draft with release notes. Still needed before it can be sent: the foreground-service (microphone) declaration's video link, the content rating questionnaire (IARC tick is Gabo's), then "Send for review" in Publishing overview. The only video is from an iPhone and does not show the Android notification; Google may ask for an Android one.
- New App Store Connect banners: China mainland security assessment and AI-content declaration, due 2027-01-31 for existing apps.

## Sent to Google (2026-12-12, lead session)

- **Android 1.1.0 (versionCode 5, EAS `66046409`) sent for review** on the closed-testing track "Alpha", together with the Data safety update. Publishing overview shows "Changes in review"; Play first runs its quick checks (up to 15 minutes), then sends them. Managed publishing is off, so it reaches the closed testers as soon as Google approves.
- **Microphone foreground-service declaration:** "Background audio input", video link https://youtu.be/8-dQ3l-7gE0 (unlisted, Gabo's channel; the joined review video, recorded on an iPhone, no Android notification shown). Google may ask for an Android recording.
- **Sign in details** on Play carry the new review account password (Gabo typed it).
- **Content rating:** NOT redone. A new questionnaire is started (email and "All Other App Types" filled); the IARC Terms of Use tick is Gabo's, then the answers in `docs/legal/STORE_PRIVACY_ANSWERS_1_1_0.md` §6a (expected E10+ / PEGI 7) and one more "send for review". The old rating stays in force meanwhile.
- **After approval (step 6, not done):** tag `runtime-1.0.2` on `develop`, merge `integration/1-1-0-preview` into `develop`, push, first 1.1.0 OTA on `production`. iOS is on manual release: press Release in App Store Connect once approved.
- **Open:** the review account has no pod or players; Apple's EU trader status is not declared; Play trader status is due Feb 2027.

**Content rating redone (2026-12-12, later):** new IARC questionnaire sent with the release (Play review restarted to include it; "Changes in review": release 5 (1.1.0), Content Rating, Data safety). Answers: fantasy violence against non-humans (fantastical, unrealistic reactions, rarely shown from a distance, no blood), scary elements (rare), users interact (reporting yes, invited friends only yes, no block, no chat moderation), everything else No. Result: ESRB Everyone (Mild Fantasy Violence), PEGI 7, USK 6+, IARC 7+, "Users Interact". This is lower than the E10+ the legal doc expected; the answers are what the app shows.

**Review account seeded (2026-12-12):** rows added straight to the production database for `feedback@aboutagency.mx` (`user_3NNYSv9CFZtZ7eYuOUolzzQM42B`): account player "App Review", guest player "Player 2", decks "Beorn Bears" (Beorn the Fierce) and "Sliver Swarm" (Sliver Overlord). No pod, no matches, Terms not pre-accepted (the reviewer sees that flow).

**Review account sign-in fixed (2026-12-12):** Clerk's Device Trust (Protect > Sign-in security, Active for the whole production instance) emailed a code on the review account's password sign-in from a new device; a reviewer cannot receive it. Fix, for that user only: Clerk > Users > App Review > Settings > "App review account" switched ON (password is its only sign-in method and Device Trust is skipped). Instance setting untouched; "Bypass Device Trust" left off. Keep this switch on for every future review. Proof sign-in on accounts.mtg.aboutagency.mx is Gabo's (password). Play: closed testing "Alpha" shows release 5 (1.1.0) Active, last published 2026-12-12, nothing left in review.

## Cut-over done (2026-12-12, lead session)

- **iOS 1.1.0 (build 8) released**: Apple approved it; Gabo pressed Release This Version; App Store Connect shows "Ready for Distribution". Countries, pricing and phased release untouched. Android 1.1.0 is on Play closed testing "Alpha" only.
- **Tag `runtime-1.0.2`** = `c39388b` (last develop commit with runtime 1.0.2), pushed.
- **Merge** of `integration/1-1-0-preview` into `develop`: `140d806`, pushed; Vercel deployment success. Conflicts: `app/labs.tsx`, `services/labs/aiKeys.ts` (kept the solo AI opponent and the 1.1.0 changes), `public/terms.html`, `public/privacy.html` (kept the published dates). Checks on the merged tree: tsc 17 errors, all in the baseline; jest rules, game, table, hooks, components, recording: 253 suites, 2,536 tests pass.
- **Table server** redeployed from the merged code: version `197c9969` (was `60e4fc82`).
- **First 1.1.0 OTA** on `production`: update group `fe9fbaa5-e2b4-4330-9dad-399b9da269a5`, runtime 1.1.0.
- **What 1.0.2 phones get from now on:** nothing new by default. `eas update` from `develop` now targets runtime 1.1.0 only. The last update 1.0.2 phones have is group `2c54aae3` (solo AI opponent, tree = `c39388b`). To send them a fix: check out tag `runtime-1.0.2` (or a branch from it) in a separate worktree, apply the fix there, and run `eas update --channel production` from that tree. Server changes on Vercel still reach both versions, so API changes must stay compatible with 1.0.2 until those phones have updated from the store.
- **Still open:** Android production release (closed-test requirement), Apple's China notices (due 2027-01-31), EU trader status not checked in the Business section.
