# Recording and AI features — law research and policy changes (build 1.1.0)

> **DRAFT — NOT LEGAL ADVICE. Not reviewed by a lawyer.** Written 2026-12-11 by an AI assistant from public sources and the M2 design; updated the same day with Gabo's decisions D1–D7 (`docs/planning/M2/PRIVACY_REQUIREMENTS.md` §5) and a research pass that turned every former lawyer flag into a decision following the strictest rule found (results below; limits in the last section).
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
| Illinois, Maryland, New Hampshire, Delaware, Michigan | Reported as all-party or uncertain; statute text not opened [S]. | https://www.ktslaw.com/en/blog/globalprivacy-and-cybersecuritylaw/2024/7/wiretap-laws-in-the-united-states · https://reporterscommittee.org/reporters-recording-guide/michigan/ |
| EU (GDPR) | Household exemption (Art. 2(2)(c)) can cover the player at a home game, but Recital 18: the Regulation "applies to controllers or processors which provide the means" [R]. Exemption "must be narrowly construed" (Ryneš, C-212/13, para 29) [R]. Voice is biometric only when processed for unique identification (Art. 4(14), 9(1)) [R]. No regulator statement found on diarization. | https://gdpr-info.eu/art-2-gdpr/ · https://gdpr-info.eu/recitals/no-18/ · https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:62013CJ0212 · https://gdpr-info.eu/art-9-gdpr/ |
| Spain (AEPD) | Consent for AI transcription must not be "an action activated by default" [R]. | https://www.aepd.es/en/press-and-communication/blog/ai-voice-transcription |
| UK | Domestic-purposes exemption for the individual; the maker of a voice device is still in scope [S, ICO pages returned 403]. | https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/exemptions/a-guide-to-the-data-protection-exemptions/ |
| Mexico | New LFPDPPP (DOF 2025-03-20, consolidated PDF read 2026-12-11) [R]: art. 1 fr. II excludes data for "uso exclusivamente personal, y sin fines de divulgación o utilización comercial" (covers the recording user, not About Agency); art. 7: processing needs the titular's consent, tacit consent valid once the aviso is made available and they do not object; art. 9: exceptions (none fits guests); art. 2 fr. VI: voice and biometrics not named as sensitive; art. 15: aviso must contain "La identidad y domicilio del responsable", data, purposes, ARCO means, change notices; art. 16 fr. II: short aviso for "sonoro" collection; art. 17: indirect collection; art. 31: ARCO answer "en un plazo máximo de veinte días" (business days, art. 2 fr. VIII) and effect within fifteen, each extendable once; regulator: Secretaría Anticorrupción y Buen Gobierno (art. 2 fr. XV). SCJN: confidentiality of communications binds only third parties (Tesis 1a. CLIV/2011; 1a. CCLXXX/2016) [R via secondary sites]. | https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf · https://www.ordenjuridico.gob.mx/Documentos/Federal/html/wo125102.html · https://sdv.com.mx/compendio/scjn-jurisprudencias-penales/ius-2013199/ |
| Illinois BIPA / Texas CUBI | "Voiceprint" is a biometric identifier [R]. A plain recording is not a voiceprint (Illinois AG opinion quoted in *Carpenter v. McDonald's*, N.D. Ill. 2022) [R]; the risk is a system that **could** identify people (*Delgado v. Meta*, 2026) [R summary]. Washington excludes audio recordings from "biometric identifier" [R]. | https://codes.findlaw.com/il/chapter-740-civil-liabilities/il-st-sect-740-14-10/ · https://texas.public.law/statutes/tex._bus._%26_com._code_section_503.001 · https://caselaw.findlaw.com/court/us-dis-crt-n-d-ill-eas-div/2167709.html · https://www.legal500.com/intelligence/united-states/employment-and-hr/the-voiceprint-you-didnt-mean-to-create-what-delgado-v-meta-means-for-employers · https://app.leg.wa.gov/RCW/default.aspx?cite=19.375.010 |
| Children (COPPA) | A child is under 13; personal information includes an "audio file where such file contains a child's voice" (amended rule, FR 2025-04-22) [R]. | https://www.govinfo.gov/content/pkg/FR-2025-04-22/html/2025-05904.htm · https://www.ftc.gov/news-events/news/press-releases/2017/10/ftc-provides-additional-guidance-coppa-voice-recordings |

**What follows for the app [I]:** treat every recording as needing **everyone's** agreement; make it openly (indicator, pause); let the agreement be spoken so it is on the recording (Washington); **record nobody under 16**; never build voice profiles or match voices across games; quote in published recaps only account players who approved; and accept that About Agency is a controller for what reaches its server (Recital 18; Mexico's *aviso de privacidad*) even when the player is exempt.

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
| §3.4 / §9: live-table copy on Cloudflare deleted within 14 days (the worker never deletes today, requirement R-T1) |
| §4 retention: account data only | §9: table of every data type, where it is, when it is deleted; account deletion covers AI data, keys and audio |
| §5 rights | §10 adds ARCO rights: answer within 20 business days, carry out within 15, each extendable once, free (LFPDPPP arts. 31, 34) |
| §6 children | §11 adds "do not record if anyone at the table is under 16" and delete-on-knowledge |
| §10 contact: name and email | §1 and §15: responsible party "About Agency (Mexico)", support@aboutagency.mx as address for notices (registered name and street address: internal note in the policy draft) |
| No Terms | `TERMS_DRAFT.md`, published at `/terms` (`public/terms.html`) |

Gabo's decisions reflected in the new texts:
- **D1** transcript on our server until the review is finished, 10-day hard cap.
- **D2** short quotes kept and disclosed.
- **D3** leftover audio deleted after 72 hours.
- **D6** no age check in the app.
- **D7** Terms page; connecting a key = accepting the provider's terms and ours, with the explicit AI features consent kept for Apple 5.1.2(i).

---

## Former lawyer checklist — settled by research (2026-12-11)

| # | Question | Decision now in the texts | Main sources |
|---|---|---|---|
| a | Legal basis for keeping other people's words (transcript, quotes) | Account holder: contract + explicit AI consent screen. Other people, EU/UK: **legitimate interests** with spoken notice naming About Agency, transcript max 10 days, objection and deletion on request; **not** consent, because the tap is the account user's act and the controller must prove each person's consent and cannot switch basis later. Mexico: informed through the read-aloud notice + policy, right to object (tacit-consent model). **Published recaps quote only account players who approved.** DPIA written (`PRIVACY_REQUIREMENTS.md` §7.2). | GDPR Art. 6(1)(f), 7(1), 14; EDPB 05/2020 paras 77, 107, 123; EDPB 02/2021; WP248; LFPDPPP arts. 7, 9, 16, 17 |
| b | What no age check leaves open; truthful age-rating answers | No age requirement for account holders (D6). Covered instead by rules on the people recorded: **nobody under 16** at a recorded table, delete a child's data on knowledge. Store answers describe content: **Apple 9+** (fantasy violence, weapons, horror in card art), **Google ESRB E10+ / PEGI 7, Users Interact**, target audience **16–17 and 18+**. | Apple age ratings page and 2025 news; Play target-audience page; COPPA 16 CFR 312.2, FTC FAQ H.6; GDPR Art. 8 |
| c | Can connecting a key count as accepting the Terms? | Yes as a **clickwrap**: separate sheet, unticked box linking each provider's terms and ours, button **Agree and connect** disabled until ticked, acceptance date and version stored. General Terms accepted at sign-up ("By tapping Create account…") and by existing users on a one-time sheet. The explicit AI consent screen stays. | Berman (9th Cir. 2022); Meyer (2d Cir. 2017); Keebaugh (9th Cir. 2024); CCF art. 1803; CCom arts. 80, 89 bis, 93 |
| d | May reviewers get keys from Gabo's accounts? | **No.** Deepgram Terms §1.3 "You must not share or permit others to use your Account credentials"; §2.4 bars sharing "authentication credentials" but allows use through your application by your end users (§2.6). Anthropic Commercial Terms A.1 allow powering your product for end users; its key guidance says not to share keys. **Switched to a developer-run review connection** on the existing review account (server holds keys in dedicated review workspace/project; Deepgram short-lived key so audio still goes phone → Deepgram). Fallback: sample recap + video. | https://deepgram.com/terms ; https://www.anthropic.com/legal/commercial-terms ; https://support.claude.com/en/articles/9767949 ; https://platform.claude.com/docs/en/manage-claude/workspaces |
| e | Governing law and venue without a registered city | Federal laws of Mexico; **courts of the user's domicile**; PROFECO preserved; foreign consumers keep their own law and courts; no foreign courts, no arbitration; no unilateral changes, no blanket liability exclusion. | CCom art. 1093; CNPCF art. 86; CCF art. 13 fr. V; LFPC arts. 1, 85, 90 fr. I, II, VI; Directive 93/13 |
| f | ARCO deadline | **20 business days** to answer, **15 business days** to carry out, each extendable once when justified; free. | LFPDPPP arts. 31, 2 fr. VIII, 34 |
| — | All-party consent evidence (CA, WA, FL, PA, OR…) | Read-aloud notice + spoken yes recorded after the tap (meets Washington's rule, the strictest read) + indicator + pause; duty on the recording user in the Terms. | RCW 9.73.030; Cal. Penal Code §632; ORS 165.540 |
| — | Consent duties on the user | Kept, but About Agency carries its own duties for the text it keeps (policy §8.10). | GDPR Recital 18; LFPDPPP art. 1 fr. II |
| — | BIPA / CUBI | No templates, labels per recording, never enable voice-ID features; developer never holds audio. | Delgado v. Meta order 2026-06-25; GDPR Art. 4(14), Recital 51 |
| — | COPPA | Under-16 rule + delete on knowledge; the audio exception does not fit this design. | 16 CFR 312.5(c)(9); FTC FAQ H.6, F.6 |
| — | DPIA for EU/UK | Done, short form (`PRIVACY_REQUIREMENTS.md` §7.2). | WP248 rev.01 |

## What research can and cannot settle

Research reads rules; it does not replace a lawyer, and none has reviewed these drafts. Where sources conflict or could not be read:

1. **Operator identity.** LFPDPPP art. 15 fr. I asks for the responsible party's "identidad y domicilio", and LFPC art. 76 bis fr. III asks online providers for a physical address and phone. The drafts give "About Agency (Mexico)" and an email only. *Risk:* an incomplete aviso is an infraction (art. 58 fr. V); low in practice, fixed by adding a registered name and address.
2. **Guests' legal basis — sources differ.** GDPR/EDPB point to legitimate interests (consent cannot be given by someone else); Mexican law points to consent, tacit after notice. The drafts follow both. *Risk:* a regulator could find the read-aloud notice too thin for people who never saw the policy.
3. **Other US all-party states** (Illinois, Maryland, New Hampshire, Delaware, Michigan): statutes not opened. *Risk:* a state rule stricter than Washington's not covered.
4. **Liability of the app maker for recording** (the Otter.ai case under California's privacy act, read only in secondary reports). *Risk:* an app maker can be sued as enabling a recording even when users consent; the notice design reduces it, does not remove it.
5. **UK ICO pages returned 403.** *Risk:* the UK analysis assumes the UK GDPR text matches the EU's (it does word for word), but ICO guidance was not read.
6. **COPPA primary text:** eCFR and the Federal Register were blocked; read via Cornell LII and the FTC FAQ. *Risk:* small.
7. **BIPA:** ilga.gov was unreadable (definition read via the Delgado order); Deepgram publishes nothing on whether diarization keeps speaker embeddings. *Risk:* if Deepgram builds templates, exposure rises; asking Deepgram in writing would close it.
8. **Store questionnaires:** Apple's page lists item names, not the literal questions; IARC questions are not public. *Risk:* answers must be matched to the wording in each console on submission day.
9. **Clickwrap:** Chabolla v. ClassPass (9th Cir. 2025) read only in a summary; El Majdoub only via commentary; Mexican case law on clickwrap not researched. *Risk:* low with the tick-box + matching button design.
10. **Venue:** "courts of your domicile" follows CCom art. 1093; which federal procedural code applies is in transition (CFPC abrogated, CNPCF in force federally by 2027 at the latest). *Risk:* a court could apply default venue rules instead; not worse for the user.
11. **LFPC scope for a free app:** "proveedor" plausibly covers it; the drafts comply either way. *Risk:* none added.
12. **New LFPDPPP Reglamento:** not verified whether issued (art. 17 compensatory measures depend on it). *Risk:* the indirect-collection notice method could need adjusting.
13. **Anthropic retention sources conflict:** the Privacy Center says deletion within 30 days; platform docs say "not retained by default" except some models. The drafts use the stricter 30 days. *Risk:* none (over-disclosure).
14. **Apple "Audio Data: No".** Follows Apple's definition (developer and code-in-app partners cannot access the audio). *Risk:* a reviewer may read it differently and ask for "Yes"; changing the label later is easy.
15. **Review connection vs Apple 2.1(a).** It is a real account with real features, not a demo mode, but App Review may question account-specific behaviour. *Risk:* fallback (sample recap + video) is ready.
16. **Provider terms change.** Deepgram's and Anthropic's terms were read on 2026-12-11. *Risk:* re-check before each release that touches AI features (now a stated rule).
