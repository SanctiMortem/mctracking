# Store privacy answers — build 1.1.0 (App Store App Privacy · Google Play Data safety · permissions)

> **DRAFT — NOT LEGAL ADVICE.** Written 2026-12-11; updated the same day with Gabo's decisions (transcript on our server until the review is finished, max 10 days; short quotes kept with the recap; leftover audio deleted after 72 h; no age check). **Describes the finished feature** (1.1.0 is not submitted until the recorder and transcript are built); 🔧 = re-check once they are built. These answers assume the 1.1.0 design **with** the changes in [`docs/planning/M2/PRIVACY_REQUIREMENTS.md`](../planning/M2/PRIVACY_REQUIREMENTS.md) §2 (Deepgram and Claude called by plain HTTPS from the phone, no provider SDK; audio never sent to our server; `mip_opt_out=true`). If any of those change, re-check the answers. ⚖️ = lawyer or a second opinion should confirm.
>
> **Existing 1.0.2 answers** (email, name, user ID, match data, etc.) are not in the repo. Open the current App Store Connect and Play Console entries and **add** the rows below; do not remove what is already declared.

---

## 1. Definitions that decide the answers (read 2026-12-11)

**Apple** (https://developer.apple.com/app-store/app-privacy-details/):
- "'Collect' refers to transmitting data off the device in a way that allows you and/or your third-party partners to access it for a period longer than what is necessary to service the transmitted request in real time."
- Third-party partners are "analytics tools, advertising networks, third-party SDKs, or other external vendors whose code you've added to your app."
- "Data that is processed only on device is not 'collected' … If you derive anything from that data and send it off device, the resulting data should be considered separately."
- Optional disclosure needs **all** of: not tracking; not advertising/marketing/other purposes; collection "only in infrequent cases that are not part of your app's primary functionality, and which are optional"; and provided through a form where the user "affirmatively chooses to provide the data for collection each time". Also "data collected on an ongoing basis after an initial request for permission must be disclosed."
- Audio Data = "The user's voice or sound recordings". Other User Content = "Any other user-generated content". Device ID = "Such as the device's advertising identifier, or other device-level ID".

**Google** (https://support.google.com/googleplay/android-developer/answer/10787469):
- "'Collect' means transmitting data from your app off a user's device", including by SDKs, "irrespective of whether data is transmitted to you or a third-party server."
- "'Sharing' refers to transferring user data collected from your app to a third party." Not sharing when the transfer is "based on a specific user-initiated action, where the user reasonably expects the data to be shared", or to a service provider acting "on behalf of the developer and based on the developer's instructions".
- Not collected: data "only processed locally on the user's device and not sent off device"; and the FAQ on uploads to the user's own cloud storage: not declared if "your app never collects or accesses the data in question".
- Voice or sound recordings = "A user's voice such as a voicemail or a sound recording."

**Why the two stores differ for audio:** Apple's "collect" turns on who can **access** it (us or partners whose code is in the app). Deepgram is reached by plain HTTPS under the user's own account; it is not our partner and its code is not in the app, and we cannot access the audio. Google's "collect" turns on **leaving the device through the app**, to anyone. The app itself records the audio and sends it, so the Google cloud-storage carve-out ("never collects or accesses") does not fit.

---

## 2. Apple — App Privacy questionnaire (additions for 1.1.0)

| Data type | Collected? | Purposes | Linked to user? | Tracking? | Reasoning |
|---|---|---|---|---|---|
| **User Content → Audio Data** | **No** | — | — | — | Audio goes only from the phone to the user's own Deepgram account; it never reaches our servers, and Deepgram is not a third-party partner (no Deepgram code in the app). Matches Apple's definition of "collect". ⚖️ Conservative alternative: answer **Yes** (App Functionality, Linked, No tracking) and accept a label that says we collect audio, which is not true. Recommendation: **No**, and explain in the review notes (already in `APP_REVIEW_NOTES_1_1_0.md` §1). |
| **User Content → Other User Content** | **Yes** | App Functionality | Yes | No | Stored on our server under the match / account: (1) the **transcript** of a recording, kept only until the table's review is finished, at most 10 days (D1); (2) the AI recap and per-event explanations, **including short quotes of what was said at the table** (D2), the speaker-to-player matching, roasts and stats reports, kept with the match. All are "derived" from recorded speech, which Apple says must be "considered separately". Not optional disclosure: they are kept beyond the real-time request. 🔧 |
| **Identifiers → Device ID** | **Yes** | App Functionality | Yes | No | Expo push token stored on the Cloudflare table worker per table, tied to the player's seat; and the planned `match_recordings.device_id`. Apple does not mention push tokens on the page; a retained device-level identifier fits "other device-level ID". The FAQ exemption for a token "sent on a server call and not retained" does not apply because we retain it. ⚖️ |
| Gameplay Content | Unchanged from 1.0.2 | — | — | — | Match logs already declared (check current entry). |
| Usage Data / Diagnostics | No (unchanged) | — | — | — | No analytics or crash SDK in 1.1.0 (`package.json`). Keep it that way (R-S4). |
| Location, Contacts, Health, Financial, Browsing, Search, Sensitive Info | No | — | — | — | Not used. |

- **Data used to track you:** None.
- **Privacy policy URL:** unchanged URL; publish `PRIVACY_POLICY_1_1_0_DRAFT.md` there first.
- **Privacy manifest (PrivacyInfo.xcprivacy):** if `expo-file-system`, `expo-notifications` or `expo-device` declare required-reason APIs, Expo merges them; check the built `.app` for a merged manifest. Not verified here.

---

## 3. Google Play — Data safety form (additions for 1.1.0)

General questions:
- Does your app collect or share any of the required user data types? **Yes** (already yes).
- Is all of the user data collected by your app encrypted in transit? **Yes** (HTTPS to our API, Deepgram, Anthropic, Cloudflare, Expo).
- Do you provide a way for users to request that their data is deleted? **Yes** (in-app account deletion + email).

| Category → type | Collected | Shared | Ephemeral? | Required / optional | Purposes | Reasoning |
|---|---|---|---|---|---|---|
| **Audio → Voice or sound recordings** | **Yes** | **No** | No | **Optional** | App functionality | The app records and transmits the audio off the device to Deepgram; Google counts that as collected "irrespective of whether data is transmitted to you or a third-party server". Not shared: the transfer is a "specific user-initiated action" (the user turns on recording, confirms, and connected their own Deepgram account) that the user "reasonably expects", provided the consent screen names Deepgram (it does). Not ephemeral: files sit on disk until the match ends (leftovers at most 72 h). Optional: users choose per match. ⚖️ |
| **App activity → Other user-generated content** | **Yes** | **No** | No | Optional | App functionality | (1) The **transcript** stored on our server until the review is finished, at most 10 days (D1); (2) the recap, explanations (**with short quotes of what was said**, D2), roast and stats reports stored on our server; (3) transcript text and match data sent to Anthropic with the user's key (user-initiated, expected → not shared). 🔧 |
| App activity → Other actions (gameplay) | Already declared | — | — | — | — | Match logs (check current entry). |
| **Device or other IDs** | **Yes** | **No** | No | Optional | App functionality | Expo/FCM push token kept on the Cloudflare worker per table; Expo, Google FCM and Cloudflare deliver on our behalf (service providers → not shared). Google lists "Firebase installation ID" as an example of this type; push tokens are not named. ⚖️ |
| Personal info → Name, Email, User IDs | Already declared | — | — | — | — | Unchanged. |
| Location, Financial, Health, Messages, Photos/Videos, Contacts, Calendar, Web browsing, App info & performance | No | — | — | — | — | Not used. |

---

## 4. Android permissions and declarations

Read 2026-12-11: Play permissions policy https://support.google.com/googleplay/android-developer/answer/9888170 (no declaration form for `RECORD_AUDIO` or `POST_NOTIFICATIONS`); foreground service requirements https://support.google.com/googleplay/android-developer/answer/13392821; Android FGS types https://developer.android.com/develop/background-work/services/fgs/service-types#microphone.

| Permission (1.1.0 config) | Needed for | Play declaration | Notes |
|---|---|---|---|
| `RECORD_AUDIO` | Match recording | None (runtime prompt only) | Request only when the user first turns on recording, after the in-app disclosure (User Data policy). |
| `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_MICROPHONE` | Keep recording with the screen locked | **Yes — App content → Foreground service permissions** | Type: microphone. Use case: **"Background Audio Access"** ("voice recording"). Description and impact below. Video required: show the user start recording and the notification. FGS must be started while the app is visible (while-in-use restriction). |
| `POST_NOTIFICATIONS` | "Your turn" alerts | None | Runtime prompt on Android 13+; ask only when the user turns alerts on. |
| Anything else merged by plugins | — | — | Check the merged manifest of the AAB (`bundletool dump manifest`) for extras such as `MODIFY_AUDIO_SETTINGS`, `WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`, `com.google.android.gms.permission.AD_ID`. If `AD_ID` appears, remove it (the app has no ads) and answer the Advertising ID question "No". Not verified here. |

**Foreground service declaration text (EN, for Play Console):**
- *Description:* "When a user turns on 'Record for AI recap' for a Commander match and confirms that everyone at the table agrees, the app records the table's audio for the match (typically 1–2 hours) so it can be transcribed for an AI recap. The microphone foreground service keeps recording when the screen locks or the user briefly switches apps. It shows an ongoing notification with a Pause action and stops when the match ends or the user pauses or stops."
- *Impact if deferred:* "Recording would not start when the user taps start; the user would see an error and the match continues unrecorded."
- *Impact if interrupted:* "The part of the match after the interruption is not recorded; the recap is built from the recorded parts and the gap is shown."
- *Video:* the same demo video as App Review, showing: AI features consent → Record for AI recap → disclosure → system mic prompt → table consent → recording indicator → screen lock → notification → unlock → pause.

---

## 5. Apple — other 1.1.0 items

| Item | Answer | Source |
|---|---|---|
| `NSMicrophoneUsageDescription` | See `APP_REVIEW_NOTES_1_1_0.md` §2 (EN + ES via `locales/native/es.json`) | https://developer.apple.com/documentation/bundleresources/information-property-list/nsmicrophoneusagedescription |
| `UIBackgroundModes: audio` | Explain in review notes (only during a user-started recording). Apple's doc describes the mode as "The app plays audible content in the background"; recording use is common but not named, so the explanation matters. | https://developer.apple.com/documentation/xcode/configuring-background-execution-modes ; Guideline 2.5.4 |
| Push entitlement | `aps-environment` must be **production** for App Store builds; the 1.1.0 config sets `expo-notifications` `"mode": "development"` (PRIVACY_REQUIREMENTS G12). | — |
| In-app purchase | None. Bring-your-own keys are the user's own credentials for services billed by those companies; nothing is sold or unlocked by us. Guideline 3.1.1 forbids unlocking "with … license keys" sold outside IAP; our reading is that this does not apply because we sell nothing. ⚖️/App Review | https://developer.apple.com/app-store/review/guidelines/ |
| Age rating | Unchanged answers are defensible: the questionnaire has no AI or recording question; recaps are shared only inside a pod (not "broad distribution" of UGC). Re-answer honestly if pods become public. **No age check in the app (D6)**: the user brings their own provider key. That makes truthful questionnaire answers more important, not less: describe AI-written content and recording as they are, and do not pick a lower age band to make the no-check position look safer. ⚖️ | https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions |
| Guideline 1.2 (UGC) | Probably not triggered (pod-private), but Flag + Report on recaps covers it anyway. | Guidelines 1.2 |

## 6. Google — other 1.1.0 items

| Item | Answer | Source |
|---|---|---|
| Prominent disclosure | AI features consent + mic pre-screen (`APP_REVIEW_NOTES_1_1_0.md` §3–4) | https://support.google.com/googleplay/android-developer/answer/10144311 |
| AI-generated content policy | Applies (summarisation is not the app's only feature, and the roast is creative output). Need in-app reporting/flagging: existing Flag + new **Report this recap** (R-A4). | https://support.google.com/googleplay/android-developer/answer/13985936 · https://support.google.com/googleplay/android-developer/answer/14094294 |
| Content rating | Re-submit the questionnaire for 1.1.0 (feature change). Expected rating unchanged; answer any user-interaction / AI questions truthfully (the 2026-04-22 answers in `APP_STORE_SUBMISSION_TEXT.md` predate AI features; no age check in the app, D6). | https://support.google.com/googleplay/android-developer/answer/9859655 |
| Target audience | Keep 13+ or older; do not include children (would bring in the Families policy). | https://support.google.com/googleplay/android-developer/answer/9867159 |
| App access | Review account + two review-only keys and steps in `APP_REVIEW_NOTES_1_1_0.md` §1, in English. Revoke the keys after approval (D4). | https://support.google.com/googleplay/android-developer/answer/15748846 |
| Account deletion | Must also delete AI data tied to the account (R-D6); the web deletion route (email) stays. | https://support.google.com/googleplay/android-developer/answer/10144311 |
| Closed testing track | Per REC-001, upload 1.1.0 to the existing closed-test track so the 14-day clock is not restarted. | `docs/backlog/M2/issues/REC-001…` |

---

## 7. Push notifications — data flow used for these answers

From the 1.1.0 brief (code not written yet): the phone gets an Expo push token (`expo-notifications`); it is stored **per table** on the Cloudflare worker `sliver-table` while the player is seated; on "your turn" the worker calls Expo's push service, which forwards to APNs (iOS) or FCM (Android). Content: "Your turn at <table>". Retention: until the table ends / the player leaves / sign-out, and at most 30 days after last use (R-PUSH3, my choice 🟨). Apple: Device ID, App Functionality, Linked, no tracking. Google: Device or other IDs, collected, not shared (service providers), optional. Expo, Cloudflare and Google/Apple push services are listed in the replacement policy's processor table (`PRIVACY_POLICY_1_1_0_DRAFT.md` §6). The worker must also delete its stored table data within 14 days of the table ending (R-T1); today it never does.
