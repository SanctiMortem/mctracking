# M2 — Privacy requirements for match recording and AI features (build 1.1.0)

> **Status:** draft, 2026-12-11, updated the same day with Gabo's decisions (§5) and a research pass that settled every open legal point (§7). **Not legal advice; not reviewed by a lawyer.** Limits of that research: `docs/legal/RECORDING_PRIVACY_ADDENDUM.md` → "What research can and cannot settle". Items marked 🔧 depend on how the recorder and transcript end up being built; re-check them when REC-004 / TRN-001 / TRN-002 are done. Items marked **[R2]** are product changes that came out of the research (§7.1).
> **Build plan:** 1.1.0 is not submitted until the recorder and transcript are built, so every store text describes the finished feature.
> **Scope:** "AI features" (moving from Labs to regular Settings in 1.1.0, off by default), the Claude and Deepgram key connections, "Record for AI recap", transcription, analysis, recap/review/roast, the AI stats report, and push notifications for "your turn".
> **Companion files:** [`docs/legal/PRIVACY_POLICY_1_1_0_DRAFT.md`](../../legal/PRIVACY_POLICY_1_1_0_DRAFT.md) (full replacement policy) · [`docs/legal/TERMS_DRAFT.md`](../../legal/TERMS_DRAFT.md) · [`docs/legal/RECORDING_PRIVACY_ADDENDUM.md`](../../legal/RECORDING_PRIVACY_ADDENDUM.md) (law research + section-by-section changes) · [`docs/legal/APP_REVIEW_NOTES_1_1_0.md`](../../legal/APP_REVIEW_NOTES_1_1_0.md) · [`docs/legal/STORE_PRIVACY_ANSWERS_1_1_0.md`](../../legal/STORE_PRIVACY_ANSWERS_1_1_0.md)
> **Sources** are listed at the end (§6), each with its URL and the date read. Every requirement names the source that drives it.

---

## 1. What the feature really does (design + code, 2026-12-11)

What exists today and what is planned are different. Both matter, because the promises have to be true on the day 1.1.0 ships.

### 1.1 Already in the code (develop, behind Labs)

| Piece | Where | What it does |
|---|---|---|
| API keys | `services/labs/aiKeys.ts`, `app/labs.tsx` | Claude and Deepgram keys saved with `expo-secure-store` under `labs_anthropic_api_key` / `labs_deepgram_api_key`. Default SecureStore options (no `keychainAccessible` set). Test calls: `GET api.anthropic.com/v1/models?limit=1` and `GET api.deepgram.com/v1/projects`. Keys are only read by `aiKeys.ts`, `roast.ts`, `statsReport.ts` and only sent to the provider they belong to. |
| Narration storage | `db/schema.ts` → `match_narrations`, `match_event_annotations`, `narration_flags`, `narration_approvals`, `match_roasts` | On **our server (Neon)**, kept indefinitely: headline, narrative, key moments, rules debates, `speakers` (label → player, confidence, **evidence line**), and per log event `evidence_quote` (**words said at the table**). |
| How narrations reach the server today | `scripts/spike-narration/` (5-save-to-app.ts) | Run on Gabo's Mac with his own keys and the **prod** `DATABASE_URL`. Not in the app. |
| Roast | `services/labs/roast.ts` | Phone → Claude with the user's key; input is the visible recap + causes, never the transcript; result stored in `match_roasts`. |
| AI stats report ("Analyze") | `services/labs/statsReport.ts`, `stats_reports` table | Phone sends the user's stats to Claude with their key; the result is stored on our server. This is also "sharing personal data with third-party AI" (Apple 5.1.2(i)) and needs the same disclosure. |
| Recording | — | **Does not exist yet.** No recorder, no transcript table, no Deepgram client in the app. |
| Native 1.1.0 config | branch `claude/native-1-1-0-push-mic-c44ae0` (uncommitted) | Adds `expo-audio` (background recording on, mic string EN/ES), `expo-file-system`, `expo-clipboard`, `expo-notifications`, `expo-device`; Android `RECORD_AUDIO`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, `POST_NOTIFICATIONS`. |
| Crash/analytics SDKs | `package.json` | None (no Sentry, Firebase Analytics, etc.). Only Vercel server logs. |

### 1.2 Planned (M2 brief + backlog)

1. **Off by default; per-match opt-in.** "Record for AI recap" toggle in account match setup only (never guest or casual), default off; needs both keys connected (REC-003, KEY-001, brief H5).
2. **Consent.** Full-screen consent on the tracker phone; recording starts only after "Everyone agrees"; `consented_at` stored (REC-003). No per-player consent on their own phones (REC-003 "out of scope").
3. **Who is recorded.** Everyone at the table: the tracker phone's microphone hears all players, including players without an account ("guests" in a pod match) and anyone else in the room.
4. **Recording.** AAC mono 24–32 kbps, a new file every 5 minutes, in the app's private documents folder, excluded from device backups; continues with the screen locked (iOS background audio, Android microphone foreground service). Segment start/end times (no audio) go to our server (REC-004).
5. **Pause.** "Off the record" closes the current file; nothing is captured until resume (REC-005).
6. **Hand-off.** If another phone takes over the match, it asks for consent again and records with **its own** keys (REC-006).
7. **Upload.** At match end each recording phone sends its files to Deepgram (Nova-3 multilingual, diarization, keyterms = card/player/commander names) with **that phone's** Deepgram key; each file is deleted from disk when its transcript is "safely stored"; failed files are kept and retried (TRN-001).
8. **Transcript.** Stored **on our server** (Neon, through our Vercel API) in `match_transcripts.deepgram_json` (full words, timestamps, speaker labels) with `delete_after` = match end + 10 days, readable by every player of the match (TRN-002, REC-002). **Decided (D1):** it stays there until the review is finished — the players have reviewed the recap and decided what to keep — and is then deleted; 10 days after the match is the hard cap if nobody finishes. 🔧
9. **Analysis.** The phone with the Claude key sends transcript + match log + player names + decklists to Claude; results (speaker map, annotations with evidence quotes, recap) are stored on our server (ANL-001..004).
10. **Review and publish.** Draft visible to the match's players; flags hide parts at once; publish when all account players approve or at day 10; then the transcript rows are deleted; the recap, annotations, speaker map evidence and roast **stay** (RCP-003/004, brief F20, H2).
11. **Leftover audio.** After a crash, the app offers "transcribe now or delete"; files of abandoned matches are deleted automatically; Settings shows audio stored with "Delete all" (REC-007). **Decided (D3):** leftover files are deleted automatically after **72 hours** (REC-007 says 10 days today → change).
12. **No voice profiles** (brief F17): speaker mapping uses what was said, not voice templates.

### 1.3 What leaves the phone, to whom, with whose key

| Data | Goes to | Key / account | Kept there |
|---|---|---|---|
| Audio files (all voices at the table) | Deepgram | Recording player's Deepgram account | Default: kept and used to improve Deepgram's models. With `mip_opt_out=true`: only for the time needed to process (S-DG1). |
| Transcript, match log, player names, decklists | Anthropic (Claude API) | Recording player's (or reviewer's) Anthropic account | Deleted within 30 days; flagged content up to 2 years; never used for training under Commercial Terms (S-AN1, S-AN2). |
| Segment times, `consented_at`, device id | Our server (Neon) | — | Per design, indefinitely. |
| Full transcript (planned) | Our server (Neon, via our API) | — | Until the review is finished, then deleted; at most 10 days after the match (D1). 🔧 |
| Recap, annotations with evidence quotes, speaker evidence, roast, stats report | Our server | — | Kept with the match (D2: quotes are kept and disclosed). |
| API keys | Nowhere except the provider they belong to | — | Phone only. |
| Push token (Expo push token) | Our Cloudflare table worker; Expo push service; Apple APNs / Google FCM | — | Per table on the worker (retention to define, see R-PUSH). |

---

## 2. Gaps between the promises and the design

Gabo wants to promise: (A) recording is 100% optional and off by default; (B) nothing is kept once processing finishes; (C) each player uses their own keys, audio goes straight from the phone to the player's own provider account; (D) the app's maker never hears, receives or stores audio.

**After Gabo's decisions (2026-12-11), promise B reads:** "The audio is deleted from your phone as soon as it is turned into text (at most 72 hours). The text of the recording is kept on our server only until your table has reviewed the recap and decided what to keep, at most 10 days, then deleted. We keep the approved recap, which includes short quotes of what was said." Promises A, C (as reworded in G4) and D stay as they are.

| # | Promise | Gap (what is true today or in the design) | Change that makes the promise true | Status |
|---|---|---|---|---|
| G1 | B | **Full transcript on our server** (TRN-002, REC-002 `match_transcripts`). That is the content of the audio, held by us. | **Decided (D1): keep it on the server, but only until the review is finished.** Promise B is reworded to: "we never receive the audio; we keep the text of the recording only until your table has reviewed the recap, at most 10 days, then delete it." Requirements R-D5, R-D5b. 🔧 | Closed by decision; build R-D5 |
| G2 | B | **Words said at the table stay on our server with the recap**: `match_event_annotations.evidence_quote`, `match_narrations.speakers[].evidence`, rules debates, narrative. | **Decided (D2): keep them and disclose it** in the policy, the AI features consent screen and both store forms. Promise B is reworded so it covers only the audio and the full transcript, not the approved recap and its short quotes. Players can still hide any quote during review (flags). | Closed by decision; copy done |
| G3 | B | **Audio can sit on the phone up to 10 days** (failed upload retry; crash recovery waits for the user; auto-delete only after 10 days). | Delete each file the moment Deepgram returns a transcript; delete all files of a match on cancel/abandon at once; on app start, offer transcribe/delete; **delete automatically after 72 hours (D3)**; delete all audio on sign-out and on account deletion. Promise text: "deleted as soon as it is turned into text, and never kept more than 72 hours". 🔧 | Closed by decision; build R-D1..D4 |
| G4 | C | **Only the recording phone's keys are used.** Other players' voices go to the host's Deepgram and Anthropic accounts, not their own. "Each player connects their own keys" is true only in the sense that no key is ever shared or provided by us. | Change the wording: "The player who records uses their own Deepgram and Claude accounts. Everyone at the table is heard and sent to that player's accounts." Put it in the consent screen. | Wording (done in the drafts) |
| G5 | B, D | **Deepgram keeps audio and may train on it by default.** The spike script `scripts/spike-narration/2-transcribe.ts` does not send `mip_opt_out`, so the two recorded game nights on 2026-11-26 were sent with Deepgram's default (retained for model improvement). | Send `mip_opt_out=true` on **every** Deepgram request (no extra cost on Pay-as-you-go/Growth since 2026-03-05, S-DG3). Add a test. Tell the people recorded on 2026-11-26 if Gabo wants to be thorough; Deepgram offers no self-service deletion that I found. | Must fix (R-K6) |
| G6 | B | **Anthropic keeps API inputs/outputs up to 30 days** (2 years if flagged). "Nothing is kept" cannot cover the providers. | Promise only what we control; name the providers' retention in the policy and the consent screen. | Wording (done) |
| G7 | A, consent | Consent for the table is the recording user's confirmation; people who sit down mid-game are not asked by the App. | **Decided (Gabo, 2026-12-11): ask, don't force.** Per match: turn on *Record for AI recap* in setup → "Record this match?" popup with a box "Everyone at the table knows… agrees… 16 or older" → *Start recording*. A recording notice is visible on the shared tracker screen the whole time (large for the first 5 s, with the policy link). No read-aloud, no recorded yes; the proof is the user's confirmation. Re-ask on hand-off and after a restart; reminder on Resume after a long pause. | Closed |
| G8 | keys | **Keys survive sign-out and account deletion**: `handleSignOut` and the delete-account flow in `app/settings.tsx` do not call `removeAiKey`. On iOS, keychain items can also survive an uninstall. Default `keychainAccessible` lets the item move to a new phone through an encrypted backup. | Delete both keys on sign-out and account deletion; set `keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY`; on first launch after install, clear leftover keys (flag in AsyncStorage). | Must fix (R-K3..K5) |
| G9 | deletion | **Account deletion ignores the AI tables.** `services/account.ts` deletes personal matches and their events but not `match_narrations`, `match_event_annotations`, `narration_flags`, `narration_approvals`, `match_roasts`, `stats_reports`. Those reference `matches` / `match_events` without cascade, so deleting a personal match that has a narration probably **fails** with a foreign-key error (not verified against the DB). | Delete those rows first (sequential, no transactions); delete the user's `stats_reports`; decide what happens to pod-match recaps that quote the deleted user (anonymise their name, remove quotes they said). | Must fix (R-D6) |
| G10 | D | **Real audio and transcripts of friends are on Gabo's Mac** (`scripts/spike-narration/audio/*.m4a`, `out/`), and spike narrations were written to the prod DB by script. | **Decided (D5): keep for now.** Open item, not a requirement before submission. When they are deleted, delete the Mac files and the prod rows together. | Open item (not blocking) |
| G11 | all | **The live privacy policy (2026-04-22) says** "We do not access your … microphone" and "We do not send you … push notifications", and lists no AI providers. | Publish the full replacement `docs/legal/PRIVACY_POLICY_1_1_0_DRAFT.md` (after a lawyer review) and `TERMS_DRAFT.md` before 1.1.0 is submitted. | Must fix (drafts written) |
| G12 | push | `expo-notifications` plugin is set to `"mode": "development"` in the 1.1.0 config. For App Store builds the APNs entitlement must be production. Not a privacy item; flagged because it would make push silently fail. | Set `"mode": "production"` for store builds. | Hand to build-110 session |
| G13 | key screen | The Labs text "Keys are stored only in this phone's keychain" is accurate on iOS. On Android, `expo-secure-store` uses Keystore-encrypted storage, not a "keychain". "Sent only to the service they belong to" is true in the code. | New wording: "Your keys are stored only on this phone, in its secure storage (Keychain on iPhone, Keystore on Android), and are sent only to Anthropic or Deepgram." | Wording (done) |
| G14 | 5.1.2(i) | The **AI stats report** and **roast** already send personal data (names, stats, recap) to Claude, and 1.1.0 makes them visible to everyone. They need the same AI-sharing disclosure and permission, even without recording. | The "AI features" consent screen covers all AI features, not only recording. | In the drafts |
| G15 | retention | **The live-table worker never deletes its own storage.** `table-server/src/table.ts` copies table events to Neon and, after 14 days idle (`IDLE_MS`), marks the table abandoned and closes sockets, but no code calls `storage.deleteAll()`. Player names, decks and game actions stay in Cloudflare Durable Object storage indefinitely. Push tokens will live there too. | Once the table has ended (or gone idle) and its events are copied to Neon, delete the Durable Object storage (alarm → `deleteAll`). The policy promises "within 14 days" (my choice, matches `IDLE_MS`). | Must fix (R-T1) |

---

## 3. Requirements checklist (testable)

Legend: **Src** = source id from §6. **[R2]** = product change from the research pass (§7.1).

### 3.1 Off by default and deliberate

- [ ] **R-O1** "AI features" in Settings is **off** on install, on upgrade from 1.0.2, and after sign-out. *Test:* fresh install and upgrade both show it off. **Src:** S-AP1 5.1.1(ii), S-GP3 (consent before collection).
- [ ] **R-O2** "Record for AI recap" is **off by default in every match setup**; it is never remembered as a default from the last match. *Test:* turn it on in match 1, start match 2: it is off. **Src:** S-AP1 2.5.14 "explicit user consent", S-GP3.
- [ ] **R-O3** The toggle only appears in account matches (not guest, not casual), and only when AI features are on and both keys test as Connected. **Src:** S-AP1 5.1.1(iii) data minimisation.
- [ ] **R-O4** The app works fully with AI features off and with microphone permission denied; denying the mic only hides recording. **Src:** S-AP1 5.1.1(iv) "provide alternative solutions"; 5.1.2(i) no forcing system functionality.
- [ ] **R-O5** Push notifications are optional: the app works with them denied; the permission is asked only when the user turns on "your turn" alerts, not at launch. **Src:** S-AP1 4.5.4 "must not be required for the app to function"; S-AP4 (ask when the feature is used).

### 3.2 Consent screens

- [ ] **R-C1** The first time AI features are switched on, a full-screen **AI features consent** shows (copy in `APP_REVIEW_NOTES_1_1_0.md` §3): names Anthropic (Claude) and Deepgram, says what each receives, that it goes with the user's own accounts, what our server keeps (recap **with short quotes**, and the transcript until review ends, at most 10 days), and how to switch off. Two buttons: "Turn on AI features" / "Not now". Back/close = not now. No timer. *Test:* back gesture leaves it off. **Src:** S-AP1 5.1.2(i) "clearly disclose … third-party AI … obtain explicit permission"; S-GP3 prominent disclosure (in-app, normal flow, describes data and use, affirmative action, navigation away ≠ consent, no auto-dismiss).
- [ ] **R-C2** The disclosure is its own screen: it is not mixed with unrelated text and not only in the privacy policy. **Src:** S-GP3.
- [ ] **R-C3** The **microphone permission** is requested only when the user first turns on "Record for AI recap", right after a one-button pre-screen ("Continue") that explains why; never at launch. **Src:** S-AP4 HIG ("wait to request permission until people actually use an app feature"; pre-alert "only one button"); S-GP3 ("runtime permission requests must be immediately preceded by an in-app disclosure").
- [ ] **R-C4** **Per match:** turning on *Record for AI recap* in match setup opens the **"Record this match?" popup** (copy in `APP_REVIEW_NOTES_1_1_0.md` §5): what is recorded, where it goes, transcript kept at most 10 days, who can be quoted, "tell everyone at the table", and an unticked box "Everyone at the table knows this match is being recorded, agrees, and is 16 or older". *Start recording* is disabled until ticked; Cancel = no recording. `consented_at` is stored. Nobody is required to read anything aloud. **Src:** S-AP1 2.5.14 ("explicit user consent").
- [ ] **R-C5** The table consent screen is shown **every match**, and again on hand-off (REC-006), and on Resume after the app was killed. **Src:** S-AP1 2.5.14; §4.
- [ ] **R-C6** Consent screens exist in EN and ES and follow the device language. **Src:** S-GP3 ("clearly and unambiguously"); bilingual user base.
- [ ] **R-C7** No age check for account holders (D6). **[R2]** The "Record this match?" box includes "**is 16 or older**"; there is no parental-agreement route. *Why:* strictest EU digital-consent age; a child's interests override legitimate interests (GDPR Art. 6(1)(f)); COPPA counts a child's voice audio as personal information and the audio exception does not fit this design (16 CFR 312.2, 312.5(c)(9); FTC FAQ H.6).

### 3.3 While recording

- [ ] **R-I1** A **persistent, large recording indicator** (red dot + "Recording" / grey "Paused") is visible on the tracker in every seat rotation for as long as the microphone is open. *Test:* screenshot every layout. **Src:** S-AP1 2.5.14 "clear visual and/or audible indication".
- [ ] **R-I2** The indicator is also the **Pause** button: one tap closes the current file and stops capture; nothing from the paused stretch is recorded. *Test:* pause 60 s, check no file covers it. **Src:** S-AP1 5.1.1(ii) withdraw consent; REC-005.
- [ ] **R-I3** "Stop recording for this match" is reachable in one tap from the indicator; it deletes nothing already recorded unless the user chooses "Stop and delete". **Src:** 5.1.1(ii).
- [ ] **R-I4** Android: the microphone foreground service shows its ongoing notification ("Recording the table for the AI recap · Tap to pause") the whole time; it is started only from the visible tracker screen. **Src:** S-GP2 (FGS microphone, while-in-use restriction), S-GP3.
- [ ] **R-I5** iOS: background recording uses the `audio` background mode only while a recording is running; the review notes explain why. **Src:** S-AP1 2.5.4; S-AP5.
- [ ] **R-I6** Recording stops automatically when the match ends, is abandoned, or the tracker role passes to another phone. **Src:** 5.1.1(iii).

### 3.4 Deletion points (audio and transcript)

- [ ] **R-D1** Each audio file is deleted from disk **as soon as Deepgram returns its transcript** (HTTP 200 + parsed body). *Test:* file count drops after each upload. **Src:** promise B; S-AP1 5.1.1(i) retention must be explained.
- [ ] **R-D2** **Cancel / abandon / "Stop and delete"**: all audio files of that match are deleted at once, without upload.
- [ ] **R-D3** **Crash / dead battery:** on next launch, leftover files are listed with "Transcribe now" / "Delete"; anything older than **72 hours (D3)** is deleted without asking, including on a launch that happens later than that. (REC-007 currently says 10 days → change.) 🔧
- [ ] **R-D4** **Sign-out and account deletion** delete all local audio files, local transcripts, and both API keys.
- [ ] **R-D5** **Transcript (D1):** stored on our server (Neon, `match_transcripts`) only while the review is open, readable only by that match's players. It is deleted **as soon as the review is finished** — every account player has approved or the host published, after hidden parts are removed (RCP-004) — or **10 days after the match**, whichever comes first. The 10-day cap is enforced by a scheduled job, not only on read. The phone deletes its local copy once the server has it. *Test:* finish a review → row gone; leave one open → row gone at day 10. 🔧 **Src:** 5.1.1(i), S-GP3.
- [ ] **R-D5b** The transcript never appears in API responses to anyone who is not a player of that match, never in pod views, and never in logs. 🔧
- [ ] **R-D6** **Account deletion** removes quotes attributed to the user from pod recaps (🟨 my choice) and removes the user's AI rows: narrations/annotations/flags/approvals/roasts of matches being deleted, the user's `stats_reports`, and their approvals/flags elsewhere; it must not fail on foreign keys. *Test:* delete an account that has a personal match with a narration. **Src:** S-AP1 5.1.1(v); S-GP3 ("delete the user data associated with that app account").
- [ ] **R-D9 [R2] Delete one person's lines on request.** Support can delete everything attributed to one speaker in a match (transcript and recap) for anyone who asks, with or without an account; account players can do it themselves by hiding. 🔧
- [ ] **R-D10 [R2] Child found:** if anyone reports that a child under 16 was recorded, delete that match's whole transcript and recap. 🔧
- [ ] **R-D7** Settings shows "Recorded audio on this phone: X MB" with "Delete all". **Src:** REC-007; 5.1.1(i).
- [ ] **R-D8** Files are in the app-private documents folder with backup excluded (iOS `isExcludedFromBackup`, Android not in auto-backup rules). *Test:* check attribute / `backup_rules.xml`.

### 3.5 Never on our servers or in logs

- [ ] **R-S1** No API route accepts audio. *Test:* grep routes for multipart/audio; reject `Content-Type: audio/*` and bodies over a small size on AI routes. **Src:** promise D.
- [ ] **R-S2** No API key ever reaches our backend: keys are not in request bodies, headers to our domain, URLs, or error messages. *Test:* proxy a full session and grep for `sk-ant-` and the Deepgram key. **Src:** KEY-001; promise C.
- [ ] **R-S3** No transcript, quote or key text in `console.*` logs (phone or server), EAS Update error reports, or Vercel logs. Server routes for recaps log ids and status codes only. **Src:** promise B, D.
- [ ] **R-S4** No third-party analytics or crash SDK is added in 1.1.0 (the privacy policy says none). If one is ever added, it must not capture audio, transcripts, recap text or keys. **Src:** current policy §1.4.
- [ ] **R-S5** Deepgram and Claude are called by plain HTTPS from the phone (no provider SDK bundled), so they are not "third-party partners whose code you've added" on the App Store label. **Src:** S-AP2 definition of third-party partners.

### 3.6 Keys

- [ ] **R-K1** Keys are stored only with `expo-secure-store`, never in AsyncStorage, files, our DB, or clipboard history beyond the user's own paste. **Src:** KEY-001.
- [ ] **R-K2** Key screen copy matches the code (G13 wording).
- [ ] **R-K3** `keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY` for both keys (not migrated to a new phone by backup). ⚙️ verify the option name in the SDK 55 docs.
- [ ] **R-K4** **Disconnect** (Remove) deletes the key from secure storage, turns off "Record for AI recap" for future matches, and stops any upload/analysis waiting on that key. It does not delete recaps already published (say so on the button sheet).
- [ ] **R-K5** Sign-out, account deletion, and first launch after a reinstall clear both keys.
- [ ] **R-K6** Every Deepgram request sends `mip_opt_out=true`. *Test:* unit test on the URL builder. **Src:** S-DG1, S-DG3.
- [ ] **R-K7** We never ship, share, or proxy a key of our own for users, and **never give a key to store reviewers** (Deepgram Terms §1.3, §2.4; Anthropic key guidance). **[R2]** Review access is a developer-run **review connection** for the review account only (R-P4).
- [ ] **R-K9** **[R2] Clickwrap acceptance.** (1) Sign-up: "By tapping **Create account**, you agree to our Terms of Use and Privacy Policy" directly above the button, body-size text, blue underlined links. (2) Existing users, first launch of 1.1.0: one-time sheet, **Agree and continue**. (3) Key connect: separate sheet, unticked box naming and linking the provider's terms and ours, **Agree and connect** disabled until ticked. (4) Store acceptance date + Terms version on the server per account. (5) Material changes to the Terms: same sheet again (no "continued use means acceptance"). The AI features consent screen (R-C1) stays separate. **Src:** Berman v. Freedom Financial (9th Cir. 2022); Keebaugh v. Warner Bros. (9th Cir. 2024); LFPC art. 90 fr. I.
- [ ] **R-K8** Connecting keys is not a purchase: no in-app price, no unlock sold by us; the app just links to the providers' consoles. Settled: Guideline 3.1.1 is about unlocking features with licence keys sold outside IAP; the user's own provider key is not that. **Src:** S-AP1 3.1.1.

### 3.7 What reaches the AI and what comes back

- [ ] **R-A1** Claude prompts must not ask for emotions, mood, or identity from voice; only game facts. **Src:** S-AN5 AUP (emotion recognition, biometric categorisation prohibited).
- [ ] **R-A2** No voice profiles, embeddings or templates are created or stored by us; speaker mapping uses what was said only (brief F17). The texts must **not** claim Deepgram creates none (Deepgram publishes nothing either way, S-DG1). BIPA (§4).
- [ ] **R-A6 [R2] Quotes at publish.** When a recap is published, keep `evidence_quote` and speaker evidence only for speakers mapped to **account players who approved**; remove or reword (no quotation) everything else — guests, unmapped speakers, players who did not approve. *Why:* guests cannot review, object later or withdraw, and quotes outlive the 10-day window (GDPR Art. 6(1)(f) balancing; EDPB 02/2021 on non-registered users). 🔧
- [ ] **R-A7 [R2] No profanity in AI output.** Roast and recap prompts forbid profanity and slurs, so the "Profanity or crude humour: None" age-rating answer stays true. Report stays available on every AI output (R-A4).
- [ ] **R-A8 [R2] On-screen notice to the table.** When recording starts, the tracker screen shows for 5 seconds, large: "● This table is being recorded for an AI recap · Say stop to pause · <privacy URL>"; then the small red indicator (R-I1) stays until recording ends. This is how people without an account are informed before their words reach our server (GDPR Art. 14; EDPB 02/2021 on non-registered users; LFPDPPP art. 16 fr. II).
- [ ] **R-A9 [R2] No secondary use.** Transcripts, recaps and quotes on our server serve only the match's players and pod: never used to train or tune models, for analytics, or for product research. *Why:* in In re Otter.AI (N.D. Cal., order of 2026-08-13) the wiretap claims survived because the provider allegedly kept and used recordings "for its own commercial purposes"; a tool that is only "an extension" of its user is not a third-party eavesdropper.
- [ ] **R-C8** ~~Prior and recorded yes~~ **Dropped (Gabo, 2026-12-11):** the App asks the user to tell the table but does not force a spoken or recorded yes. Getting prior agreement (Maryland §10-402(c)(3)) is the user's duty under the Terms.
- [ ] **R-C9 [R2] Stop and delete.** One tap from the indicator: stop recording and delete everything of that match (files on the phone, nothing sent). Labelled for the case "someone under 16 joined" or anyone withdraws. 🔧
- [ ] **R-A3** Off-topic talk stays out of the recap (prompt rule + review flags). Players can flag any part; flagged parts disappear for everyone at once (already in `services/narration.ts`). **Src:** S-GP4 (AI-generated content: in-app reporting/flagging).
- [ ] **R-A4** Add **"Report this recap"** (sends match id + part id to us, no text) next to Flag, so an offensive AI output can be reported to the developer in-app. **Src:** S-GP4 ("must contain in-app user reporting or flagging features").
- [ ] **R-A5** Recaps and roasts are labelled as AI-written. **Src:** S-AN5 (disclose AI); good practice.

### 3.8 Push notifications

- [ ] **R-PUSH1** Push permission asked only when the user turns on "your turn" alerts. Off works. **Src:** S-AP1 4.5.4, 5.1.2(i).
- [ ] **R-PUSH2** Push content holds no sensitive data: "Your turn at <table name>" only; never recap text or quotes. **Src:** S-AP1 4.5.4 ("should not be used to send sensitive personal or confidential information").
- [ ] **R-PUSH3** Tokens on the Cloudflare worker are deleted when the table ends, when the player leaves, and at most **30 days** after last use; sign-out unregisters the token. 🟨 *My choice (Gabo away): 30 days — a token is useless after the table; 30 days covers long tables.*
- [ ] **R-T1** The live-table worker deletes its Durable Object storage within 14 days after a table ends or goes idle, after the events are safely copied to Neon (G15). *Test:* end a table, advance the alarm, storage is empty. 🟨 *My choice: 14 days, matching `IDLE_MS`.*
- [ ] **R-PUSH4** No marketing pushes (the policy says none; if ever added they need separate opt-in, S-AP1 4.5.4).

### 3.9 Store paperwork

- [ ] **R-P1** Replacement privacy policy (`PRIVACY_POLICY_1_1_0_DRAFT.md` → `public/privacy.html`, served at `/privacy`) and Terms (`TERMS_DRAFT.md` → new `public/terms.html`, served at `/terms` by `cleanUrls`; 404 today) live **before** submission; in-app links in Settings and on the consent screens. **Src:** S-AP1 5.1.1(i); S-GP3.
- [ ] **R-P2** App Store App Privacy and Play Data safety updated (answers file). **Src:** S-AP2, S-GP1.
- [ ] **R-P3** Play Console foreground-service declaration for `microphone` with a video (opt-in → permission → record → lock screen → notification). **Src:** S-GP2.
- [ ] **R-P4** **[R2]** Review access: the existing review account gets a **review connection** — flagged by Clerk user id (server env), Claude calls go through our API with a key from a dedicated Anthropic "App Review" workspace (low monthly spend limit, 30-day key expiry); Deepgram uses a short-lived key minted by our API in a dedicated "App Review" project, so audio still goes phone → Deepgram. Routes refuse every other account. Archive / delete the review keys after approval. Fallback if not built: sample recap on a "Review sample" match + demo video, no keys. **Src:** S-AP1 2.1; S-GP5; Deepgram Terms §1.3, §2.4, §2.6; Anthropic Commercial Terms A.1.
- [ ] **R-P5** Re-answer Play's content rating questionnaire for the update; keep target audience 13+ or older (not children). **Src:** S-GP6.

---

## 4. Recording other people — practical rules

See the law summary in [`RECORDING_PRIVACY_ADDENDUM.md` §0](../../legal/RECORDING_PRIVACY_ADDENDUM.md#0-recording-other-people--what-the-law-research-found) (with sources). The app's job, whatever the jurisdiction:

1. Make **all-party consent** the rule, because several US states and many countries require it and the app cannot know where the table is. The user gets everyone's agreement and confirms it in the popup; none of the state laws read prescribes how (Washington's recorded announcement is one way, not the only one).
2. Make the recording player **confirm** in the "Record this match?" popup that everyone knows, agrees and is 16+; suggest words, don't force them.
3. Keep a **visible indicator** and an **easy pause** any player can use.
4. Put the responsibility in the **terms**: the recording player reads the notice, confirms everyone agreed and is 16 or older, will pause or stop if anyone objects, and is responsible for what they send with their own provider accounts.

---

## 5. Decisions — closed 2026-12-11

Gabo answered all seven on 2026-12-11 (relayed by the parent session). D5 stays open as housekeeping, not as a submission blocker.

| # | Decision | What Gabo decided | Where it lands |
|---|---|---|---|
| D1 | Where the transcript lives | **On our server** (Neon, `match_transcripts`, current design), only until the whole process is done — the players have reviewed the recap and decided what to keep — then deleted. **10 days after the match is the hard cap** if nobody finishes the review. | G1, R-D5, R-D5b; policy §8.5; consent screen; both store forms |
| D2 | Evidence quotes and speaker evidence | **Keep them** and disclose it clearly. **Narrowed by research:** at publish, quotes stay only for account players who approved the recap (R-A6). | G2, R-A6; policy §8.5; consent screen; both store forms |
| D3 | Leftover audio on the phone | **72 hours**, then deleted automatically. | G3, R-D3; policy §8.3 |
| D4 | Review access | Gabo chose review-only keys from his own accounts. **Changed by research:** Deepgram's Terms forbid sharing credentials (§1.3, §2.4) and Anthropic advises never sharing a key, so reviewers get a developer-run **review connection** on the existing review account instead (R-P4); keys never leave our server or get pasted by reviewers. | R-P4, R-K7; `APP_REVIEW_NOTES_1_1_0.md` §1 |
| D5 | Spike recordings and spike narrations | **Keep for now.** Open item, not a requirement before submission. | G10 |
| D6 | Minimum age | **No age check for account holders.** The user brings their own key, so the provider already accepted them; the app never supplies a key. **Added by research:** nobody under 16 at a recorded table (R-C7). | R-C7; Terms §5.5; `TERMS_DRAFT.md` internal section |
| D7 | Terms of Use | **Yes**, a short Terms page in EN and ES. Connecting your own key counts as accepting your provider's terms and ours; the explicit AI features consent screen stays because Apple 5.1.2(i) requires explicit permission. | `TERMS_DRAFT.md` → `public/terms.html` (`/terms`); R-K9 |

**Build choices that were open — my choices** 🟨 (Gabo was away; written as I recommend, change if you disagree):
- **When the recorder starts:** on *Start recording* in the "Record this match?" popup, with the 5-second on-screen notice (R-A8). (Earlier choice of a spoken "say yes now" prompt dropped by Gabo.)
- **What "review finished" means:** every account player of the match has approved, **or** the player who recorded taps *Publish* after the draft has been visible to everyone for at least 24 hours; the 10-day cap applies otherwise. Hidden parts are removed before the transcript is deleted. *Why:* one absent player can't hold the transcript for 10 days, but nobody can publish before the others had a chance to look.
- **Copy of the transcript on the phone:** deleted as soon as our server confirms it stored the transcript. *Why:* one copy, one deletion rule.
- **Push token retention:** 30 days max (R-PUSH3). **Live-table storage:** 14 days max (R-T1).
- **Quotes of a deleted user in pod recaps:** removed, with the name replaced by "Former player" (add to R-D6). *Why:* keeps the D2 disclosure honest for people who leave.

---

## 7. Research pass on the open legal points (2026-12-11)

Every former lawyer flag was researched and written into the texts as a decision following the strictest rule found. Not reviewed by a lawyer. Sources are cited in `PRIVACY_POLICY_1_1_0_DRAFT.md` and `TERMS_DRAFT.md` (internal sections) and in `APP_REVIEW_NOTES_1_1_0.md` §1.

### 7.1 Product changes that came out of it [R2]

1. **Review connection** instead of keys for reviewers (R-P4, R-K7).
2. **Quotes at publish only of account players who approved** (R-A6).
3. **Nobody under 16 at a recorded table** — consent button text (R-C7).
4. **"Record this match?" popup** with the tick-box confirmation, and a **5-second on-screen notice** with the policy link, then the persistent indicator (R-C4, R-A8).
5. **Delete one person's lines on request; delete a whole match recap if a child was recorded** (R-D9, R-D10).
6. **Clickwrap acceptance** at sign-up, one-time sheet for existing users, tick-box + "Agree and connect" for keys, acceptance records, re-acceptance for material changes (R-K9).
7. **No profanity** in roast/recap prompts (R-A7).
10. **No secondary use** of transcripts and recaps (R-A9); **Stop and delete** one tap away (R-C9).
8. **Store answers:** Apple age rating 9+, Google E10+/PEGI 7 with Users Interact, target audience 16–17 and 18+ (`STORE_PRIVACY_ANSWERS_1_1_0.md` §5a, §6a).
9. Already listed before and still needed: live-table storage deletion (R-T1), account deletion of AI rows and of a deleted user's quotes (R-D6), `mip_opt_out=true` (R-K6), keys cleared on sign-out (R-K5).

### 7.2 Short impact assessment (DPIA) and legitimate-interest test

WP248 says two criteria usually require a DPIA; this processing meets at least two (highly personal data — private conversation at home; innovative technology — AI transcription and recap; possibly vulnerable people), so this section is the DPIA record. https://ec.europa.eu/newsroom/just/document.cfm?doc_id=47711

| Step | Answer |
|---|---|
| What | Text of what people said at a game table (transcript, speaker labels per recording) and short quotes in an approved recap. No audio at About Agency. |
| Whose | The account holder who records; other account players; guests without an account. Nobody under 16 (R-C7). |
| Purpose | A recap and log explanations of a game the people at the table chose to play while recorded. |
| Necessity | Transcript needed only during review: deleted when review finishes, max 10 days. Quotes kept only of account players who approved. Audio never leaves the user's phone except to the user's own Deepgram account, deleted on the phone once transcribed (max 72 h). |
| Legal basis | Account holder: contract + explicit consent screen. Others (EU/UK): legitimate interests; Mexico: informed notice and right to object (LFPDPPP arts. 7, 17). Never for a child. |
| Balancing (Art. 6(1)(f)) | Expectation: the recording user tells the table, a recording notice is on the shared screen the whole time, and anyone can stop it. Impact: limited to game talk, short retention, quotes of non-consenting people removed. Safeguards: indicator, pause, objection, deletion on request, no voice profiles. Result: interests of guests do not override, given these safeguards. |
| Risks and measures | Off-topic or sensitive talk → prompts keep only game facts, any player hides parts, transcript deleted. Children → under-16 rule, delete on knowledge. Re-identification by voice → no templates, labels per recording, never enable voice-ID. Leak → HTTPS, no transcript in logs (R-S3), players-only access (R-D5b). |
| Residual risk | Low to medium; see the addendum's "What research can and cannot settle". |


## 6. Sources (all read 2026-12-11)

| Id | Source | URL |
|---|---|---|
| S-AP1 | Apple App Review Guidelines (page shows "Last Updated: October 16, 2026"): 1.2, 2.1(a), 2.3.1(a), 2.5.4, 2.5.14, 3.1.1, 3.1.3(f), 4.5.4, 5.1.1(i)–(v), 5.1.2(i)–(ii) | https://developer.apple.com/app-store/review/guidelines/ |
| S-AP1b | Apple news, 2025-11-13 (5.1.2(i) third-party AI clarification) | https://developer.apple.com/news/?id=ey6d8onl |
| S-AP2 | Apple App Privacy Details (definition of "collect", optional disclosure, data types) | https://developer.apple.com/app-store/app-privacy-details/ |
| S-AP3 | App Store Connect: App Review Information (notes field, demo account) | https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information |
| S-AP4 | HIG — Privacy (when to ask, pre-alert screens, purpose strings) | https://developer.apple.com/design/human-interface-guidelines/privacy |
| S-AP5 | Requesting access to protected resources; NSMicrophoneUsageDescription; background execution modes | https://developer.apple.com/documentation/uikit/requesting-access-to-protected-resources · https://developer.apple.com/documentation/bundleresources/information-property-list/nsmicrophoneusagedescription · https://developer.apple.com/documentation/xcode/configuring-background-execution-modes |
| S-AP6 | App Store age ratings values and definitions | https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions |
| S-AP7 | App Review (demo video for hard-to-replicate features) | https://developer.apple.com/distribute/app-review/ |
| S-GP1 | Google Play — Data safety section help | https://support.google.com/googleplay/android-developer/answer/10787469 |
| S-GP2 | Play — Foreground service requirements; Android FGS types (microphone) | https://support.google.com/googleplay/android-developer/answer/13392821 · https://developer.android.com/develop/background-work/services/fgs/service-types#microphone |
| S-GP3 | Play — User Data policy (prominent disclosure, consent, privacy policy, account deletion) | https://support.google.com/googleplay/android-developer/answer/10144311 |
| S-GP3b | Play — Permissions policy (no RECORD_AUDIO declaration form); Malware/spyware policy | https://support.google.com/googleplay/android-developer/answer/9888170 · https://support.google.com/googleplay/android-developer/answer/9888380 |
| S-GP4 | Play — AI-Generated Content policy and scope explainer | https://support.google.com/googleplay/android-developer/answer/13985936 · https://support.google.com/googleplay/android-developer/answer/14094294 |
| S-GP5 | Play — App access (reviewer credentials) | https://support.google.com/googleplay/android-developer/answer/15748846 |
| S-GP6 | Play — Target audience; content ratings | https://support.google.com/googleplay/android-developer/answer/9867159 · https://support.google.com/googleplay/android-developer/answer/9859655 |
| S-DG1 | Deepgram — Trust & Security (retention table, MIP default) | https://developers.deepgram.com/trust-security/ |
| S-DG1b | Deepgram — Model Improvement Program (`mip_opt_out=true`) | https://developers.deepgram.com/docs/the-deepgram-model-improvement-partnership-program |
| S-DG2 | Deepgram — Terms of Service (updated 2026-08-06): §1.1 age 18+, §1.3 credentials, §2.4, §3.2–3.5 | https://deepgram.com/terms |
| S-DG2b | Deepgram — Privacy Notice (updated 2026-11-05) | https://deepgram.com/privacy |
| S-DG3 | Deepgram changelog 2026-03-05 (PAYG/Growth can opt out, no price change) | https://developers.deepgram.com/changelog/2026/3/5 |
| S-DG4 | Deepgram pricing ($200 free credit, Nova-3 rates) | https://deepgram.com/pricing |
| S-AN1 | Anthropic Privacy Center — API retention (dated 2026-07-01): deleted within 30 days; flagged up to 2 years | https://privacy.claude.com/en/articles/7996866 |
| S-AN1b | Claude Platform docs — API and data retention (note: says "not retained by default" except Covered Models; conflicts with S-AN1, so the drafts use the 30-day wording) | https://platform.claude.com/docs/en/build-with-claude/api-and-data-retention |
| S-AN2 | Anthropic Commercial Terms (no training on Customer Content) | https://www.anthropic.com/legal/commercial-terms |
| S-AN3 | Anthropic Consumer Terms (API keys governed by Commercial Terms; 18+) and 2025-08-28 consumer update (training change does not apply to API) | https://www.anthropic.com/legal/consumer-terms · https://www.anthropic.com/news/updates-to-our-consumer-terms |
| S-AN4 | Anthropic support — API key best practices; subscriptions vs API billing | https://support.claude.com/en/articles/9767949 · https://support.claude.com/en/articles/9876003 |
| S-AN5 | Anthropic Usage Policy (effective 2026-12-08) | https://www.anthropic.com/legal/aup |
| S-PP | Current MTG Sliver Tracker privacy policy (last updated 2026-04-22) | https://mctracker-about-agency.vercel.app/privacy (source: `public/privacy.html`) |

Law sources (US recording statutes, GDPR, UK, Mexico, BIPA, COPPA) are listed in the addendum §0.

Note on quotes: Google and some provider pages were read through a fetch tool that returns short extracts. Re-check any quote against the live page before pasting it into a store form or legal text.
