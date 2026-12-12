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

Paste as is after filling the `<…>` fields. Must stay under 4,000 bytes (this block: 3,702 bytes, counted 2026-12-11).

**Review account:** `docs/legal/APP_STORE_SUBMISSION_TEXT.md` has **no** review-account wording (checked 2026-12-11; it covers content rights, copyright, URLs and age rating only). Use the review account already entered in App Store Connect → App Review Information → Sign-in information (and in Play Console → App access). Its email and password go in those fields, not in the notes below.

```
WHAT'S NEW IN 1.1.0
1) Optional AI features (Settings > Features > AI features, OFF by default): an AI recap of a Commander match, explanations of life changes, an optional "roast", and an AI stats report.
2) Optional "Record for AI recap" per match, inside AI features, OFF by default for every match. This is the only use of the microphone.
3) Optional "Your turn" push notifications for live tables.

HOW THE DATA FLOWS
- The user connects their OWN Anthropic (Claude) and Deepgram accounts by pasting their own API keys (tick-box + "Agree and connect"). Keys stay in the device's secure storage and are sent only to those providers; our servers never receive them. We sell nothing for these features (no IAP, nothing unlocked by us) and never provide a key to users.
- Before first use a consent screen names Anthropic and Deepgram and what each receives, and asks for explicit permission (Guideline 5.1.2(i)). Each recorded match also requires the user to confirm that everyone at the table agreed (2.5.14).
- While recording, an on-screen "Recording" indicator with a Pause button is visible the whole time. Audio is saved in app-private files excluded from backup.
- At match end the phone uploads the audio DIRECTLY to Deepgram with the user's key (model-training opt-out on every request). Each file is deleted from the phone as soon as its text comes back; leftovers are deleted after 72 hours. Audio never reaches our servers.
- The transcript text is stored on our server only for that match's players to review the recap, and is deleted when the review is finished (at most 10 days). The phone sends the text and match log DIRECTLY to Claude with the user's key. The published recap quotes only account players who approved it.

BACKGROUND AUDIO
UIBackgroundModes "audio" is used only while a user-started match recording is running, so recording continues if the screen locks during a 1-2 hour game. It stops when the match ends or the user pauses or stops. No audio is played in the background.

HOW TO TEST
1. Sign in with the review account in Sign-in information.
2. Settings > Features > AI features: turn on, read the consent screen, tap "Turn on AI features". Accept the Terms sheet if shown.
3. Settings > Features: the review account sees "Sample AI recap". Open it to see what the app writes after a recorded match, with no key. Anthropic and Deepgram do not allow sharing API keys, so we give reviewers none; live recording and recaps need the user's own accounts (see the "Agree and connect" sheet on the same screen). The demo video shows a real recording end to end.
4. Home > New match > pick the "Review pod" and 2+ players > start the match. In the match screen header tap "Record" > (first time) read the microphone screen > Continue > allow microphone > read the table screen > tap "Everyone at the table is 16+ and agrees - start recording". "Say yes out loud now" shows for 5 seconds. (Needs connected keys; without them the app explains why.)
5. Talk for a minute (e.g. "I attack Alex with my commander for 5"), tap -5 on a player, then tap the red Recording indicator to Pause and tap again to Resume.
6. End the match (pick a winner). The results screen shows "AI recap": Transcribing > Writing the recap > Draft ready (1-3 min on Wi-Fi). Open the match to review the recap; hide any part, then approve. The transcript is deleted once all players approve (or when the recording player publishes after 24 hours, or at 10 days).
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
- [x] **Fallback if the review connection is not built in time** (*built 2026-12-11 as a read-only "Sample AI recap" screen for ids in `REVIEW_USER_IDS`; a seeded "Review sample" match in the Review pod was not made because it needs a production write*): do not paste keys. Add a ready recap on a match named "Review sample" in the Review pod (so reviewers can see review, hide, approve and Report), keep the demo video of a real recording, and say in the notes that live recording needs the user's own Anthropic and Deepgram accounts. Expect more risk of a 2.1 "could not test" rejection.
- [ ] Review account: reusable, no 2FA, with the "Review pod" and 2+ players (Apple 2.1(a); Play App access). 🔧 create the pod if it does not exist.
- [ ] Record the demo video (also used for Play's foreground-service declaration).
- [ ] 🔧 Confirm every Settings path, button label and the processing steps match the shipped build.
- [ ] Publish the new privacy policy and the Terms page first (both URLs above must load).

### Google Play → App content → App access (EN)

"Sign in with the review account below. Then follow steps 2–7: the review account sees a "Sample AI recap" in Settings > Features; we provide no API keys (Anthropic and Deepgram forbid sharing them), so live recording is shown in the demo video. Recording uses a foreground service of type microphone that shows a notification while recording; it starts only from the match screen after the user taps start." Add the review account email and password in the App access fields.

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

- **Anthropic (Claude)** receives your match log, player and deck names, decklists, and — if you record a match — the text of the recording. It writes the recap and reports.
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

- **Anthropic (Claude)** recibe el registro de la partida, los nombres de jugadores y mazos, las listas y —si grabas una partida— el texto de la grabación. Escribe el resumen y los informes.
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

## 5. "Tell your table" screen (every recorded match, on hand-off, and after the app restarts mid-match)

Drives: Apple 2.5.14 (explicit consent + indication); all-party consent laws; Washington RCW 9.73.030 (announcement recorded). Show it full-screen on the tracker phone, large type, readable by the table. Settled by research: the read-aloud notice + recorded spoken yes + tap is the strongest consent the app can collect; the developer's own basis for guests' words is legitimate interests / notice (see the policy §8.10), not their consent.

### EN

**Before you record — tell your table**

Read this out loud, or show this screen to everyone:

> "I'm recording this game for an AI recap with the MTG Sliver Tracker app, made by About Agency. The phone records everything said at the table until the game ends or we pause. The audio goes to my Deepgram account to become text, then my Claude account writes a recap of the game. The audio is deleted after that. The text is kept until we review the recap, at most 10 days, and the recap can quote what we said. Only players with an account who approve the recap can be quoted in it, and anyone can hide parts or ask About Agency to delete what they said. Anyone can say stop at any time. Is everyone 16 or older, and OK with that?"

- Everyone at the table must say yes. If anyone says no, don't record.
- Don't record if anyone at the table is under 16.
- Anyone who was recorded can read what we keep at mctracker-about-agency.vercel.app/privacy.
- Tap the red **Recording** button at any time to pause. Anyone can ask you to.
- After you tap, the app shows "Say yes out loud now" for 5 seconds, so the table's "yes" is on the recording.

[ **Everyone at the table is 16+ and agrees — start recording** ]
[ Play without recording ]

### ES

**Antes de grabar — avisa a tu mesa**

Léelo en voz alta o muestra esta pantalla a todos:

> "Voy a grabar esta partida para un resumen con IA con la app MTG Sliver Tracker, de About Agency. El teléfono graba todo lo que se diga en la mesa hasta que termine la partida o hagamos pausa. El audio va a mi cuenta de Deepgram para convertirse en texto y luego mi cuenta de Claude escribe un resumen de la partida. Después el audio se borra. El texto se guarda hasta que revisemos el resumen, como máximo 10 días, y el resumen puede citar lo que dijimos. Solo pueden aparecer citados jugadores con cuenta que aprueben el resumen, y cualquiera puede ocultar partes o pedir a About Agency que borre lo que dijo. Cualquiera puede pedir que paremos en cualquier momento. ¿Todos tienen 16 años o más y están de acuerdo?"

- Todos en la mesa deben decir que sí. Si alguien dice que no, no grabes.
- No grabes si alguien en la mesa tiene menos de 16 años.
- Cualquier persona grabada puede leer qué guardamos en mctracker-about-agency.vercel.app/privacy.
- Toca el botón rojo **Grabando** en cualquier momento para pausar. Cualquiera puede pedírtelo.
- Al tocar, la app muestra "Digan que sí en voz alta" durante 5 segundos, para que el "sí" de la mesa quede grabado.

[ **Todos en la mesa tienen 16+ y están de acuerdo — empezar a grabar** ]
[ Jugar sin grabar ]

> 🟨 **My choice** (Gabo away): the recorder starts **on the tap**, then a 5-second banner "Say yes out loud now" / "Digan que sí en voz alta" shows. *Why:* nothing is recorded before anyone agreed, and the spoken yes is still on the recording (Washington RCW 9.73.030 asks for the announcement to be recorded). The alternative was to start recording when this screen opens and discard the file on "Play without recording"; it records people before they agreed. 🔧 Put this in REC-003.

### Reminders during the match

- Indicator label: **EN** "● Recording · tap to pause" / "❚❚ Paused · tap to resume" — **ES** "● Grabando · toca para pausar" / "❚❚ En pausa · toca para seguir".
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
