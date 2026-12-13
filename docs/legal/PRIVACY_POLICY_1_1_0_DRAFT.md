# Privacy Policy — MTG Sliver Tracker, build 1.1.0 (complete replacement draft, EN + ES)

> **DRAFT — NOT LEGAL ADVICE. Not reviewed by a lawyer.** Written 2026-12-11 by an AI assistant from the code, the M2 design, Gabo's decisions of 2026-12-11 (`docs/planning/M2/PRIVACY_REQUIREMENTS.md` §5) and a research pass on every open legal point (conclusions and sources at the end of this file; limits in `RECORDING_PRIVACY_ADDENDUM.md` → "What research can and cannot settle"). Where sources differ, the text follows the strictest rule found.
>
> **Replaces** the live policy at https://mctracker-about-agency.vercel.app/privacy (source `public/privacy.html`, last updated 2026-04-22), which says the app never uses the microphone and never sends push notifications. Publish this as `public/privacy.html` (same URL) **before** 1.1.0 is submitted, and announce it in-app on first launch of 1.1.0 (the current policy promises that, §9).
>
> **Describes the finished 1.1.0 feature.** 1.1.0 is not submitted until the recorder and transcript are built. The public text below carries no internal markers; the statements that depend on how the recorder is built are listed in "Check against the shipped build" at the end.
>
> **Publication date:** the single token `{{PUBLISHED}}` (used once in EN, once in ES) is replaced on the day of publishing by `scripts/legal-pages.mjs` (on the recorder branch). No other placeholders remain.
>
> **Operator:** published as "About Agency" (Mexico), contact support@aboutagency.mx, which also serves as the address for notices and requests. No registered name, street address or tax id exists anywhere reachable, so none is invented. Law research and sources behind this text: `docs/legal/RECORDING_PRIVACY_ADDENDUM.md` §0.

---

## ENGLISH

# Privacy Policy

MTG Sliver Tracker · Last updated {{PUBLISHED}}

This Privacy Policy explains how **About Agency** ("we", "us") handles information when you use the **MTG Sliver Tracker** mobile app (the "App"). It also applies to our website pages for the App. Our Terms of Use are at [/terms](/terms).

## 1. Who we are

The party responsible for your personal data is **About Agency**, based in Mexico. Our address for notices and for any request about your data is **support@aboutagency.mx**.

## 2. The short version

- You need an account to save matches; guest mode keeps everything on your phone.
- We store your players, decks, matches, pods and stats on our servers so they sync and can be shared with your pod.
- **AI features are off** until you switch them on and agree on a consent screen. They run on **your own** Anthropic (Claude) and Deepgram accounts, with your own API keys. **Your keys never reach us.**
- **Match recording is off** in every match unless you turn it on for that match and confirm that everyone at the table agrees. **The audio goes from your phone straight to your Deepgram account. We never receive, hear or store audio.**
- The text of a recording is kept on our server only until your table has reviewed the recap, **at most 10 days**, then deleted. We keep the recap your table approved, which can include **short quotes** of players with an account who approved it.
- "Your turn" notifications are optional. We use a push token only to send them.
- No ads, no advertising or analytics SDKs, no selling of data.

## 3. Information we collect

### 3.1 Account information
- Email address.
- The display name you choose.
- An identifier from your sign-in provider (Clerk, Google Sign-In or Sign in with Apple), used to recognise your account.

### 3.2 Data you create in the App
- Player names, deck names, commanders and decklists.
- Match data: date, players and decks, life totals, poison counters, commander damage, turns, game events (for example life changes and eliminations), who eliminated whom and with what (the *Killed by* panel), winner and how the game ended.
- Pods (groups): names, members, invite codes.
- App preferences such as language, theme and default match settings.

### 3.3 Guest mode
If you use the App without signing in, your data stays **only on your phone**. We do not receive it. Deleting the App deletes it.

### 3.4 Live tables
If you play a live table game across phones, the table's state (player names, decks and cards in play, and the game actions) is relayed and held by our live-table service, hosted on Cloudflare, while the table is in use. The game is also saved to our database as a match record. The live-table service deletes its copy within 14 days after the table ends or goes idle.

### 3.5 Push notification tokens
If you turn on "your turn" notifications, your phone creates a **push token**, an identifier that lets us send notifications to this app on this phone. See section 7.

### 3.6 AI features and match recording (optional)
Only if you switch them on. See section 8 for exactly what is sent where.

### 3.7 What we do not collect
- We do not collect your location.
- We do not access your contacts, photos, camera or health data.
- **The microphone** is used only when you turn on *Record for AI recap* for a match (section 8). It is never used otherwise.
- We do not use advertising or analytics SDKs, and we do not track you across other companies' apps or websites.
- We do not send marketing emails or marketing notifications.

## 4. How we use information
- To sign you in and keep your account in sync across devices.
- To store and show your players, decks, matches and pods, and to share pod data with your pod members.
- To compute statistics from your matches.
- To run live tables between phones.
- To send the "your turn" notifications you asked for.
- If you use AI features: to store and show the AI recaps, explanations, roasts and stats reports your table makes, and to hold the text of a recording during review (section 8).
- To diagnose errors (our server logs record technical request data such as IP address, not the content of recordings).

We do not sell, rent or trade personal data, and we do not use it for advertising.

## 5. Features on by default and off by default

| Feature | New installs | What it means for your data |
|---|---|---|
| New player frames | **On** | Display only. No new data. |
| New stats | **On** | Statistics computed on our server from the match data you already store. No new data. |
| Killed by | **On** | In account matches, records which player or card eliminated a player, stored with the match (section 3.2). |
| AI features (and match recording) | **Off** | Nothing is sent to any AI service until you switch AI features on and agree on the consent screen. Recording is a further per-match choice. |
| "Your turn" notifications | **Off** | We ask for notification permission only when you turn them on. |

You can change each of these in Settings.

## 6. Service providers and services you connect

**Service providers** that process data for us, only as needed for their role:

| Service | Role | Data |
|---|---|---|
| Clerk | Sign-in | Email, sign-in identifier, session tokens |
| Neon | Database | Account and App data (section 3), AI recaps and the text of recordings during review (section 8) |
| Vercel | Backend API and website | Request data, including IP address in server logs |
| Cloudflare | Live tables and notification sending | Live table state; push tokens for the tables you join |
| Expo | App updates and notification delivery | Device and app version for updates; push token and notification text to deliver notifications |
| Apple Push Notification service / Google Firebase Cloud Messaging | Deliver notifications to your phone | Push token and notification text |
| Scryfall | Card data and pictures (public API) | Card names searched; no account data |
| Google Sign-In / Sign in with Apple | Optional sign-in | What the provider returns (email, name, identifier) |

**Services you connect yourself:** **Anthropic (Claude)** and **Deepgram** are not our service providers. You hold your own account with each and connect it with your own API key. Your phone sends data to them directly under **your** agreement with them (section 8.7).

## 7. Push notifications

If you turn on "your turn" notifications, the App asks for permission and gets a push token. Our live-table service (Cloudflare) keeps the token only for the tables you join, and sends each notification through Expo's push service to Apple or Google, which deliver it. A notification says only that it is your turn and at which table; it never contains recap text or anything said at the table. Tokens are deleted when the table ends, when you leave it, or when you sign out, and in any case 30 days after it was last used. Notifications are optional; the App works without them. Turn them off in Settings or in your phone's settings.

**Table invites.** If notifications are already allowed and "Table invites" is on, our server (database hosted by Neon) also keeps this phone's push token, the phone's language and that setting, linked to your account, so that when someone starts a table game with you we can tell you: the notification says only who started it. We never ask for notification permission for this on our own. The token is deleted when you sign out, turn "Table invites" off, or delete your account, and in any case 30 days after the App was last opened on that phone.

## 8. Optional AI features and match recording

### 8.1 Off unless you turn them on
AI features are **off** until you switch them on in Settings → Features and tap *Turn on AI features* on a consent screen that names Anthropic and Deepgram and says what each receives. Match recording is a further option inside AI features and is **off for every match** unless you turn it on for that match.

### 8.2 Your own accounts and keys
AI features run on **your own** Anthropic (Claude) and Deepgram accounts. You create those accounts and API keys with those companies and paste the keys into the App. Your keys are stored **only on your phone**, in its secure storage (Keychain on iPhone, Keystore-protected storage on Android), and are sent only to the company they belong to. **We never receive, store or see your keys.** Those companies charge you directly; we sell nothing for these features and never provide a key. When you connect a key, the App asks you to tick a box agreeing to that company's terms and our [Terms of Use](/terms), and to tap *Agree and connect*.

### 8.3 Recording and where the audio goes
When you turn on *Record for AI recap* for a match and confirm that everyone at the table agrees, your phone records the sound at the table — **everyone who speaks near the phone**, not only you — until the match ends or you pause or stop. A recording indicator stays on screen the whole time (and, on Android, a notification). While paused, nothing is recorded.

The audio is saved in small files in the App's private storage on your phone, excluded from device backups. When the match ends, your phone sends the files **directly to Deepgram** with your Deepgram key to turn speech into text. **The audio never passes through our servers; we never receive, hear or store it.** Each file is deleted from your phone as soon as Deepgram returns its text. If a match is cancelled or you choose *Stop and delete*, the files are deleted without being sent. If files are left over (for example after a crash or a dead battery), the App offers to transcribe or delete them the next time you open it, and **deletes them automatically 72 hours after they were recorded**.

### 8.4 What the AI receives
Your phone sends the text of the recording, the match log (life, poison and commander-damage changes, turns, eliminations), player and deck names, and card names from the decklists **directly to Anthropic's Claude** with your Claude key, to explain what happened and write a recap. The AI stats report sends your match statistics in the same way; the roast sends the recap. In a practice game against the computer with **Smart AI** switched on, your phone sends the computer's decklist (deck name, commander, card names and their published card text) the same way, so Claude can write the computer's game plan; the plan is kept only on your phone. AI output can be wrong; the App labels it as written by AI.

### 8.5 What we keep, and for how long
- **The text of the recording (transcript).** After Deepgram returns it, the App stores the full transcript (words, times and speaker labels such as "speaker 1") on **our server**, visible only to the players of that match, so the table can review the recap. **It is deleted as soon as the review is finished** — when the players have reviewed the recap and decided what to keep — **and in any case 10 days after the match.** We use transcripts and recaps only to show that match's recap to its players and pod — never to train AI, for analytics, or for any other purpose of ours.
- **The recap.** We keep the written recap, the explanation of each log entry (who or which card caused it), the speaker-to-player matching, and any roast. During review, any player of the match can hide any part for everyone at once. **When the recap is published, it keeps short quotes only of players with an account who approved it.** Everything said by anyone else — guests without an account, players who did not approve, anyone not matched to a player — is removed or reworded without quoting them. The recap is shared with your pod only after the review.
- **Recording times.** We keep when each recording segment started and ended and when consent was confirmed — never audio.
- **Stats reports** you create are kept with your account.

### 8.6 No voice profiles
Neither we nor the App create voice prints or voice profiles. Speaker labels exist only within one recording; the App matches them to players from what was said in the game (for example "I cast…"), and the player who recorded can correct the matching by hand. Labels are never used to recognise anyone in another match.

### 8.7 Anthropic and Deepgram
They handle the data under **your** agreements with them. As of 11 December 2026 their published terms say: Deepgram keeps audio and transcripts to improve its models **unless** the request opts out; **the App opts out on every request**, and Deepgram then does not store audio or transcripts after the response is returned (it keeps only request metadata and usage logs, without audio or text, for up to 90 days). Anthropic deletes API inputs and outputs within 30 days (longer if its safety systems flag them or the law requires) and does not train its models on API data. We re-check these terms before every App release that touches AI features; see deepgram.com/privacy and privacy.claude.com.

### 8.8 People at the table
Everyone at the table is heard, and their words go to the Deepgram and Claude accounts of the player who records. Before recording, the App asks that player to tell everyone at the table and to confirm that everyone agrees and is 16 or older. While recording, a red "Recording" notice stays on the screen in the middle of the table, and the first seconds show a larger notice with a link to this policy. **Do not record if anyone at the table is under 16**; if someone under 16 joins, tap *Stop and delete* and nothing from that match is kept. Anyone at the table can ask for recording to stop at any time. Anyone who was recorded — with or without an account — can ask us to delete what they said: players with an account can hide it in the App; anyone can write to support@aboutagency.mx, and we delete their lines from the transcript and the recap. If we learn that a child's words were recorded, we delete the whole transcript and recap of that match.

### 8.9 Turning it off
Switch off AI features in Settings at any time; that stops new recordings and analysis. *Remove* a key to disconnect that service. Turning AI features off does not undo what your phone already sent to Deepgram or Anthropic under your accounts; contact them for that.

### 8.10 Why we may use this data (legal bases)
- **You (the account holder):** we process your data to provide the App you signed up for and, for AI features, on the basis of the permission you give on the AI features consent screen. You can withdraw it at any time (8.9).
- **Other people at the table:** the player who records tells them, and the App shows a recording notice on the shared screen the whole time (8.8). For people in the EU and UK we rely on our legitimate interest, and theirs, in a recap of a game they chose to play at a recorded table, limited by the short retention, the removal of their quotes, and their right to object at any time. Under Mexican law they are informed through that notice and this policy and can object at any time. We never rely on this basis for a child's words.
- **Acceptance records:** when you agree to our Terms or connect a key, we store the date and the version you agreed to, to show that you agreed.

## 9. Retention and deletion

| What | Where | Deleted |
|---|---|---|
| Account, players, decks, matches, pods | Our server | When you delete your account (pod data shared with others: see below) |
| Audio | Your phone only | As soon as it is turned into text; on cancel or *Stop and delete*; automatically after 72 hours if left over; on sign-out; on account deletion; *Settings → Recorded audio → Delete all* |
| Transcript | Our server | When the review is finished, and at most 10 days after the match |
| Recap, explanations, quotes, roast | Our server | When the match is deleted or your account is deleted (personal matches); on request to support@aboutagency.mx |
| Stats reports | Our server | When you delete them or your account |
| API keys | Your phone only | When you tap *Remove*, sign out, or delete your account |
| Push token | Live-table service | When the table ends, you leave it, or you sign out; at most 30 days after last use |
| Push token for table invites | Our database (Neon) | When you sign out, turn table invites off, or delete your account; at most 30 days after the App was last opened on that phone |
| Live table copy | Live-table service | Within 14 days after the table ends or goes idle (the match record stays in our database) |
| Server logs | Vercel | Kept only for the short period Vercel retains logs; used only to fix errors |

**Delete your account** at any time in **Settings → Delete account**. This deletes your sign-in, players, decks, personal matches with their recaps and AI data, your stats reports, and, on that phone, your API keys and any recorded audio. You can also email support@aboutagency.mx from your account's address; we act within 30 days. Matches in a pod you shared stay visible to the other members, with your name replaced by "Former player", and any quotes of you removed from their recaps.

## 10. Your rights

Depending on where you live, you may have the right to access, correct or delete your personal data, to object to or limit its use, to take a copy, and to withdraw consent at any time (withdrawing does not affect what was done before). In Mexico these are your ARCO rights (access, rectification, cancellation and opposition). People at the table who have no account have the same rights over what they said. Send your request to **support@aboutagency.mx**, saying who you are and what you ask for. We answer **within 20 business days** of receiving it and, if we grant it, carry it out **within 15 business days** of our answer; each period may be extended once, for the same length, only when the circumstances justify it. Requests are free (you would pay only real copying or shipping costs, if any). In Mexico you can complain to the Secretaría Anticorrupción y Buen Gobierno; elsewhere, to your data protection authority.

## 11. Children

The App is not directed to children under 13, and we do not knowingly collect their personal data. **Do not record a match if anyone at the table is under 16.** If we learn that we hold a child's personal data — including a child's words in a transcript or recap — we delete it. Write to support@aboutagency.mx if you think this happened.

## 12. Security

We use HTTPS for all traffic, encrypted storage at rest (Neon), and authenticated API access. API keys are kept in your phone's secure storage. No system is perfectly secure.

## 13. International transfers

Our service providers (Clerk, Neon, Vercel, Cloudflare, Expo, Apple and Google) process data in the United States and possibly other countries. They act on our instructions as processors. Where the law of your country requires a safeguard for such transfers (for example the EU or UK), we rely on the safeguards these providers offer in their data processing terms, such as the European Commission's standard contractual clauses. Anthropic and Deepgram receive data from your phone under your own agreement with them, not as a transfer by us.

## 14. Changes

We will update the "Last updated" date when this policy changes. We announce material changes in the App before they take effect, and if a change affects how we use data you already gave us, we ask for your agreement in the App; you can instead stop using the feature or delete your account.

## 15. Contact

About Agency (Mexico) · support@aboutagency.mx (address for notices and requests)
See also: [Terms of Use](/terms) · [Content Rights & Attributions](/content-rights.html).

---

## ESPAÑOL

# Política de privacidad

MTG Sliver Tracker · Última actualización {{PUBLISHED}}

Esta Política de privacidad explica cómo **About Agency** ("nosotros") trata la información cuando usas la app móvil **MTG Sliver Tracker** (la "App"). También aplica a las páginas web de la App. Nuestros Términos de uso están en [/terms](/terms).

## 1. Quiénes somos

El responsable de tus datos personales es **About Agency**, con sede en México. Nuestro domicilio para notificaciones y para cualquier solicitud sobre tus datos es **support@aboutagency.mx**.

## 2. En resumen

- Necesitas una cuenta para guardar partidas; el modo invitado guarda todo en tu teléfono.
- Guardamos tus jugadores, mazos, partidas, grupos y estadísticas en nuestros servidores para sincronizarlos y compartirlos con tu grupo.
- **Las funciones de IA están desactivadas** hasta que las actives y aceptes en una pantalla de consentimiento. Usan **tus propias** cuentas de Anthropic (Claude) y Deepgram, con tus propias claves de API. **Tus claves nunca nos llegan.**
- **La grabación está desactivada** en cada partida salvo que la actives en esa partida y confirmes que todos en la mesa están de acuerdo. **El audio va de tu teléfono directamente a tu cuenta de Deepgram. Nunca recibimos, escuchamos ni guardamos audio.**
- El texto de una grabación se guarda en nuestro servidor solo hasta que tu mesa revisa el resumen, **como máximo 10 días**, y luego se borra. Guardamos el resumen que tu mesa aprobó, que puede incluir **citas breves** de jugadores con cuenta que lo aprobaron.
- Las notificaciones de "tu turno" son opcionales. Usamos un token push solo para enviarlas.
- Sin anuncios, sin SDK de publicidad ni de analítica, sin venta de datos.

## 3. Información que recopilamos

### 3.1 Datos de la cuenta
- Correo electrónico.
- El nombre que eliges.
- Un identificador de tu proveedor de inicio de sesión (Clerk, Google o Apple), para reconocer tu cuenta.

### 3.2 Datos que creas en la App
- Nombres de jugadores, nombres de mazos, comandantes y listas de mazos.
- Datos de partidas: fecha, jugadores y mazos, vidas, contadores de veneno, daño de comandante, turnos, eventos (por ejemplo cambios de vida y eliminaciones), quién eliminó a quién y con qué (el panel *Eliminado por*), ganador y cómo terminó la partida.
- Grupos: nombres, miembros y códigos de invitación.
- Preferencias como idioma, tema y ajustes de partida.

### 3.3 Modo invitado
Si usas la App sin iniciar sesión, tus datos se quedan **solo en tu teléfono**. No los recibimos. Borrar la App los borra.

### 3.4 Mesas en vivo
Si juegas una partida de mesa en vivo entre teléfonos, el estado de la mesa (nombres de jugadores, mazos y cartas en juego, y las acciones de la partida) pasa por nuestro servicio de mesas en vivo, alojado en Cloudflare, y se guarda ahí mientras la mesa está en uso. La partida también se guarda en nuestra base de datos como registro de partida. El servicio de mesas en vivo borra su copia en un plazo de 14 días después de que la mesa termina o queda inactiva.

### 3.5 Tokens de notificaciones push
Si activas las notificaciones de "tu turno", tu teléfono crea un **token push**, un identificador que nos permite enviar notificaciones a esta app en este teléfono. Ver sección 7.

### 3.6 Funciones de IA y grabación de partidas (opcionales)
Solo si las activas. La sección 8 explica exactamente qué se envía y a dónde.

### 3.7 Lo que no recopilamos
- No recopilamos tu ubicación.
- No accedemos a tus contactos, fotos, cámara ni datos de salud.
- **El micrófono** se usa solo cuando activas *Grabar para el resumen con IA* en una partida (sección 8). Nunca en otro caso.
- No usamos SDK de publicidad ni de analítica, y no te rastreamos en apps o sitios de otras empresas.
- No enviamos correos ni notificaciones de marketing.

## 4. Para qué usamos la información
- Para iniciar tu sesión y sincronizar tu cuenta entre dispositivos.
- Para guardar y mostrar tus jugadores, mazos, partidas y grupos, y compartir los datos del grupo con sus miembros.
- Para calcular estadísticas de tus partidas.
- Para jugar mesas en vivo entre teléfonos.
- Para enviar las notificaciones de "tu turno" que pediste.
- Si usas funciones de IA: para guardar y mostrar los resúmenes, explicaciones, roasts e informes de estadísticas que genera tu mesa, y para conservar el texto de una grabación durante la revisión (sección 8).
- Para diagnosticar errores (los registros del servidor guardan datos técnicos de las solicitudes, como la dirección IP, no el contenido de las grabaciones).

No vendemos, rentamos ni intercambiamos datos personales, y no los usamos para publicidad.

## 5. Funciones activadas y desactivadas por defecto

| Función | Instalaciones nuevas | Qué significa para tus datos |
|---|---|---|
| Nuevos marcos de jugador | **Activada** | Solo visual. Ningún dato nuevo. |
| Nuevas estadísticas | **Activada** | Estadísticas calculadas en nuestro servidor con los datos de partidas que ya guardas. Ningún dato nuevo. |
| Eliminado por | **Activada** | En partidas con cuenta, registra qué jugador o carta eliminó a un jugador, guardado con la partida (sección 3.2). |
| Funciones de IA (y grabación) | **Desactivada** | Nada se envía a ningún servicio de IA hasta que actives las funciones de IA y aceptes en la pantalla de consentimiento. Grabar es una decisión adicional en cada partida. |
| Notificaciones de "tu turno" | **Desactivada** | Pedimos permiso de notificaciones solo cuando las activas. |

Puedes cambiar cada una en Ajustes.

## 6. Proveedores de servicios y servicios que conectas tú

**Proveedores** que tratan datos por nuestra cuenta, solo lo necesario para su función:

| Servicio | Función | Datos |
|---|---|---|
| Clerk | Inicio de sesión | Correo, identificador de inicio de sesión, tokens de sesión |
| Neon | Base de datos | Datos de cuenta y de la App (sección 3), resúmenes de IA y el texto de las grabaciones durante la revisión (sección 8) |
| Vercel | API y sitio web | Datos de las solicitudes, incluida la dirección IP en los registros |
| Cloudflare | Mesas en vivo y envío de notificaciones | Estado de las mesas en vivo; tokens push de las mesas a las que te unes |
| Expo | Actualizaciones de la App y entrega de notificaciones | Versión del dispositivo y de la app para actualizaciones; token push y texto de la notificación para entregarla |
| Apple Push Notification service / Google Firebase Cloud Messaging | Entregan notificaciones a tu teléfono | Token push y texto de la notificación |
| Scryfall | Datos e imágenes de cartas (API pública) | Nombres de cartas buscadas; ningún dato de cuenta |
| Google / Apple (inicio de sesión) | Inicio de sesión opcional | Lo que devuelva el proveedor (correo, nombre, identificador) |

**Servicios que conectas tú:** **Anthropic (Claude)** y **Deepgram** no son proveedores nuestros. Tienes tu propia cuenta en cada uno y la conectas con tu propia clave de API. Tu teléfono les envía datos directamente según **tu** acuerdo con ellos (sección 8.7).

## 7. Notificaciones push

Si activas las notificaciones de "tu turno", la App pide permiso y obtiene un token push. Nuestro servicio de mesas en vivo (Cloudflare) guarda el token solo para las mesas a las que te unes y envía cada aviso a través del servicio push de Expo a Apple o Google, que lo entregan. Un aviso solo dice que es tu turno y en qué mesa; nunca incluye texto de resúmenes ni nada de lo dicho en la mesa. Los tokens se borran cuando la mesa termina, cuando sales de ella o cuando cierras sesión, y en todo caso 30 días después de su último uso. Las notificaciones son opcionales; la App funciona sin ellas. Desactívalas en Ajustes o en los ajustes del teléfono.

**Invitaciones a mesas.** Si las notificaciones ya están permitidas y "Invitaciones a mesas" está activado, nuestro servidor (base de datos alojada en Neon) también guarda el token push de este teléfono, su idioma y ese ajuste, vinculados a tu cuenta, para avisarte cuando alguien empieza una mesa contigo: el aviso solo dice quién la empezó. Nunca pedimos permiso de notificaciones para esto por nuestra cuenta. El token se borra cuando cierras sesión, desactivas "Invitaciones a mesas" o eliminas tu cuenta, y en todo caso 30 días después de la última vez que se abrió la App en ese teléfono.

## 8. Funciones de IA opcionales y grabación de partidas

### 8.1 Desactivadas salvo que las actives
Las funciones de IA están **desactivadas** hasta que las actives en Ajustes → Funciones y toques *Activar funciones de IA* en una pantalla de consentimiento que nombra a Anthropic y Deepgram y dice qué recibe cada una. Grabar la partida es una opción adicional dentro de las funciones de IA y está **desactivada en cada partida** salvo que la actives en esa partida.

### 8.2 Tus propias cuentas y claves
Las funciones de IA usan **tus propias** cuentas de Anthropic (Claude) y Deepgram. Tú creas esas cuentas y sus claves de API con esas empresas y pegas las claves en la App. Tus claves se guardan **solo en tu teléfono**, en su almacenamiento seguro (Llavero en iPhone, almacenamiento protegido por Keystore en Android), y solo se envían a la empresa a la que pertenecen. **Nunca recibimos, guardamos ni vemos tus claves.** Esas empresas te cobran directamente; nosotros no vendemos nada por estas funciones y nunca proporcionamos una clave. Al conectar una clave, la App te pide marcar una casilla aceptando los términos de esa empresa y nuestros [Términos de uso](/terms), y tocar *Aceptar y conectar*.

### 8.3 La grabación y a dónde va el audio
Cuando activas *Grabar para el resumen con IA* en una partida y confirmas que todos en la mesa están de acuerdo, tu teléfono graba el sonido de la mesa —**a todas las personas que hablen cerca del teléfono**, no solo a ti— hasta que la partida termina o pausas o detienes la grabación. Un indicador de grabación permanece en pantalla todo el tiempo (y, en Android, una notificación). En pausa no se graba nada.

El audio se guarda en archivos pequeños en el almacenamiento privado de la App en tu teléfono, excluido de las copias de seguridad. Al terminar la partida, tu teléfono envía los archivos **directamente a Deepgram** con tu clave de Deepgram para convertir la voz en texto. **El audio nunca pasa por nuestros servidores; nunca lo recibimos, escuchamos ni guardamos.** Cada archivo se borra de tu teléfono en cuanto Deepgram devuelve su texto. Si la partida se cancela o eliges *Detener y borrar*, los archivos se borran sin enviarse. Si quedan archivos pendientes (por ejemplo tras un cierre inesperado o batería agotada), la App ofrece transcribirlos o borrarlos la próxima vez que la abras, y **los borra automáticamente 72 horas después de grabarlos**.

### 8.4 Qué recibe la IA
Tu teléfono envía el texto de la grabación, el registro de la partida (cambios de vida, veneno y daño de comandante, turnos, eliminaciones), los nombres de jugadores y mazos, y los nombres de cartas de las listas **directamente a Claude de Anthropic** con tu clave de Claude, para explicar lo que pasó y escribir un resumen. El informe de estadísticas con IA envía tus estadísticas de la misma forma; el roast envía el resumen. En una partida de práctica contra la computadora con **IA inteligente** activada, tu teléfono envía la lista del mazo de la computadora (nombre del mazo, comandante, nombres de cartas y su texto publicado) de la misma forma, para que Claude escriba el plan de juego de la computadora; el plan se guarda solo en tu teléfono. Lo que escribe la IA puede contener errores; la App lo marca como escrito por IA.

### 8.5 Qué guardamos y cuánto tiempo
- **El texto de la grabación (transcripción).** Cuando Deepgram la devuelve, la App guarda la transcripción completa (palabras, tiempos y etiquetas de hablante como "hablante 1") en **nuestro servidor**, visible solo para los jugadores de esa partida, para que la mesa pueda revisar el resumen. **Se borra en cuanto termina la revisión** —cuando los jugadores revisaron el resumen y decidieron qué conservar— **y en todo caso 10 días después de la partida.** Usamos transcripciones y resúmenes solo para mostrar el resumen de esa partida a sus jugadores y su grupo; nunca para entrenar IA, para analítica ni para ningún otro fin propio.
- **El resumen.** Guardamos el resumen escrito, la explicación de cada entrada del registro (quién o qué carta la causó), la relación entre hablantes y jugadores, y cualquier roast. Durante la revisión, cualquier jugador de la partida puede ocultar cualquier parte para todos al instante. **Al publicarse, el resumen solo conserva citas breves de jugadores con cuenta que lo aprobaron.** Todo lo dicho por cualquier otra persona —invitados sin cuenta, jugadores que no aprobaron, cualquiera no relacionado con un jugador— se quita o se reescribe sin citarla. El resumen se comparte con tu grupo solo después de la revisión.
- **Horarios de grabación.** Guardamos cuándo empezó y terminó cada tramo de grabación y cuándo se confirmó el consentimiento; nunca audio.
- **Los informes de estadísticas** que creas se guardan con tu cuenta.

### 8.6 Sin perfiles de voz
Ni nosotros ni la App creamos huellas ni perfiles de voz. Las etiquetas de hablante existen solo dentro de una grabación; la App las relaciona con los jugadores según lo dicho en la partida (por ejemplo "lanzo…"), y quien grabó puede corregirlo a mano. Las etiquetas nunca se usan para reconocer a nadie en otra partida.

### 8.7 Anthropic y Deepgram
Tratan los datos según **tus** acuerdos con ellas. Al 11 de diciembre de 2026 sus términos publicados dicen: Deepgram conserva audio y transcripciones para mejorar sus modelos **salvo** que la solicitud lo excluya; **la App lo excluye en cada solicitud**, y entonces Deepgram no guarda audio ni transcripciones después de devolver la respuesta (solo conserva metadatos de la solicitud y registros de uso, sin audio ni texto, hasta 90 días). Anthropic borra las entradas y salidas de la API en un plazo de 30 días (más si sus sistemas de seguridad las marcan o la ley lo exige) y no entrena sus modelos con datos de la API. Revisamos estos términos antes de cada versión de la App que cambie funciones de IA; consulta deepgram.com/privacy y privacy.claude.com.

### 8.8 Las personas de la mesa
Se escucha a todos en la mesa, y sus palabras van a las cuentas de Deepgram y Claude de quien graba. Antes de grabar, la App pide a esa persona avisar a todos en la mesa y confirmar que todos están de acuerdo y tienen 16 años o más. Mientras se graba, un aviso rojo de "Grabando" se mantiene en la pantalla en el centro de la mesa, y los primeros segundos muestran un aviso más grande con un enlace a esta política. **No grabes si alguien en la mesa tiene menos de 16 años**; si se suma alguien menor de 16, toca *Detener y borrar* y no se conserva nada de esa partida. Cualquiera en la mesa puede pedir que se detenga la grabación en cualquier momento. Cualquier persona grabada —con o sin cuenta— puede pedirnos que borremos lo que dijo: quien tiene cuenta puede ocultarlo en la App; cualquiera puede escribir a support@aboutagency.mx y borramos sus frases de la transcripción y del resumen. Si sabemos que se grabaron palabras de un menor, borramos toda la transcripción y el resumen de esa partida.

### 8.9 Desactivar
Desactiva las funciones de IA en Ajustes cuando quieras; eso detiene nuevas grabaciones y análisis. *Quita* una clave para desconectar ese servicio. Desactivar no deshace lo que tu teléfono ya envió a Deepgram o Anthropic con tus cuentas; para eso, contáctalas.

### 8.10 Por qué podemos usar estos datos (bases legales)
- **Tú (titular de la cuenta):** tratamos tus datos para prestarte la App en la que te registraste y, en las funciones de IA, con el permiso que das en la pantalla de consentimiento. Puedes retirarlo en cualquier momento (8.9).
- **Otras personas en la mesa:** quien graba les avisa, y la App muestra un aviso de grabación en la pantalla compartida todo el tiempo (8.8). Para personas en la UE y el Reino Unido nos basamos en nuestro interés legítimo, y el suyo, en el resumen de una partida que eligieron jugar en una mesa grabada, limitado por la conservación breve, la eliminación de sus citas y su derecho a oponerse en cualquier momento. Conforme a la ley mexicana se les informa mediante ese aviso y esta política, y pueden oponerse en cualquier momento. Nunca usamos esta base para las palabras de un menor.
- **Registro de aceptación:** cuando aceptas nuestros Términos o conectas una clave, guardamos la fecha y la versión que aceptaste, para poder demostrarlo.

## 9. Conservación y borrado

| Qué | Dónde | Se borra |
|---|---|---|
| Cuenta, jugadores, mazos, partidas, grupos | Nuestro servidor | Al eliminar tu cuenta (datos de grupo compartidos: ver abajo) |
| Audio | Solo tu teléfono | En cuanto se convierte en texto; al cancelar o *Detener y borrar*; automáticamente a las 72 horas si quedó pendiente; al cerrar sesión; al eliminar la cuenta; *Ajustes → Audio grabado → Borrar todo* |
| Transcripción | Nuestro servidor | Al terminar la revisión, y como máximo 10 días después de la partida |
| Resumen, explicaciones, citas, roast | Nuestro servidor | Al borrar la partida o tu cuenta (partidas personales); a petición en support@aboutagency.mx |
| Informes de estadísticas | Nuestro servidor | Al borrarlos o al eliminar tu cuenta |
| Claves de API | Solo tu teléfono | Al tocar *Quitar*, cerrar sesión o eliminar tu cuenta |
| Token push | Servicio de mesas en vivo | Cuando la mesa termina, sales de ella o cierras sesión; como máximo 30 días después de su último uso |
| Token push para invitaciones a mesas | Nuestra base de datos (Neon) | Cuando cierras sesión, desactivas las invitaciones o eliminas tu cuenta; como máximo 30 días después de la última vez que se abrió la App en ese teléfono |
| Copia de la mesa en vivo | Servicio de mesas en vivo | En un plazo de 14 días después de que la mesa termina o queda inactiva (el registro de la partida sigue en nuestra base de datos) |
| Registros del servidor | Vercel | Solo el breve periodo en que Vercel conserva registros; se usan solo para corregir errores |

**Elimina tu cuenta** cuando quieras en **Ajustes → Eliminar cuenta**. Se borran tu inicio de sesión, jugadores, mazos, partidas personales con sus resúmenes y datos de IA, tus informes de estadísticas y, en ese teléfono, tus claves de API y cualquier audio grabado. También puedes escribir a support@aboutagency.mx desde el correo de tu cuenta; lo atendemos en 30 días. Las partidas de un grupo que compartiste siguen visibles para los demás miembros, con tu nombre cambiado por "Jugador anterior", y se quitan de sus resúmenes las citas tuyas.

## 10. Tus derechos

Según donde vivas, puedes tener derecho a acceder, rectificar o cancelar tus datos personales, oponerte a su uso o limitarlo, obtener una copia y retirar tu consentimiento en cualquier momento (retirarlo no afecta lo hecho antes). En México son tus derechos ARCO (acceso, rectificación, cancelación y oposición). Las personas de la mesa sin cuenta tienen los mismos derechos sobre lo que dijeron. Envía tu solicitud a **support@aboutagency.mx**, indicando quién eres y qué pides. Respondemos **en un plazo máximo de 20 días hábiles** desde que la recibimos y, si procede, la hacemos efectiva **dentro de los 15 días hábiles** siguientes a nuestra respuesta; cada plazo puede ampliarse una sola vez por un periodo igual, solo si las circunstancias lo justifican. Las solicitudes son gratuitas (solo pagarías, en su caso, gastos reales de reproducción o envío). En México puedes acudir a la Secretaría Anticorrupción y Buen Gobierno; en otros países, a tu autoridad de protección de datos.

## 11. Menores

La App no está dirigida a menores de 13 años y no recopilamos a sabiendas sus datos personales. **No grabes una partida si alguien en la mesa tiene menos de 16 años.** Si sabemos que tenemos datos personales de un menor —incluidas sus palabras en una transcripción o un resumen— los borramos. Escribe a support@aboutagency.mx si crees que ocurrió.

## 12. Seguridad

Usamos HTTPS en todo el tráfico, almacenamiento cifrado (Neon) y acceso autenticado a la API. Las claves de API se guardan en el almacenamiento seguro de tu teléfono. Ningún sistema es perfectamente seguro.

## 13. Transferencias internacionales

Nuestros proveedores (Clerk, Neon, Vercel, Cloudflare, Expo, Apple y Google) tratan datos en Estados Unidos y posiblemente en otros países. Actúan siguiendo nuestras instrucciones, como encargados. Cuando la ley de tu país exige una garantía para estas transferencias (por ejemplo en la UE o el Reino Unido), nos apoyamos en las que ofrecen estos proveedores en sus términos de tratamiento de datos, como las cláusulas contractuales tipo de la Comisión Europea. Anthropic y Deepgram reciben datos desde tu teléfono según tu propio acuerdo con ellas, no como una transferencia nuestra.

## 14. Cambios

Actualizaremos la fecha de "Última actualización" cuando cambie esta política. Avisaremos en la App de los cambios importantes antes de que apliquen y, si un cambio afecta cómo usamos datos que ya nos diste, te pediremos tu acuerdo en la App; si no, puedes dejar de usar la función o eliminar tu cuenta.

## 15. Contacto

About Agency (México) · support@aboutagency.mx (domicilio para notificaciones y solicitudes)
Ver también: [Términos de uso](/terms) · [Derechos de contenido y atribuciones](/content-rights.html).

---

## How the open points were settled (internal, not public text)

Research read 2026-12-11. Each point was a lawyer flag; it is now written into the text as a decision following the strictest rule found. Nothing here was reviewed by a lawyer.

| Point | Decision in the text | Basis (read 2026-12-11) |
|---|---|---|
| Legal basis for other people's words (transcript, quotes) | EU/UK: legitimate interests for non-account people, with the user telling the table and a recording notice on the shared screen, 10-day transcript, their quotes removed at publish, objection any time; consent (the AI consent screen) for the account holder. Mexico: informed through that notice + this policy, objection any time. Published recaps quote only account players who approved. | GDPR Art. 6(1)(f), 7(1), 14 — https://gdpr-info.eu/art-6-gdpr/ , /art-7-gdpr/ , /art-14-gdpr/ ; EDPB Guidelines 05/2020 paras 77, 107, 123 — https://www.edpb.europa.eu/system/files/documents/files/file1/edpb_guidelines_202005_consent_en.pdf ; EDPB Guidelines 02/2021 (non-registered users must be informed) — https://www.edpb.europa.eu/system/files/2021-07/edpb_guidelines_202102_on_vva_v2.0_adopted_en.pdf ; LFPDPPP arts. 7, 9, 17 — https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf |
| Why not consent for guests | The tap is the account user's act; the controller must be able to prove each person's consent and cannot switch basis later, so consent is not named for them. | EDPB 05/2020 paras 107, 123 |
| Children | No recording if anyone at the table is under 16 (strictest EU digital-consent age; covers COPPA's under-13); delete a child's data on knowledge; never use legitimate interests for a child. | GDPR Art. 6(1)(f), 8; COPPA 16 CFR 312.2 (audio with a child's voice is personal information), FTC COPPA FAQ H.6 (delete or get parental consent) — https://www.law.cornell.edu/cfr/text/16/312.2 , https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions |
| ARCO deadline | 20 business days to answer, 15 to carry out, each extendable once; free. | LFPDPPP art. 31, art. 2 fr. VIII ("Días: Días hábiles"), art. 34 |
| International transfers | Providers named; processors; providers' safeguards (e.g. SCCs) where required; Anthropic/Deepgram are the user's own transfers. | GDPR Ch. V; LFPDPPP art. 35 (processors exempt from the transfer clause) |
| Voice profiles / biometrics | No templates, labels per recording only, never enable voice-ID features. Not biometric data under GDPR; far from the BIPA cases. | GDPR Art. 4(14), Recital 51; EDPB 02/2021 paras 31, 127–131; Delgado v. Meta, N.D. Cal. order of 2026-06-25 — https://www.courthousenews.com/wp-content/uploads/2026/06/delgado-v-meta-unsealed-summary-judgment-order.pdf |
| Provider terms quoted in 8.7 | Re-checked before every release that touches AI features. | Deepgram Trust & Security — https://developers.deepgram.com/trust-security/ ; Anthropic — https://privacy.claude.com/en/articles/7996866 |
| Changes to the policy | Announce before they apply; ask agreement in the App for changes that affect data already given. | LFPC art. 90 fr. I (unilateral modification clauses void) — https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPC.pdf |
| Simplified notice at the point of recording | The AI consent screen, the "Record this match?" popup and the on-screen recording notice act as the short notice and link to this policy. | LFPDPPP art. 16 fr. II |
| Retention choices (push token 30 days, live-table copy 14 days, Vercel logs) | Kept as chosen earlier: no law read sets a number; these are short and match the code's 14-day idle timeout. | `table-server/src/table.ts` `IDLE_MS` |

### Check against the shipped build
Statements that depend on how the recorder and transcript are built: audio deleted as soon as transcribed and after 72 h (8.3, 9); transcript deleted when the review finishes or at 10 days (8.5, 9); quotes of non-approving speakers removed at publish (8.5); deletion of a person's lines on request (8.8); deletion of a child's match transcript and recap (8.8, 11); quotes of a deleted user removed from pod recaps (9); live-table copy deleted within 14 days (3.4, 9); push token limits (7, 9); acceptance records (8.10).

**Internal note (not public text):** Mexico's LFPDPPP (DOF 2025-03-20) asks the *aviso de privacidad* to state the responsible party's identity and domicile (arts. 14–15, https://www.diputados.gob.mx/LeyesBiblio/ref/lfpdppp.htm, read 2026-12-11). Adding a registered name and street address later is a known improvement and the only item left for Gabo. It does not block the stores: the live policy has been accepted in this form since April 2026.

Related: LFPC art. 76 bis fr. III also asks online providers to give a physical address and phone number for complaints; the same improvement (registered name, address) would cover it.
