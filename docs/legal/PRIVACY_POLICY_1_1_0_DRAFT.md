# Privacy Policy — MTG Sliver Tracker, build 1.1.0 (complete replacement draft, EN + ES)

> **DRAFT — NOT LEGAL ADVICE.** Written 2026-12-11 by an AI assistant from the code, the M2 design and Gabo's decisions of 2026-12-11 (`docs/planning/M2/PRIVACY_REQUIREMENTS.md` §5). A lawyer must review it before it is published, especially every point marked ⚖️.
>
> **Replaces** the live policy at https://mctracker-about-agency.vercel.app/privacy (source `public/privacy.html`, last updated 2026-04-22), which says the app never uses the microphone and never sends push notifications. Publish this as `public/privacy.html` (same URL) **before** 1.1.0 is submitted, and announce it in-app on first launch of 1.1.0 (the current policy promises that, §9).
>
> **Describes the finished 1.1.0 feature.** 1.1.0 is not submitted until the recorder and transcript are built. Points marked 🔧 depend on how they end up being built; check each one against the shipped build before publishing.
>
> `[[ ]]` = a fact only Gabo can fill in (legal name, address, publication date). Where a choice was open and Gabo was away, I picked the recommended option; each one is listed with its reason in the "Choices made in this draft" table at the end. 🟨 marks those spots in the text. Law research and sources behind this text: `docs/legal/RECORDING_PRIVACY_ADDENDUM.md` §0.

---

## ENGLISH

# Privacy Policy

MTG Sliver Tracker · Last updated [[date of publication]]

This Privacy Policy explains how **About Agency** ("we", "us") handles information when you use the **MTG Sliver Tracker** mobile app (the "App"). It also applies to our website pages for the App. Our Terms of Use are at [/terms](/terms).

## 1. Who we are

The party responsible for your personal data is **About Agency**, [[legal name, address, country]] ⚖️. Contact: **support@aboutagency.mx**.

## 2. The short version

- You need an account to save matches; guest mode keeps everything on your phone.
- We store your players, decks, matches, pods and stats on our servers so they sync and can be shared with your pod.
- **AI features are off** until you switch them on and agree on a consent screen. They run on **your own** Anthropic (Claude) and Deepgram accounts, with your own API keys. **Your keys never reach us.**
- **Match recording is off** in every match unless you turn it on for that match and confirm that everyone at the table agrees. **The audio goes from your phone straight to your Deepgram account. We never receive, hear or store audio.**
- The text of a recording is kept on our server only until your table has reviewed the recap, **at most 10 days**, then deleted. We keep the recap your table approved, which can include **short quotes** of what was said.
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
If you play a live table game across phones, the table's state (player names, decks and cards in play, and the game actions) is relayed and held by our live-table service, hosted on Cloudflare, while the table is in use. The game is also saved to our database as a match record. The live-table service deletes its copy within 14 days after the table ends or goes idle. 🟨🔧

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

If you turn on "your turn" notifications, the App asks for permission and gets a push token. Our live-table service (Cloudflare) keeps the token only for the tables you join, and sends each notification through Expo's push service to Apple or Google, which deliver it. A notification says only that it is your turn and at which table; it never contains recap text or anything said at the table. Tokens are deleted when the table ends, when you leave it, or when you sign out, and in any case 30 days after it was last used. 🟨🔧 Notifications are optional; the App works without them. Turn them off in Settings or in your phone's settings.

## 8. Optional AI features and match recording

### 8.1 Off unless you turn them on
AI features are **off** until you switch them on in Settings → Features and tap *Turn on AI features* on a consent screen that names Anthropic and Deepgram and says what each receives. Match recording is a further option inside AI features and is **off for every match** unless you turn it on for that match.

### 8.2 Your own accounts and keys
AI features run on **your own** Anthropic (Claude) and Deepgram accounts. You create those accounts and API keys with those companies and paste the keys into the App. Your keys are stored **only on your phone**, in its secure storage (Keychain on iPhone, Keystore-protected storage on Android), and are sent only to the company they belong to. **We never receive, store or see your keys.** Those companies charge you directly; we sell nothing for these features and never provide a key. By connecting a key you accept that company's terms for your use of it and our [Terms of Use](/terms).

### 8.3 Recording and where the audio goes
When you turn on *Record for AI recap* for a match and confirm that everyone at the table agrees, your phone records the sound at the table — **everyone who speaks near the phone**, not only you — until the match ends or you pause or stop. A recording indicator stays on screen the whole time (and, on Android, a notification). While paused, nothing is recorded.

The audio is saved in small files in the App's private storage on your phone, excluded from device backups. When the match ends, your phone sends the files **directly to Deepgram** with your Deepgram key to turn speech into text. **The audio never passes through our servers; we never receive, hear or store it.** Each file is deleted from your phone as soon as Deepgram returns its text. If a match is cancelled or you choose *Stop and delete*, the files are deleted without being sent. If files are left over (for example after a crash or a dead battery), the App offers to transcribe or delete them the next time you open it, and **deletes them automatically 72 hours after they were recorded**. 🔧

### 8.4 What the AI receives
Your phone sends the text of the recording, the match log (life, poison and commander-damage changes, turns, eliminations), player and deck names, and card names from the decklists **directly to Anthropic's Claude** with your Claude key, to explain what happened and write a recap. The AI stats report sends your match statistics in the same way; the roast sends the recap. AI output can be wrong; the App labels it as written by AI.

### 8.5 What we keep, and for how long
- **The text of the recording (transcript).** After Deepgram returns it, the App stores the full transcript (words, times and speaker labels such as "speaker 1") on **our server**, visible only to the players of that match, so the table can review the recap. **It is deleted as soon as the review is finished** — when the players have reviewed the recap and decided what to keep — **and in any case 10 days after the match.** 🔧
- **The recap.** We keep the written recap, the explanation of each log entry (who or which card caused it), the speaker-to-player matching, and any roast. **These can include short quotes of what was said at the table**, used as evidence for an explanation. During review, any player of the match can hide any part, including a quote, for everyone at once. The recap is shared with your pod only after the review.
- **Recording times.** We keep when each recording segment started and ended and when consent was confirmed — never audio.
- **Stats reports** you create are kept with your account.

### 8.6 No voice profiles
Neither we nor the App create voice prints or voice profiles. Speaker labels exist only within one recording; the App matches them to players from what was said in the game (for example "I cast…"), and the player who recorded can correct the matching by hand. Labels are never used to recognise anyone in another match.

### 8.7 Anthropic and Deepgram
They handle the data under **your** agreements with them. As of 11 December 2026 their published terms say: Deepgram keeps audio and transcripts to improve its models **unless** the request opts out; **the App opts out on every request**, and Deepgram then keeps them only as long as needed to process the request. Anthropic deletes API inputs and outputs within 30 days (longer if its safety systems flag them or the law requires) and does not train its models on API data. Their terms can change; see deepgram.com/privacy and privacy.claude.com. ⚖️

### 8.8 People at the table
Everyone at the table is heard, and their words go to the Deepgram and Claude accounts of the player who records. That player must tell everyone and get their agreement first, pause or stop if anyone asks, and not record a child under 13 without a parent's or guardian's agreement. In many places recording a private conversation needs everyone's consent. Anyone who was recorded and wants a part of a recap removed can hide it in the App (if they have an account) or write to support@aboutagency.mx. ⚖️

### 8.9 Turning it off
Switch off AI features in Settings at any time; that stops new recordings and analysis. *Remove* a key to disconnect that service. Turning AI features off does not undo what your phone already sent to Deepgram or Anthropic under your accounts; contact them for that.

## 9. Retention and deletion

| What | Where | Deleted |
|---|---|---|
| Account, players, decks, matches, pods | Our server | When you delete your account (pod data shared with others: see below) |
| Audio | Your phone only | As soon as it is turned into text; on cancel or *Stop and delete*; automatically after 72 hours if left over; on sign-out; on account deletion; *Settings → Recorded audio → Delete all* 🔧 |
| Transcript | Our server | When the review is finished, and at most 10 days after the match 🔧 |
| Recap, explanations, quotes, roast | Our server | When the match is deleted or your account is deleted (personal matches); on request to support@aboutagency.mx |
| Stats reports | Our server | When you delete them or your account |
| API keys | Your phone only | When you tap *Remove*, sign out, or delete your account |
| Push token | Live-table service | When the table ends, you leave it, or you sign out; at most 30 days after last use 🟨 |
| Live table copy | Live-table service | Within 14 days after the table ends or goes idle (the match record stays in our database) 🟨🔧 |
| Server logs | Vercel | Kept only for the short period Vercel retains logs; used only to fix errors 🟨 |

**Delete your account** at any time in **Settings → Delete account**. This deletes your sign-in, players, decks, personal matches with their recaps and AI data, your stats reports, and, on that phone, your API keys and any recorded audio. You can also email support@aboutagency.mx from your account's address; we act within 30 days. Matches in a pod you shared stay visible to the other members, with your name replaced by "Former player", and quotes the recaps attribute to you removed. 🟨⚖️🔧

## 10. Your rights

Depending on where you live, you may have the right to access, correct or delete your personal data, to object to or limit its use, to take a copy, and to withdraw consent at any time (withdrawing does not affect what was done before). In Mexico these are your ARCO rights (access, rectification, cancellation and opposition). Email **support@aboutagency.mx** with your request; we answer within 20 business days. 🟨⚖️ You may also complain to your data protection authority.

## 11. Children

The App is not directed to children under 13, and we do not knowingly collect their personal data. Do not record a match when a child under 13 is at the table unless their parent or guardian agrees. If you believe a child's data reached us, write to support@aboutagency.mx and we will delete it. ⚖️

## 12. Security

We use HTTPS for all traffic, encrypted storage at rest (Neon), and authenticated API access. API keys are kept in your phone's secure storage. No system is perfectly secure.

## 13. International transfers

Our providers may store data outside your country (for example in the United States or the European Union). We use only providers that protect the data under their own security and privacy terms, and, where the law requires, we rely on the transfer safeguards they offer (such as standard contractual clauses). 🟨⚖️

## 14. Changes

We will update the "Last updated" date when this policy changes and announce material changes in the App.

## 15. Contact

About Agency · [[address]] · support@aboutagency.mx
See also: [Terms of Use](/terms) · [Content Rights & Attributions](/content-rights.html).

---

## ESPAÑOL

# Política de privacidad

MTG Sliver Tracker · Última actualización [[fecha de publicación]]

Esta Política de privacidad explica cómo **About Agency** ("nosotros") trata la información cuando usas la app móvil **MTG Sliver Tracker** (la "App"). También aplica a las páginas web de la App. Nuestros Términos de uso están en [/terms](/terms).

## 1. Quiénes somos

El responsable de tus datos personales es **About Agency**, [[razón social, domicilio, país]] ⚖️. Contacto: **support@aboutagency.mx**.

## 2. En resumen

- Necesitas una cuenta para guardar partidas; el modo invitado guarda todo en tu teléfono.
- Guardamos tus jugadores, mazos, partidas, grupos y estadísticas en nuestros servidores para sincronizarlos y compartirlos con tu grupo.
- **Las funciones de IA están desactivadas** hasta que las actives y aceptes en una pantalla de consentimiento. Usan **tus propias** cuentas de Anthropic (Claude) y Deepgram, con tus propias claves de API. **Tus claves nunca nos llegan.**
- **La grabación está desactivada** en cada partida salvo que la actives en esa partida y confirmes que todos en la mesa están de acuerdo. **El audio va de tu teléfono directamente a tu cuenta de Deepgram. Nunca recibimos, escuchamos ni guardamos audio.**
- El texto de una grabación se guarda en nuestro servidor solo hasta que tu mesa revisa el resumen, **como máximo 10 días**, y luego se borra. Guardamos el resumen que tu mesa aprobó, que puede incluir **citas breves** de lo que se dijo.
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
Si juegas una partida de mesa en vivo entre teléfonos, el estado de la mesa (nombres de jugadores, mazos y cartas en juego, y las acciones de la partida) pasa por nuestro servicio de mesas en vivo, alojado en Cloudflare, y se guarda ahí mientras la mesa está en uso. La partida también se guarda en nuestra base de datos como registro de partida. El servicio de mesas en vivo borra su copia en un plazo de 14 días después de que la mesa termina o queda inactiva. 🟨🔧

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

Si activas las notificaciones de "tu turno", la App pide permiso y obtiene un token push. Nuestro servicio de mesas en vivo (Cloudflare) guarda el token solo para las mesas a las que te unes y envía cada aviso a través del servicio push de Expo a Apple o Google, que lo entregan. Un aviso solo dice que es tu turno y en qué mesa; nunca incluye texto de resúmenes ni nada de lo dicho en la mesa. Los tokens se borran cuando la mesa termina, cuando sales de ella o cuando cierras sesión, y en todo caso 30 días después de su último uso. 🟨🔧 Las notificaciones son opcionales; la App funciona sin ellas. Desactívalas en Ajustes o en los ajustes del teléfono.

## 8. Funciones de IA opcionales y grabación de partidas

### 8.1 Desactivadas salvo que las actives
Las funciones de IA están **desactivadas** hasta que las actives en Ajustes → Funciones y toques *Activar funciones de IA* en una pantalla de consentimiento que nombra a Anthropic y Deepgram y dice qué recibe cada una. Grabar la partida es una opción adicional dentro de las funciones de IA y está **desactivada en cada partida** salvo que la actives en esa partida.

### 8.2 Tus propias cuentas y claves
Las funciones de IA usan **tus propias** cuentas de Anthropic (Claude) y Deepgram. Tú creas esas cuentas y sus claves de API con esas empresas y pegas las claves en la App. Tus claves se guardan **solo en tu teléfono**, en su almacenamiento seguro (Llavero en iPhone, almacenamiento protegido por Keystore en Android), y solo se envían a la empresa a la que pertenecen. **Nunca recibimos, guardamos ni vemos tus claves.** Esas empresas te cobran directamente; nosotros no vendemos nada por estas funciones y nunca proporcionamos una clave. Al conectar una clave aceptas los términos de esa empresa para su uso y nuestros [Términos de uso](/terms).

### 8.3 La grabación y a dónde va el audio
Cuando activas *Grabar para el resumen con IA* en una partida y confirmas que todos en la mesa están de acuerdo, tu teléfono graba el sonido de la mesa —**a todas las personas que hablen cerca del teléfono**, no solo a ti— hasta que la partida termina o pausas o detienes la grabación. Un indicador de grabación permanece en pantalla todo el tiempo (y, en Android, una notificación). En pausa no se graba nada.

El audio se guarda en archivos pequeños en el almacenamiento privado de la App en tu teléfono, excluido de las copias de seguridad. Al terminar la partida, tu teléfono envía los archivos **directamente a Deepgram** con tu clave de Deepgram para convertir la voz en texto. **El audio nunca pasa por nuestros servidores; nunca lo recibimos, escuchamos ni guardamos.** Cada archivo se borra de tu teléfono en cuanto Deepgram devuelve su texto. Si la partida se cancela o eliges *Detener y borrar*, los archivos se borran sin enviarse. Si quedan archivos pendientes (por ejemplo tras un cierre inesperado o batería agotada), la App ofrece transcribirlos o borrarlos la próxima vez que la abras, y **los borra automáticamente 72 horas después de grabarlos**. 🔧

### 8.4 Qué recibe la IA
Tu teléfono envía el texto de la grabación, el registro de la partida (cambios de vida, veneno y daño de comandante, turnos, eliminaciones), los nombres de jugadores y mazos, y los nombres de cartas de las listas **directamente a Claude de Anthropic** con tu clave de Claude, para explicar lo que pasó y escribir un resumen. El informe de estadísticas con IA envía tus estadísticas de la misma forma; el roast envía el resumen. Lo que escribe la IA puede contener errores; la App lo marca como escrito por IA.

### 8.5 Qué guardamos y cuánto tiempo
- **El texto de la grabación (transcripción).** Cuando Deepgram la devuelve, la App guarda la transcripción completa (palabras, tiempos y etiquetas de hablante como "hablante 1") en **nuestro servidor**, visible solo para los jugadores de esa partida, para que la mesa pueda revisar el resumen. **Se borra en cuanto termina la revisión** —cuando los jugadores revisaron el resumen y decidieron qué conservar— **y en todo caso 10 días después de la partida.** 🔧
- **El resumen.** Guardamos el resumen escrito, la explicación de cada entrada del registro (quién o qué carta la causó), la relación entre hablantes y jugadores, y cualquier roast. **Pueden incluir citas breves de lo que se dijo en la mesa**, usadas como evidencia de una explicación. Durante la revisión, cualquier jugador de la partida puede ocultar cualquier parte, incluida una cita, para todos al instante. El resumen se comparte con tu grupo solo después de la revisión.
- **Horarios de grabación.** Guardamos cuándo empezó y terminó cada tramo de grabación y cuándo se confirmó el consentimiento; nunca audio.
- **Los informes de estadísticas** que creas se guardan con tu cuenta.

### 8.6 Sin perfiles de voz
Ni nosotros ni la App creamos huellas ni perfiles de voz. Las etiquetas de hablante existen solo dentro de una grabación; la App las relaciona con los jugadores según lo dicho en la partida (por ejemplo "lanzo…"), y quien grabó puede corregirlo a mano. Las etiquetas nunca se usan para reconocer a nadie en otra partida.

### 8.7 Anthropic y Deepgram
Tratan los datos según **tus** acuerdos con ellas. Al 11 de diciembre de 2026 sus términos publicados dicen: Deepgram conserva audio y transcripciones para mejorar sus modelos **salvo** que la solicitud lo excluya; **la App lo excluye en cada solicitud**, y entonces Deepgram los conserva solo el tiempo necesario para procesarla. Anthropic borra las entradas y salidas de la API en un plazo de 30 días (más si sus sistemas de seguridad las marcan o la ley lo exige) y no entrena sus modelos con datos de la API. Sus términos pueden cambiar; consulta deepgram.com/privacy y privacy.claude.com. ⚖️

### 8.8 Las personas de la mesa
Se escucha a todos en la mesa, y sus palabras van a las cuentas de Deepgram y Claude de quien graba. Esa persona debe avisar a todos y obtener su acuerdo antes, pausar o detener si alguien lo pide, y no grabar a un menor de 13 años sin el acuerdo de su madre, padre o tutor. En muchos lugares grabar una conversación privada requiere el consentimiento de todos. Cualquier persona grabada que quiera quitar una parte de un resumen puede ocultarla en la App (si tiene cuenta) o escribir a support@aboutagency.mx. ⚖️

### 8.9 Desactivar
Desactiva las funciones de IA en Ajustes cuando quieras; eso detiene nuevas grabaciones y análisis. *Quita* una clave para desconectar ese servicio. Desactivar no deshace lo que tu teléfono ya envió a Deepgram o Anthropic con tus cuentas; para eso, contáctalas.

## 9. Conservación y borrado

| Qué | Dónde | Se borra |
|---|---|---|
| Cuenta, jugadores, mazos, partidas, grupos | Nuestro servidor | Al eliminar tu cuenta (datos de grupo compartidos: ver abajo) |
| Audio | Solo tu teléfono | En cuanto se convierte en texto; al cancelar o *Detener y borrar*; automáticamente a las 72 horas si quedó pendiente; al cerrar sesión; al eliminar la cuenta; *Ajustes → Audio grabado → Borrar todo* 🔧 |
| Transcripción | Nuestro servidor | Al terminar la revisión, y como máximo 10 días después de la partida 🔧 |
| Resumen, explicaciones, citas, roast | Nuestro servidor | Al borrar la partida o tu cuenta (partidas personales); a petición en support@aboutagency.mx |
| Informes de estadísticas | Nuestro servidor | Al borrarlos o al eliminar tu cuenta |
| Claves de API | Solo tu teléfono | Al tocar *Quitar*, cerrar sesión o eliminar tu cuenta |
| Token push | Servicio de mesas en vivo | Cuando la mesa termina, sales de ella o cierras sesión; como máximo 30 días después de su último uso 🟨 |
| Copia de la mesa en vivo | Servicio de mesas en vivo | En un plazo de 14 días después de que la mesa termina o queda inactiva (el registro de la partida sigue en nuestra base de datos) 🟨🔧 |
| Registros del servidor | Vercel | Solo el breve periodo en que Vercel conserva registros; se usan solo para corregir errores 🟨 |

**Elimina tu cuenta** cuando quieras en **Ajustes → Eliminar cuenta**. Se borran tu inicio de sesión, jugadores, mazos, partidas personales con sus resúmenes y datos de IA, tus informes de estadísticas y, en ese teléfono, tus claves de API y cualquier audio grabado. También puedes escribir a support@aboutagency.mx desde el correo de tu cuenta; lo atendemos en 30 días. Las partidas de un grupo que compartiste siguen visibles para los demás miembros, con tu nombre cambiado por "Jugador anterior", y se quitan de los resúmenes las citas que se te atribuyen. 🟨⚖️🔧

## 10. Tus derechos

Según donde vivas, puedes tener derecho a acceder, rectificar o cancelar tus datos personales, oponerte a su uso o limitarlo, obtener una copia y retirar tu consentimiento en cualquier momento (retirarlo no afecta lo hecho antes). En México son tus derechos ARCO (acceso, rectificación, cancelación y oposición). Escribe a **support@aboutagency.mx** con tu solicitud; respondemos en 20 días hábiles. 🟨⚖️ También puedes acudir a la autoridad de protección de datos que corresponda.

## 11. Menores

La App no está dirigida a menores de 13 años y no recopilamos a sabiendas sus datos personales. No grabes una partida si hay un menor de 13 años en la mesa salvo que su madre, padre o tutor esté de acuerdo. Si crees que nos llegaron datos de un menor, escribe a support@aboutagency.mx y los borraremos. ⚖️

## 12. Seguridad

Usamos HTTPS en todo el tráfico, almacenamiento cifrado (Neon) y acceso autenticado a la API. Las claves de API se guardan en el almacenamiento seguro de tu teléfono. Ningún sistema es perfectamente seguro.

## 13. Transferencias internacionales

Nuestros proveedores pueden guardar datos fuera de tu país (por ejemplo en Estados Unidos o la Unión Europea). Solo usamos proveedores que protegen los datos con sus propios términos de seguridad y privacidad y, cuando la ley lo exige, nos apoyamos en las garantías de transferencia que ofrecen (como cláusulas contractuales tipo). 🟨⚖️

## 14. Cambios

Actualizaremos la fecha de "Última actualización" cuando cambie esta política y avisaremos en la App de los cambios importantes.

## 15. Contacto

About Agency · [[domicilio]] · support@aboutagency.mx
Ver también: [Términos de uso](/terms) · [Derechos de contenido y atribuciones](/content-rights.html).

---

## Lawyer check ⚖️ (for this file)

1. **Mexico (LFPDPPP, DOF 2025-03-20):** does this text, with section 1 filled in, meet the *aviso de privacidad* content of arts. 14–15 (identity and address, purposes, transfers, ARCO mechanism and deadline)? Is a separate simplified notice needed in the app?
2. **Transcript on our server during review (D1):** About Agency becomes a controller for the words of everyone at the table for up to 10 days. What is the legal basis for people at the table who have no account and never accepted anything (GDPR Recital 18; LFPDPPP)?
3. **Quotes kept with the recap (D2):** same question, without a time limit. Is "any player can hide it during review" plus email removal enough?
4. **Children:** is "do not record a child under 13 without a parent" enough for a general-audience app, given that COPPA counts a child's voice recording as personal information?
5. **International transfers** wording for EU/UK users.
6. **Provider terms quoted in 8.7** can change; decide how often to re-check them.

---

## Choices made in this draft 🟨

Gabo was away, so for each open choice I wrote the option I recommend. Change any of them before publishing.

| Choice | What the draft says | Why |
|---|---|---|
| Push token retention | Deleted when the table ends, the player leaves or signs out, and at most **30 days** after last use | A token is useless once the table is over; 30 days covers a long-running table without keeping dead tokens. |
| Live-table copy on Cloudflare | Deleted **within 14 days** after the table ends or goes idle | Matches the worker's existing 14-day idle timeout (`IDLE_MS` in `table-server/src/table.ts`). **The worker does not delete its storage today** (it only marks idle tables abandoned), so this needs a code change: see `PRIVACY_REQUIREMENTS.md` G15 / R-T1. |
| Vercel logs | "Kept only for the short period Vercel retains logs" | We don't control Vercel's retention and it depends on the plan; this avoids promising a number we can't check. |
| Quotes of a deleted user in pod recaps | Name becomes "Former player" **and quotes attributed to them are removed** | Keeps the D2 promise honest for people who leave; the speaker-to-player matching already says which quotes are theirs. Needs code in `services/account.ts` (R-D6). |
| ARCO response time | **20 business days** | A common, defensible deadline; a lawyer should confirm it against the new LFPDPPP. |
| International transfers | Relies on providers' terms and their transfer safeguards (e.g. standard contractual clauses) where the law requires | Neutral wording that doesn't claim a specific mechanism we haven't verified per provider. |

Still only Gabo can fill in: About Agency's **legal name, address and country** (§1, §15) and the **publication date**.
