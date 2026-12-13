# App Review notes, purpose strings and consent copy — build 1.1.0

> **DRAFT — NOT LEGAL ADVICE. Not reviewed by a lawyer.** Written 2026-12-11; updated with Gabo's decisions D1–D7 ([`docs/planning/M2/PRIVACY_REQUIREMENTS.md`](../planning/M2/PRIVACY_REQUIREMENTS.md) §5) and a research pass that settled every open legal point (sources in the policy and Terms drafts; limits in `RECORDING_PRIVACY_ADDENDUM.md` → "What research can and cannot settle").
>
> **Describes the finished feature.** 1.1.0 is not submitted until the recorder and transcript are built. 🔧 = depends on how they end up being built (screen names, timings); check against the shipped build before pasting.
>
> Decisions used here: transcript on our server until the review is finished, 10-day cap (D1); quotes kept, but at publish only of account players who approved (D2 as narrowed by research); leftover audio deleted after 72 h (D3); **review access through a developer-run review connection, not keys handed to reviewers** (D4 changed by research, see §1); no age check for account holders, no recording if anyone at the table is under 16 (D6 + research); Terms with clickwrap acceptance (D7).

Rules that drive this file (read 2026-12-11):
- Apple 2.3.1(a): new features "must be described with specificity in the Notes for Review section … (generic descriptions will be rejected)". https://developer.apple.com/app-store/review/guidelines/
- Apple 2.1(a): give reviewers working access; a built-in demo mode needs Apple's prior approval. Same URL.
- App Review Information notes field: up to **4000 bytes**. https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information
- "If features require an environment that is hard to replicate … be prepared to provide a demo video". https://developer.apple.com/distribute/app-review/
- Google Play App access: reusable credentials, in English, with detailed instructions. https://support.google.com/googleplay/android-developer/answer/15748846

---

## 1. App Store Connect → App Review Information → Notes (EN)

Paste as is after filling the `<…>` fields. Must stay under 4,000 bytes (this block: 3,916 bytes, recounted 2026-12-11 after matching the steps to the build).

**Review account:** `docs/legal/APP_STORE_SUBMISSION_TEXT.md` has **no** review-account wording (checked 2026-12-11; it covers content rights, copyright, URLs and age rating only). Use the review account already entered in App Store Connect → App Review Information → Sign-in information (and in Play Console → App access). Its email and password go in those fields, not in the notes below.

```
WHAT'S NEW IN 1.1.0
1) Optional AI features (Settings > Features > AI features, OFF by default): an AI recap of a Commander match, explanations of life changes, an optional "roast", and an AI stats report.
2) Optional "Record for AI recap" per match, inside AI features, OFF by default for every match. This is the only use of the microphone.
3) Optional "Your turn" push notifications for live tables.

HOW THE DATA FLOWS
- The user connects their OWN Anthropic (Claude) and Deepgram accounts by pasting their own API keys (tick-box + "Agree and connect"). Keys stay in the device's secure storage and are sent only to those providers; our servers never receive them. We sell nothing for these features (no IAP, nothing unlocked by us) and never provide a key to users.
- Before first use a consent screen names Anthropic and Deepgram and what each receives, and asks for explicit permission (Guideline 5.1.2(i)). Each recorded match needs the user to turn recording on in match setup and confirm in a popup that everyone at the table agrees (2.5.14); a red "Recording" indicator stays on screen the whole time.
- While recording, an on-screen "Recording" indicator with a Pause button is visible the whole time. Audio is saved in app-private files excluded from backup.
- At match end the phone uploads the audio DIRECTLY to Deepgram with the user's key (model-training opt-out on every request). Each file is deleted from the phone as soon as its text comes back; leftovers are deleted after 72 hours. Audio never reaches our servers.
- The transcript text is stored on our server only for that match's players to review the recap, and is deleted when the review is finished (at most 10 days). The phone sends the text and match log DIRECTLY to Claude with the user's key. The published recap quotes only account players who approved it.

BACKGROUND AUDIO
UIBackgroundModes "audio" is used only while a user-started match recording is running, so recording continues if the screen locks during a 1-2 hour game. It stops when the match ends or the user pauses or stops. No audio is played in the background.

HOW TO TEST
1. Sign in with the review account in Sign-in information.
2. Settings > Features > AI features: turn on, read the consent screen, tap "Turn on AI features". Accept the Terms sheet if shown.
3. Settings > Features: the review account sees "Sample AI recap"; open it to see a recap with no key. Anthropic and Deepgram do not allow sharing API keys, so we give reviewers none: live recording needs the user's own accounts ("Agree and connect" sheet, same screen) and is shown in the demo video.
4. Home > New match > pick the "Review pod" and 2+ players > turn on "Record for AI recap" > in "Record this match?" tick that everyone at the table knows, agrees and is 16+ > Start recording > (first time) Continue > allow microphone > start the match. A large "This table is being recorded" notice shows for 5 seconds, then the red indicator stays. (Mid-match: "Record" in the match header opens the same popup.)
5. Talk for a minute (e.g. "I attack Alex with my commander for 5"), tap -5 on a player, then tap the red Recording indicator to Pause and tap again to Resume.
6. End the match (pick a winner). Results show "AI recap": Transcribing > Writing the recap > Draft ready (1-3 min on Wi-Fi). Open the match to review the recap; hide any part, then approve. The transcript is deleted once all players approve (or the recording player publishes after 24 hours, or at 10 days).
7. Settings > Data > "Recorded audio on this phone" shows none after processing.
Demo video of the full flow: <VIDEO_URL>

PUSH: Settings > Labs > "Game notifications" asks for permission only when turned on. The app works fully without it.

Privacy policy (updated for 1.1.0): https://mctracker-about-agency.vercel.app/privacy
Terms: https://mctracker-about-agency.vercel.app/terms
Contact: support@aboutagency.mx
```

Before submitting:
- [ ] **Build the review connection** (product change, 🔧; *2026-12-11: NOT built, the fallback is — see docs/BUILD_1_1_0.md*): the review account (flag it by Clerk user id in a server env var, e.g. `REVIEW_USER_IDS`) gets AI features without pasted keys. Claude: our API route calls Anthropic with a key from a dedicated **"App Review" workspace** in Gabo's Anthropic Console with a low monthly spend limit and a key expiry of 30 days. Deepgram: our API route creates a short-lived key (minutes) in a dedicated **"App Review" project**, and the phone uploads audio directly to Deepgram with it; audio still never reaches our server. Every other account is refused by these routes.
- [ ] **Why not paste keys into the notes** (the earlier plan): Deepgram's Terms §1.3 say "You must not share or permit others to use your Account credentials" and §2.4 forbids sharing "authentication credentials", while §2.4/§2.6 allow third parties to use Deepgram **through your application** as your end users. Anthropic's Commercial Terms A.1 let a customer power its product for "its own customers and end users", and its key guidance says "don't share your API key" (https://deepgram.com/terms ; https://www.anthropic.com/legal/commercial-terms ; https://support.claude.com/en/articles/9767949 — read 2026-12-11). A developer-run connection makes reviewers end users of the App, which both allow; a raw key in the notes would be sharing a credential.
- [ ] **After approval:** archive the Anthropic "App Review" workspace (that kills its keys) or disable the key, and delete the Deepgram review project's long-lived key; recreate them for the next review.
- [x] **Fallback if the review connection is not built in time** (*built 2026-12-11 as a read-only "Sample AI recap" screen for ids in `REVIEW_USER_IDS`; no seeded "Review sample" match, because that needs a production write*): do not paste keys. Add a ready recap on a match named "Review sample" in the Review pod (so reviewers can see review, hide, approve and Report), keep the demo video of a real recording, and say in the notes that live recording needs the user's own Anthropic and Deepgram accounts. Expect more risk of a 2.1 "could not test" rejection.
- [ ] Review account: reusable, no 2FA, with the "Review pod" and 2+ players (Apple 2.1(a); Play App access). 🔧 create the pod if it does not exist.
- [ ] Record the demo video (also used for Play's foreground-service declaration).
- [ ] 🔧 Confirm every Settings path, button label and the processing steps match the shipped build. (*2026-12-11, recorder branch: steps 3-7, PUSH and App access rewritten to the built flow: sample recap instead of a review connection; microphone asked right after Start recording in the popup; Recorded audio under Settings > Data; Game notifications under Labs.*)
- [ ] Publish the new privacy policy and the Terms page first (both URLs above must load).

### Google Play → App content → App access (EN)

"Sign in with the review account below. Then follow steps 2–7: the review account sees a "Sample AI recap" in Settings > Features; we provide no API keys (Anthropic and Deepgram forbid sharing them), so live recording is shown in the demo video. Recording uses a foreground service of type microphone that shows a notification while recording; it starts only after the user ticks the box in "Record this match?" and taps Start recording." Add the review account email and password in the App access fields.

---

## 2. Microphone purpose string

Apple: "a description that's accurate, meaningful, and specific", typically "one complete sentence" (https://developer.apple.com/documentation/uikit/requesting-access-to-protected-resources). HIG: "brief, complete sentence that's straightforward, specific" (https://developer.apple.com/design/human-interface-guidelines/privacy).

Current (1.1.0 branch, `app.config.ts` / `locales/native/es.json`):
- EN: *MTG Sliver Tracker uses the microphone only when you turn on "Record for AI recap" for a match, to record the table talk for the recap.*
- ES: *MTG Sliver Tracker usa el micrófono solo cuando activas «Grabar para el resumen con IA» en una partida, para grabar la conversación de la mesa para el resumen.*

These are acceptable. Proposed, slightly more specific (names where the audio goes):

- **EN:** `Only when you turn on Record for AI recap for a match, the microphone records the table so your own Deepgram account can turn it into text for the recap.`
- **ES:** `Solo cuando activas Grabar para el resumen con IA en una partida, el micrófono graba la mesa para que tu propia cuenta de Deepgram la convierta en texto para el resumen.`

Android has no purpose string; the in-app pre-screen (§4) plays that role (Play User Data policy: the runtime request "must be immediately preceded by an in-app disclosure", https://support.google.com/googleplay/android-developer/answer/10144311).

---

## 3. AI features consent screen (shown the first time AI features are switched on)

Requirements met: names the third-party AI and what it receives, explicit permission (Apple 5.1.2(i)); in-app, its own screen, affirmative tap, back ≠ yes, no timer (Play User Data policy). Two real choices, so this is **not** the one-button pre-permission screen.

### EN

**Turn on AI features?**

AI features write a recap of your matches, explain who caused each life change, and make AI stats reports. They run on **your own accounts** with two companies:

- **Anthropic (Claude)** receives your match log, player and deck names, decklists, and — if you record a match — the text of the recording. It writes the recap and reports, and the computer's game plan in practice games.
- **Deepgram** receives match audio, only if you turn on recording for a match, and turns it into text.

You connect each one with your own API key. Your keys stay on this phone and go only to those companies. They charge you directly; we don't. When you connect a key, you'll tick a box to agree to that company's terms and our Terms.

**We never receive your audio or your keys.** Audio goes from this phone to your Deepgram account and is deleted here as soon as it is turned into text (any leftover after 72 hours).

**What we keep:**
- the text of a recording, on our server, only until your table has reviewed the recap — at most 10 days — then it is deleted;
- the recap and explanations your table approves. They **can include short quotes of what was said at the table, but only of players with an account who approved the recap**; anything else said is removed or reworded. Anyone who played can hide any part before it is kept.

These companies handle the data under their own terms (Anthropic deletes API data within 30 days; our app tells Deepgram not to keep or train on your audio).

You can turn AI features off at any time in Settings.

[ **Turn on AI features** ]   [ Not now ]
*Privacy policy* · *Terms*

### ES

**¿Activar las funciones de IA?**

Las funciones de IA escriben un resumen de tus partidas, explican quién causó cada cambio de vida y generan informes de estadísticas con IA. Usan **tus propias cuentas** en dos empresas:

- **Anthropic (Claude)** recibe el registro de la partida, los nombres de jugadores y mazos, las listas y —si grabas una partida— el texto de la grabación. Escribe el resumen y los informes, y el plan de juego de la computadora en partidas de práctica.
- **Deepgram** recibe el audio de la partida, solo si activas la grabación en esa partida, y lo convierte en texto.

Conectas cada una con tu propia clave de API. Tus claves se quedan en este teléfono y solo van a esas empresas. Ellas te cobran directamente; nosotros no. Al conectar una clave marcarás una casilla para aceptar los términos de esa empresa y nuestros Términos.

**Nunca recibimos tu audio ni tus claves.** El audio va de este teléfono a tu cuenta de Deepgram y se borra aquí en cuanto se convierte en texto (cualquier pendiente, a las 72 horas).

**Qué guardamos:**
- el texto de una grabación, en nuestro servidor, solo hasta que tu mesa revisa el resumen —como máximo 10 días— y luego se borra;
- el resumen y las explicaciones que tu mesa aprueba. **Pueden incluir citas breves de lo que se dijo en la mesa, pero solo de jugadores con cuenta que aprobaron el resumen**; lo demás se quita o se reescribe. Cualquiera que jugó puede ocultar cualquier parte antes de que se guarde.

Estas empresas tratan los datos según sus propios términos (Anthropic borra los datos de la API en 30 días; nuestra app le indica a Deepgram que no guarde tu audio ni entrene con él).

Puedes desactivar las funciones de IA en cualquier momento en Ajustes.

[ **Activar funciones de IA** ]   [ Ahora no ]
*Política de privacidad* · *Términos*

> Why both this screen and "connecting a key = accepting the terms": Gabo treats connecting a key as accepting the provider's terms and ours, but Apple 5.1.2(i) asks for **explicit permission** before personal data goes to a third-party AI, so this screen and its *Turn on* button stay. No age statement (D6).

---

## 4. Microphone pre-screen (first time "Record for AI recap" is turned on; right before the system prompt)

HIG: one button, "Continue", no cancel (https://developer.apple.com/design/human-interface-guidelines/privacy). The user can still decline in the system alert.

**EN** — **Microphone for match recording**
To record a match, the app needs the microphone. It is used only while a match you chose to record is running, with a red indicator on screen. The audio goes from this phone to your Deepgram account and is deleted here as soon as it becomes text (any leftover file after 72 hours).
[ **Continue** ]

**ES** — **Micrófono para grabar partidas**
Para grabar una partida, la app necesita el micrófono. Solo se usa mientras corre una partida que elegiste grabar, con un indicador rojo en pantalla. El audio va de este teléfono a tu cuenta de Deepgram y se borra aquí en cuanto se convierte en texto (cualquier archivo pendiente, a las 72 horas).
[ **Continuar** ]

---

## 5. "Record this match?" popup (every time recording is turned on for a match, on hand-off, and after the app restarts mid-match)

Gabo's flow (2026-12-11): **the consent is turning on *Record for AI recap* in match setup, confirmed in a popup. The App asks the user to tell the table; it does not force anyone to read anything aloud.** What makes this enough:
- Apple 2.5.14 asks for "explicit user consent" and "a clear visual and/or audible indication when recording": the toggle + popup is the explicit consent; the red indicator below is the indication, **visible the whole time recording runs**, on the tracker phone in the middle of the table.
- Recording laws (all-party states) put the duty to get everyone's agreement on the person who records, and none prescribes how. The popup makes the user confirm it; the Terms (§5.3) make it their responsibility.
- The people at the table without an account learn about it from the start banner and the indicator on the shared screen. That is how About Agency meets its own duty to inform them before their words reach our server (the transcript is kept there up to 10 days, D1).
- Trade-off accepted: no recorded "yes", so the proof of everyone's agreement is the user's confirmation, not a recording.

### EN

**Record this match?**

The phone will record everything said at the table until the match ends or you pause. The audio goes to your Deepgram account and is deleted from this phone once it becomes text. The text is kept on our server only until the players review the recap (at most 10 days). The recap only quotes players with an account who approve it.

**Tell everyone at the table before you start.** Recording people without their agreement is against the law in many places.

☐ Everyone at the table knows this match is being recorded, agrees, and is 16 or older.

[ **Start recording** ] (enabled when ticked)   [ Cancel ]
*Privacy policy*

Suggested words (shown small, optional): "I'm recording this game for an AI recap — OK with everyone?"

### ES

**¿Grabar esta partida?**

El teléfono grabará todo lo que se diga en la mesa hasta que termine la partida o hagas pausa. El audio va a tu cuenta de Deepgram y se borra de este teléfono cuando se convierte en texto. El texto se guarda en nuestro servidor solo hasta que los jugadores revisen el resumen (como máximo 10 días). El resumen solo cita a jugadores con cuenta que lo aprueben.

**Avisa a todos en la mesa antes de empezar.** Grabar a personas sin su acuerdo va contra la ley en muchos lugares.

☐ Todos en la mesa saben que esta partida se grabará, están de acuerdo y tienen 16 años o más.

[ **Empezar a grabar** ] (activo al marcar)   [ Cancelar ]
*Política de privacidad*

Palabras sugeridas (en pequeño, opcional): "Voy a grabar esta partida para un resumen con IA, ¿están todos de acuerdo?"

### Start banner (first 5 seconds of recording, large, on the tracker screen)

- **EN:** "● This table is being recorded for an AI recap · Say stop to pause · mctracker-about-agency.vercel.app/privacy"
- **ES:** "● Esta mesa se está grabando para un resumen con IA · Digan alto para pausar · mctracker-about-agency.vercel.app/privacy"

Then it shrinks to the indicator below, which stays on screen until recording ends.

### Reminders during the match

- Indicator (always visible while the microphone is open, every seat rotation; small is fine, it must not disappear): **EN** "● Recording · tap to pause" / "❚❚ Paused · tap to resume" — **ES** "● Grabando · toca para pausar" / "❚❚ En pausa · toca para seguir".
- On Resume after more than 10 minutes paused: **EN** "Still OK with everyone? New players at the table need to be told." [Resume] [Stay paused] — **ES** "¿Siguen todos de acuerdo? Avisa a quien se haya sumado a la mesa." [Seguir grabando] [Seguir en pausa]
- Android foreground notification: **EN** "Recording the table for the AI recap · Tap to pause" — **ES** "Grabando la mesa para el resumen con IA · Toca para pausar".

---

## 6. Key screen wording (Settings → Features; replaces the Labs text in `app/labs.tsx`)

Checked against the code (2026-12-11): keys are saved only with `expo-secure-store` (`services/labs/aiKeys.ts`); the Anthropic key is sent only to `api.anthropic.com`, the Deepgram key only to `api.deepgram.com`; no code sends either key to our API. "Stored only in this phone's keychain" is accurate on iPhone; on Android SecureStore uses Keystore-protected storage, not a keychain. Keys are **not** currently removed on sign-out or account deletion (fix: R-K5).

- **EN:** "AI features run on your own accounts. Your keys are stored only on this phone, in its secure storage, and are sent only to Anthropic or Deepgram. We never see them. Removing a key, signing out or deleting your account deletes it from this phone. "
- **Connect sheet (EN):** "☐ I agree to the [Anthropic terms] and the [MTG Sliver Tracker Terms of Use]." (Deepgram sheet: [Deepgram terms].) Button **Agree and connect**, disabled until the box is ticked; links blue and underlined, body-size text, nothing else on the sheet. The App stores the date and Terms version.
- **ES:** "Las funciones de IA usan tus propias cuentas. Tus claves se guardan solo en este teléfono, en su almacenamiento seguro, y solo se envían a Anthropic o Deepgram. Nunca las vemos. Quitar una clave, cerrar sesión o eliminar tu cuenta la borra de este teléfono. "
- **Hoja de conexión (ES):** "☐ Acepto los [términos de Anthropic] y los [Términos de uso de MTG Sliver Tracker]." (Hoja de Deepgram: [términos de Deepgram].) Botón **Aceptar y conectar**, desactivado hasta marcar la casilla; enlaces azules y subrayados, texto de tamaño normal, nada más en la hoja. La App guarda la fecha y la versión de los Términos.

"Remove" confirmation — **EN** "Remove your Deepgram key? It is deleted from this phone. Recording turns off for new matches. Recaps already made stay." — **ES** "¿Quitar tu clave de Deepgram? Se borra de este teléfono. La grabación se desactiva para nuevas partidas. Los resúmenes ya hechos se conservan."
