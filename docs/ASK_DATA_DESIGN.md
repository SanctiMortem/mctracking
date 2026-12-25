# Questions as data

> **Date:** 2026-12-24
> **Status:** built, engine and phone (2026-12-25).

## 1. The problem

The engine writes each question as a finished English sentence (`Question.text`). A phone in Spanish can only translate the sentences it recognises. The engine should also send what the sentence is made of, and the phone should write it in the player's language.

## 2. The format

One optional field beside `text`, plain JSON. The types are in `rules/stack/ask.ts`:

```ts
// text: "Gabo: Looting — discard 2"
ask: { key: 'discardFor', p: { card: 'Looting', n: 2 } }
```

- `key` is `table.askq.<key>` in `locales/en.json` and `es.json`. When `n` is 1, `<key>_one` is used if it exists.
- A string or number is shown as it is: card names, player names, mana such as `{2}{G}`. Card names are never translated.
- `{ w }` is a word with a translation (`table.askq.w.<w>`): a zone, a colour, a door. `{ all }` is a list, joined with "and" or "or" in the language.
- `{ en, spec }`, `{ en, effects }`, `{ en, costs }`, `{ en, cond }`: the engine's English with the card data it was written from; in Spanish the phone writes it from the data. `{ said }`: whole sentences inside another ("If you do: …"). `{ cost }`: a cost in the engine's words.
- `who` only when the player asked is not the one the phone belongs to; the phone never writes "You:" in front.
- `src` is the card that asks, written in front ("Lab Looter — discard a card"). As a spell or ability resolves, the engine puts it before every question that doesn't name its card already (`named` in `rules/stack/resolve.ts`), so `askOf` reads any sentence it knows with a card's name in front.

Rules for the engine:

1. **`text` stays exactly as it is.** The computer player, the logs, the tests and older phones read it.
2. **`ask` says nothing `text` does not.** A name goes in as the same string the sentence uses (`publicName`, `nameOf`), so a face-down card stays hidden. Where a question is copied to the public `pending`, `ask` is copied only where `text` is.
3. **Unknown is safe.** A phone that does not know the key, or one of its words, shows the English. New keys can ship before or after the phone's words.
4. **Answers.** `choose_option` and `choose_modes` get `optionAsks?: (Ask | null)[]`, in the same order as `options`. Answers go by index, so nothing else changes.
5. **Refusals.** "Not allowed: X. " and the "must attack" reasons in front of a combat question go in `refused` and `told`, in the engine's English.

## 3. What the phone does

`askWords(text, you, ask?)` (`components/table/askWords.ts`) tries, in order: the data (`renderAsk` in `askData.ts`), the older sentence shapes, and last the engine's English. The shapes stay for games saved before, and for a table whose server is older than the phone. `optionWords(option, ask?)` does the same for an answer, and `payTitle` for what a payment buys.

`components/table/askSpanish.ts` says the described parts in Spanish: objects (`specEs`), effects (`effectsEs`), conditions and costs. **It is all or nothing.** Every effect kind lists the fields it can say (`FIELDS`), and every object the ones in `SAID`; a card that asks for anything more gives null and the whole question stays in English. When you add a field to `Effect` or `ObjectSpec`, nothing breaks here: those cards show English until the field gets its words.

One exception: "Choose a target for X — …" is translated even when what the target is for stays in English.

## 4. Adding a question to the engine

1. Write `text` as always.
2. Beside it, `ask: askKey('myKey', { card, n })` (`rules/stack/ask.ts`). Use `word('graveyard')` for a word with a translation, `doing(effects, …)` for what effects do, `{ en, spec }` for an object, `costsParam(…)` for a cost.
3. Add `table.askq.myKey` to `locales/en.json` (the same sentence as `text`) and `es.json`. `__tests__/unit/hooks/askEngine.test.ts` fails if either is missing.
4. A name goes in exactly as `text` writes it. For a question copied to the public `pending` of a replayed action, `publicAsk` hides names of cards still in a hand or library; if a hidden name sits where it can't be replaced, the data is dropped.

## 5. Where it stands (2026-12-25)

- Questions asked by the whole rules test suite: 4,280, all but 23 with data; 96% whole in Spanish. In 32 computer games: 98%.
- Still only in English: mana that gives the spell something (`manaRider`), "suspect X? If you do …" with two names, moving counters between permanents, "a creature card and/or a land card", searches with a total mana value, and effects with no words in `askSpanish.ts` (copies with exceptions, "choose one" inside an effect, most "becomes").
- The reasons a combat choice was refused, or must be made ("Bear is goaded: it must attack if able"), are the engine's English in front of the Spanish question (`refused`, `told`).
- `askKind`, `askSub` and `combatPick.ts` still read the English sentence to know what is being asked. That is safe, since `text` never changes; reading the key there is a clean-up for later.
