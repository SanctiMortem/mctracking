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
