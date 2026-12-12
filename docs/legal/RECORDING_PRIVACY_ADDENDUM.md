# Recording and AI features — law research and policy changes (build 1.1.0)

> **DRAFT — NOT LEGAL ADVICE.** Written 2026-12-11 by an AI assistant from public sources and the M2 design; updated the same day with Gabo's decisions D1–D7 (`docs/planning/M2/PRIVACY_REQUIREMENTS.md` §5). A lawyer must review it, especially every point marked ⚖️.
>
> **What changed:** the policy and terms text that used to be in Parts A and B here now lives in two complete documents: [`PRIVACY_POLICY_1_1_0_DRAFT.md`](PRIVACY_POLICY_1_1_0_DRAFT.md) (full replacement policy, EN + ES) and [`TERMS_DRAFT.md`](TERMS_DRAFT.md) (EN + ES). The `[[D1/D2/72 h]]` choices are resolved there. This file keeps the law research (§0), the list of what changes from the live policy (§1), and the lawyer checklist.

---

## 0. Recording other people — what the law research found

Practical summary only. All sources read 2026-12-11. **[R]** = wording read on the page; **[S]** = seen only in a search summary; **[I]** = inference.

| Place | What we found | Source |
|---|---|---|
| US federal | One-party consent: lawful "where one of the parties to the communication has given prior consent" [R]. | 18 U.S.C. §2511(2)(d) — https://www.law.cornell.edu/uscode/text/18/2511 |
| California | All-party consent for a "confidential communication" [R, via FindLaw]. | Penal Code §632 — https://codes.findlaw.com/ca/penal-code/pen-sect-632/ |
| Washington | All-party consent; an announcement counts as consent only if the announcement "shall also be recorded" [R]. | RCW 9.73.030 — https://app.leg.wa.gov/RCW/default.aspx?cite=9.73.030 |
| Oregon | Recording in-person talk unlawful unless all participants are "specifically informed" [R]; upheld en banc 2025, cert. denied 2025-10-06 [S]. | ORS 165.540 — https://oregon.public.law/statutes/ors_165.540 · https://www.supremecourt.gov/docket/docketfiles/html/public/24-1061.html |
| Florida, Pennsylvania, Hawaii, Massachusetts, Montana | All-party rules tied to an expectation of privacy (FL, PA, HI private places) or to **secret** recording only (MA, MT) [R, RCFP guides]. | https://www.flsenate.gov/Laws/Statutes/2024/934.02 · https://reporterscommittee.org/reporters-recording-guide/pennsylvania/ · …/hawaii/ · …/massachusetts/ · …/montana/ |
| Illinois, Maryland, New Hampshire, Delaware, Michigan | Reported as all-party or uncertain; statute text not opened [S]. ⚖️ | https://www.ktslaw.com/en/blog/globalprivacy-and-cybersecuritylaw/2024/7/wiretap-laws-in-the-united-states · https://reporterscommittee.org/reporters-recording-guide/michigan/ |
| EU (GDPR) | Household exemption (Art. 2(2)(c)) can cover the player at a home game, but Recital 18: the Regulation "applies to controllers or processors which provide the means" [R]. Exemption "must be narrowly construed" (Ryneš, C-212/13, para 29) [R]. Voice is biometric only when processed for unique identification (Art. 4(14), 9(1)) [R]. No regulator statement found on diarization. | https://gdpr-info.eu/art-2-gdpr/ · https://gdpr-info.eu/recitals/no-18/ · https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:62013CJ0212 · https://gdpr-info.eu/art-9-gdpr/ |
| Spain (AEPD) | Consent for AI transcription must not be "an action activated by default" [R]. | https://www.aepd.es/en/press-and-communication/blog/ai-voice-transcription |
| UK | Domestic-purposes exemption for the individual; the maker of a voice device is still in scope [S, ICO pages returned 403]. ⚖️ | https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/exemptions/a-guide-to-the-data-protection-exemptions/ |
| Mexico | New LFPDPPP (DOF 2025-03-20) [R]: excludes data for "uso exclusivamente personal, y sin fines de divulgación o utilización comercial" (art. 1 fr. II); requires an *aviso de privacidad* (arts. 14–15); regulator is the Secretaría Anticorrupción y Buen Gobierno (art. 2 fr. XV). Biometrics/voice not named as sensitive [R]. SCJN: confidentiality of communications binds only third parties; one participant may lift it (Tesis 1a. CLIV/2011; 1a. CCLXXX/2016) [R via secondary sites]. ⚖️ verify tesis on sjf2.scjn.gob.mx | https://www.diputados.gob.mx/LeyesBiblio/ref/lfpdppp.htm · https://www.ordenjuridico.gob.mx/Documentos/Federal/html/wo125102.html · https://sdv.com.mx/compendio/scjn-jurisprudencias-penales/ius-2013199/ |
| Illinois BIPA / Texas CUBI | "Voiceprint" is a biometric identifier [R]. A plain recording is not a voiceprint (Illinois AG opinion quoted in *Carpenter v. McDonald's*, N.D. Ill. 2022) [R]; the risk is a system that **could** identify people (*Delgado v. Meta*, 2026) [R summary]. Washington excludes audio recordings from "biometric identifier" [R]. | https://codes.findlaw.com/il/chapter-740-civil-liabilities/il-st-sect-740-14-10/ · https://texas.public.law/statutes/tex._bus._%26_com._code_section_503.001 · https://caselaw.findlaw.com/court/us-dis-crt-n-d-ill-eas-div/2167709.html · https://www.legal500.com/intelligence/united-states/employment-and-hr/the-voiceprint-you-didnt-mean-to-create-what-delgado-v-meta-means-for-employers · https://app.leg.wa.gov/RCW/default.aspx?cite=19.375.010 |
| Children (COPPA) | A child is under 13; personal information includes an "audio file where such file contains a child's voice" (amended rule, FR 2025-04-22) [R]. | https://www.govinfo.gov/content/pkg/FR-2025-04-22/html/2025-05904.htm · https://www.ftc.gov/news-events/news/press-releases/2017/10/ftc-provides-additional-guidance-coppa-voice-recordings |

**What follows for the app [I]:** treat every recording as needing **everyone's** agreement; make it openly (indicator, pause); let the agreement be spoken so it is on the recording (Washington); do not record children under 13 without a parent's agreement; never build voice profiles or match voices across games; and accept that About Agency is a controller for what reaches its server (Recital 18; Mexico's *aviso de privacidad*) even when the player is exempt.

**Providers (for the text below):** Deepgram keeps audio and transcripts for model improvement **by default**; with `mip_opt_out=true` "retained only for the duration needed to process the request" (https://developers.deepgram.com/trust-security/, read 2026-12-11). Anthropic deletes API inputs and outputs "within 30 days", keeps flagged content up to 2 years, and does not train on API content (https://privacy.claude.com/en/articles/7996866 ; https://www.anthropic.com/legal/commercial-terms). Both require account holders to be 18+ (Deepgram Terms §1.1; Anthropic Consumer Terms for keys) and put on the account holder the duty to have the rights to what they submit (Deepgram §3.5; Anthropic Commercial Terms). The app itself has no age check (D6); see the lawyer note in `TERMS_DRAFT.md`.

---

## 1. What changes from the live policy

The live policy is `public/privacy.html`, served at https://mctracker-about-agency.vercel.app/privacy (last updated 2026-04-22). There is **no Terms of Use** page (`/terms` returns 404).

| Live policy (2026-04-22) | Replacement draft (`PRIVACY_POLICY_1_1_0_DRAFT.md`) |
|---|---|
| §1.4 "We do not access your … microphone" | §3.7: microphone only when *Record for AI recap* is on for a match |
| §1.4 "We do not send you … push notifications" | §3.5 and §7: optional "your turn" notifications, push token, who delivers it |
| §1 lists account and match data only | §3.2 adds decklists and *Killed by*; §3.4 live tables on Cloudflare |
| No defaults section | §5: New player frames, New stats and Killed by **on** for new installs; AI features and notifications **off** until the user turns them on |
| §3 processors: Clerk, Neon, Vercel, Scryfall, Google/Apple sign-in | §6 adds Cloudflare, Expo, APNs/FCM; Anthropic and Deepgram listed separately as services the user connects |
| — | §8: AI features and recording (own keys; audio straight to Deepgram, never to us; audio deleted when transcribed, max 72 h; **transcript on our server until the review is finished, max 10 days**; **recap keeps short quotes**; provider retention; no voice profiles; people at the table) |
| §3.4 / §9: live-table copy on Cloudflare deleted within 14 days (my choice 🟨; the worker never deletes today, requirement R-T1) |
| §4 retention: account data only | §9: table of every data type, where it is, when it is deleted; account deletion covers AI data, keys and audio |
| §5 rights | §10 adds ARCO rights and a 20-business-day response time (my choice 🟨) |
| §6 children | §11 adds "do not record a child under 13 without a parent" |
| §10 contact: name and email | §1 and §15: responsible party with address (Gabo to fill in; Mexico *aviso de privacidad*) |
| No Terms | `TERMS_DRAFT.md`, published at `/terms` (`public/terms.html`) |

Gabo's decisions reflected in the new texts:
- **D1** transcript on our server until the review is finished, 10-day hard cap.
- **D2** short quotes kept and disclosed.
- **D3** leftover audio deleted after 72 hours.
- **D6** no age check in the app.
- **D7** Terms page; connecting a key = accepting the provider's terms and ours, with the explicit AI features consent kept for Apple 5.1.2(i).

---

## Lawyer checklist ⚖️

Look at these first (they come from Gabo's decisions):
1. **D1 + D2 — we hold what other people said.** The transcript sits on our server for up to 10 days and short quotes stay with the recap with no time limit. That makes About Agency a controller for the words of everyone at the table, including people with no account who never accepted anything (GDPR Recital 18; LFPDPPP). What legal basis covers them, and is "any player can hide it during review" plus email removal enough?
2. **D6 — no age check.** The provider accepted the account holder, but nothing checks that the person pasting a key is that holder, and the people recorded are not covered. Store age rating answers must still be truthful. Details in `TERMS_DRAFT.md`.
3. **D7 — acceptance by connecting a key.** Is a line of text on the key screen enough to bind the user to our Terms?
4. **D4 — review keys.** Gabo gives Apple and Google keys from his own accounts. Deepgram (§1.3) and Anthropic forbid sharing credentials; is a short-lived, spend-capped review key an acceptable exception, or should he ask each provider?

Then:
5. Is one on-screen tap by the recording player, plus a spoken announcement, adequate evidence of all-party consent in CA, WA, FL, IL, PA, OR?
6. Does the Spanish policy meet LFPDPPP arts. 14–15 once the address and response time are filled in?
7. Can the Terms validly put consent duties on the recording user, and what liability remains with About Agency?
8. BIPA/CUBI: is per-recording diarization with no stored template safe? Ask Deepgram in writing whether it keeps speaker embeddings?
9. COPPA: is "do not record a child under 13 without a parent" enough for a general-audience app?
10. EU/UK users: is a DPIA advisable for the recording feature?
