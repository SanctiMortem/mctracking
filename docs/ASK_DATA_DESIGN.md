# Questions as data

> **Date:** 2026-12-24
> **Status:** the phone side is built (format, renderer, English and Spanish words). The engine side is not: it waits until the play and judges councils are merged, because both edit `rules/`.

## 1. The problem

The engine writes each question as a finished English sentence (`Question.text`). A phone in Spanish can only translate the sentences it recognises. The engine should also send what the sentence is made of, and the phone should write it in the player's language.

## 2. The format

One optional field beside `text`, plain JSON, in `components/table/askData.ts` (move the types to `rules/` when the engine sends them):

```ts
type AskParam = string | number | { w: string } | { all: AskParam[]; or?: boolean };
interface Ask { key: string; p?: Record<string, AskParam>; who?: string; src?: string }

// text: "Gabo: Looting — discard 2"
ask: { key: 'discardFor', p: { card: 'Looting', n: 2 } }
```

- `key` is `table.askq.<key>` in `locales/en.json` and `es.json`. When `n` is 1, `<key>_one` is used if it exists.
- A string or number is shown as it is: card names, player names, mana such as `{2}{G}`. Card names are never translated.
- `{ w }` is a word with a translation (`table.askq.w.<w>`): a zone, a colour, a door. `{ all }` is a list, joined with "and" or "or" in the language.
- `who` only when the player asked is not the one the phone belongs to; the phone never writes "You:" in front.
- `src` is the card that asks, written in front ("Lab Looter — discard a card"). As a spell or ability resolves, the engine puts it before every question that doesn't name its card already (`named` in `rules/stack/resolve.ts`), so `askOf` reads any sentence it knows with a card's name in front.

Rules for the engine:

1. **`text` stays exactly as it is.** The computer player, the logs, the tests and older phones read it.
2. **`ask` says nothing `text` does not.** A name goes in as the same string the sentence uses (`publicName`, `nameOf`), so a face-down card stays hidden. Where a question is copied to the public `pending`, `ask` is copied only where `text` is.
3. **Unknown is safe.** A phone that does not know the key, or one of its words, shows the English. New keys can ship before or after the phone's words.
4. **Answers.** `choose_option` and `choose_modes` get `optionAsks?: (Ask | null)[]`, in the same order as `options`. Answers go by index, so nothing else changes.
5. **Refusals.** "Not allowed: X. " and the "must attack" reasons in front of a combat question become `problem?: string` and `told?: string[]`. The phone already splits "Not allowed" off by itself.
6. The phone also reads some sentences to know what is being asked (`askKind` in `askWords.ts`, `readCombat` and `followUp` in `combatPick.ts`). Once combat questions carry a key, those should read the key instead.

## 3. What the phone does today

`askWords(text, you, ask?)` tries, in order: the data (`renderAsk`), the older shapes in `askWords.ts`, the 58 sentence shapes in `askData.ts` that turn a sentence back into the same key and values, and last the engine's English. In English the 58 shapes give the engine's own words, so nothing changes there; in Spanish they are translated. `optionWords` does the same for eight answers ("Split them up", colours).

No call passes `ask` yet: `RulesPanel.tsx` calls `askWords` in four places (the plain answers, the waiting title, the question's title, the call bar) and `optionWords` once. Each needs the new field when the engine sends it.

When every site below sends its key, the shapes in `askData.ts` can go.

## 4. The engine's call sites

159 places build a question, found with the TypeScript parser at commit `b48ac73`. The line numbers will move when the councils merge; the function names help find them again. "as x" means the words exist under `table.ask` and only need a copy under `table.askq`. A few sites that pick between sentences list more than one key; a key named only there may still need words.

### Stage 1: the words exist on the phone (65)

| Where | Function | Kind | Key and values |
|---|---|---|---|
| `rules/engine/keywordAbilities.ts:554` | `keywordEntryEvents` | choose_option | riot card (n, max when several) |
| `rules/engine/keywordAbilities.ts:770` | `madness` | pay | madness card cost |
| `rules/engine/keywordActions.ts:193` | `keywordAction` | choose_objects | populate |
| `rules/engine/keywordActions.ts:593` | `proliferate` | choose_objects | proliferate |
| `rules/engine/keywordActions.ts:617` | `connive` | choose_objects | connive n |
| `rules/engine/keywordActions.ts:643` | `explore` | may | explore card |
| `rules/engine/keywordActions.ts:689` | `manifest` | choose_objects | manifestDread |
| `rules/engine/live.ts:862` | `pushTriggers` | choose_modes | modesTrigger / modesRangeTrigger card n max |
| `rules/engine/live.ts:895` | `pushTriggers` | order_items | ask.orderTriggers (as orderTriggers) |
| `rules/engine/live.ts:960` | `chooseTargets` | choose_objects | ask.targetPlayer (as targetPlayer) card |
| `rules/engine/live.ts:1233` | `targetsFirst` | choose_objects | ask.targetFor (as targetFor) card |
| `rules/engine/live.ts:1365` | `pickYield` | choose_option | colourFor / whichMana card |
| `rules/engine/live.ts:1800` | `cast` | choose_option | castWhich side card |
| `rules/engine/live.ts:1853` | `cast` | pay | kickModes card |
| `rules/engine/live.ts:1862` | `cast` | choose_modes | modes / modesRange / modesEntwine card n max |
| `rules/engine/live.ts:1879` | `cast` | number | ask.chooseX (as chooseX) card |
| `rules/engine/live.ts:1887` | `cast` | number | kickTimes card |
| `rules/engine/live.ts:1888` | `cast` | pay | ask.kick (as kick) card |
| `rules/engine/live.ts:1900` | `cast` | choose_objects | bargain card |
| `rules/engine/live.ts:1908` | `cast` | choose_objects | gift card |
| `rules/engine/live.ts:2415` | `turnFaceUp` | choose_option | faceUpCost card; options |
| `rules/engine/live.ts:2445` | `unlock` | choose_option | unlockDoor card |
| `rules/engine/live.ts:2588` | `payCosts` | choose_option | counterFor card |
| `rules/engine/live.ts:2639` | `payCosts` | choose_objects | untapFor n card |
| `rules/engine/live.ts:2647` | `payCosts` | choose_option | payWhich card; options |
| `rules/engine/live.ts:2774` | `activate` | number | ask.chooseX (as chooseX) card |
| `rules/engine/live.ts:2796` | `activate` | choose_modes | modes / modesRange card n max |
| `rules/engine/live.ts:3080` | `resolveTop` | resolve | copies the question: copy `ask` too |
| `rules/engine/live.ts:3459` | `nextStep` | combat | copies the question: copy `ask` too |
| `rules/engine/live.ts:3782` | `askAttackers` | choose_objects | ask.attack / ask.attackWho (as attack / attackWho) whom; `problem` |
| `rules/engine/live.ts:3790` | `askAttackers` | choose_option | attackWhom; options allAttack, splitUp |
| `rules/engine/live.ts:3799` | `askAttackers` | divide | attackSplit n card |
| `rules/engine/live.ts:3806` | `askAttackers` | choose_option | ask.attacksWhom (as attacksWhom) card |
| `rules/engine/live.ts:3840` | `askAttackers` | pay | attackCost cost card whom source |
| `rules/engine/live.ts:3900` | `askBlockers` | choose_objects | ask.block (as block); `problem`, `told` |
| `rules/engine/live.ts:3908` | `askBlockers` | divide | blockSplit n card |
| `rules/engine/live.ts:3927` | `askBlockers` | choose_objects | blocksMany card max |
| `rules/engine/live.ts:3931` | `askBlockers` | choose_option | ask.blocksWhich (as blocksWhich) card |
| `rules/engine/replace.ts:521` | `destination` | may | commandInstead card |
| `rules/engine/replace.ts:676` | `entryEvents` | pay | enterUntapped cost card |
| `rules/engine/replace.ts:710` | `entryEvents` | number | entersNumber card |
| `rules/engine/replace.ts:724` | `entryEvents` | choose_objects | entersOpponent / entersPlayer card |
| `rules/engine/replace.ts:731` | `entryEvents` | choose_option | entersOne / entersColour / entersType card (else entersWord with w:what) |
| `rules/engine/replace.ts:752` | `entryEvents` | choose_objects | entersCopy / entersCopyMay card |
| `rules/engine/run.ts:829` | `settle` | choose_objects | legend card |
| `rules/engine/run.ts:837` | `settle` | may | commandFrom card zone |
| `rules/engine/turn.ts:248` | `advance` | choose_objects | ask.handSize (as handSize) n max; `why` list |
| `rules/stack/resolve.ts:1076` | `resolveItem` | number | whatX card |
| `rules/stack/resolve.ts:1201` | `resolveItem` | number | manaSpent card |
| `rules/stack/resolve.ts:2041` | `oneEffect` | roll | discardRandom of |
| `rules/stack/resolve.ts:2051` | `oneEffect` | choose_objects | discard n |
| `rules/stack/resolve.ts:2575` | `oneEffect` | choose_option | creatureType card |
| `rules/stack/resolve.ts:2795` | `oneEffect` | order_library | scry / surveil n |
| `rules/stack/resolve.ts:2873` | `oneEffect` | choose_objects | discardFor card n (discardKind when a kind is asked) |
| `rules/stack/resolve.ts:3010` | `oneEffect` | choose_option | chooseOne card |
| `rules/stack/resolve.ts:3098` | `oneEffect` | order_items | orderTop card |
| `rules/stack/resolve.ts:3179` | `oneEffect` | dig | orderBottom |
| `rules/stack/resolve.ts:3192` | `oneEffect` | roll | roll sides |
| `rules/stack/resolve.ts:3213` | `oneEffect` | may | castExileFree card (castExileFreeHaste) |
| `rules/stack/resolve.ts:3242` | `oneEffect` | may | castFree card |
| `rules/stack/resolve.ts:3272` | `oneEffect` | may | playFree card |
| `rules/stack/resolve.ts:3324` | `oneEffect` | choose_objects | castOneFree |
| `rules/stack/resolve.ts:3890` | `oneEffect` | choose_option | chooseColour / creatureType / chooseWord card |
| `rules/stack/resolve.ts:3926` | `oneEffect` | choose_objects | chooseOpponent / choosePlayer card |
| `rules/stack/resolve.ts:3938` | `oneEffect` | choose_option | chooseColour / creatureType / chooseWord card |

### Stage 2: a new key with simple values (65)

| Where | Function | Kind | Key and values |
|---|---|---|---|
| `rules/engine/keywordAbilities.ts:523` | `devourEvents` | choose_objects | devour card n quality |
| `rules/engine/keywordAbilities.ts:723` | `champion` | choose_objects | champion card quality |
| `rules/engine/keywordAbilities.ts:746` | `cumulative upkeep` | pay | upkeepAdd card mana n |
| `rules/engine/keywordAbilities.ts:754` | `cumulative upkeep` | pay | upkeepPay card cost n |
| `rules/engine/keywordAbilities.ts:804` | `fabricate` | choose_option | fabricate n; options |
| `rules/engine/keywordAbilities.ts:826` | `myriad` | choose_option | myriad card whom |
| `rules/engine/keywordActions.ts:117` | `keywordAction` | choose_objects | cascadeLand source card/n tapped |
| `rules/engine/keywordActions.ts:128` | `keywordAction` | choose_objects | cascadeCast source mv n card |
| `rules/engine/keywordActions.ts:148` | `keywordAction` | choose_objects | hideaway card |
| `rules/engine/keywordActions.ts:256` | `keywordAction` | choose_objects | amassArmy |
| `rules/engine/keywordActions.ts:339` | `keywordAction` | choose_objects | manifestHand n max |
| `rules/engine/keywordActions.ts:400` | `keywordAction` | choose_objects | blight n |
| `rules/engine/keywordActions.ts:429` | `keywordAction` | choose_objects | discover n card |
| `rules/engine/keywordActions.ts:453` | `keywordAction` | choose_objects | recruit |
| `rules/engine/keywordActions.ts:476` | `keywordAction` | choose_objects | bolster n |
| `rules/engine/keywordActions.ts:666` | `venture` | choose_option | ventureRoom dungeon |
| `rules/engine/keywordActions.ts:677` | `venture` | choose_option | ventureDungeon |
| `rules/engine/live.ts:531` | `openingHands` | may | openingBattlefield card extra |
| `rules/engine/live.ts:539` | `openingHands` | choose_objects | openingExile card n |
| `rules/engine/live.ts:817` | `permissionFor` | may | castPermission card zone |
| `rules/engine/live.ts:945` | `chooseTargets` | choose_objects | targetPlayers card (opponents) |
| `rules/engine/live.ts:1091` | `ninjutsu` | choose_objects | ninjutsu card |
| `rules/engine/live.ts:1373` | `pickYield` | number | manaHowMany card n sym |
| `rules/engine/live.ts:1503` | `payMana` | pay | phyrexian what colour |
| `rules/engine/live.ts:1917` | `cast` | pay | offspring card cost |
| `rules/engine/live.ts:1950` | `cast` | number | replicate card cost |
| `rules/engine/live.ts:1965` | `cast` | choose_objects | conspire card |
| `rules/engine/live.ts:1978` | `cast` | number | squad card cost |
| `rules/engine/live.ts:2005` | `cast` | choose_objects | offering card quality |
| `rules/engine/live.ts:2035` | `cast` | choose_objects | emerge card quality |
| `rules/engine/live.ts:2054` | `cast` | choose_objects | sneak card |
| `rules/engine/live.ts:2477` | `payCosts` | number | howMuch card what |
| `rules/engine/live.ts:2563` | `payCosts` | choose_objects | exileCards card op n |
| `rules/engine/live.ts:2581` | `payCosts` | choose_objects | removeCounters card n counter |
| `rules/engine/live.ts:2669` | `payCosts` | choose_objects | waterbend card cost |
| `rules/engine/live.ts:2695` | `payCosts` | choose_objects | crew / station card n |
| `rules/engine/replace.ts:334` | `replaceEvents` | choose_option | tokensReplaceFirst n card |
| `rules/engine/replace.ts:482` | `replaceEvents` | choose_option | drawReplace n |
| `rules/engine/replace.ts:498` | `replaceEvents` | may | drawReplaceMay source n |
| `rules/engine/replace.ts:583` | `destination` | choose_option | graveyardReplace card |
| `rules/engine/replace.ts:718` | `entryEvents` | choose_objects | entersPlayers card n |
| `rules/engine/replace.ts:794` | `entryEvents` | choose_objects | entersAttach card |
| `rules/engine/run.ts:252` | `enchantPlayers` | choose_objects | enchantPlayer card |
| `rules/stack/resolve.ts:998` | `resolveItem` | number | manaSpentOn card other |
| `rules/stack/resolve.ts:1607` | `resolveItem` | choose_objects | entersAttacking card |
| `rules/stack/resolve.ts:1679` | `resolveItem` | choose_objects | tokensAttacking card token n |
| `rules/stack/resolve.ts:1684` | `resolveItem` | choose_option | tokensAttackSame card token n; options allThere, eachToken |
| `rules/stack/resolve.ts:1709` | `resolveItem` | divide | divideAmong card n what |
| `rules/stack/resolve.ts:2144` | `oneEffect` | roll | randomDestroy card list |
| `rules/stack/resolve.ts:2525` | `oneEffect` | choose_option | chooseWord card w |
| `rules/stack/resolve.ts:2613` | `oneEffect` | choose_objects | preventSource card |
| `rules/stack/resolve.ts:3044` | `oneEffect` | dig | castFromThese card n |
| `rules/stack/resolve.ts:3164` | `oneEffect` | may | putThem n zone |
| `rules/stack/resolve.ts:3226` | `oneEffect` | choose_objects | hidWhich card |
| `rules/stack/resolve.ts:3252` | `oneEffect` | may | castExileFreeBy source card |
| `rules/stack/resolve.ts:3268` | `oneEffect` | choose_option | playLandLeft why; options |
| `rules/stack/resolve.ts:3305` | `oneEffect` | may | castFreeBy / playFreeBy source card |
| `rules/stack/resolve.ts:3354` | `oneEffect` | choose_objects | castOfThem card n free |
| `rules/stack/resolve.ts:3564` | `oneEffect` | number | manaSplit card n syms sym |
| `rules/stack/resolve.ts:3651` | `oneEffect` | number | removeHowMany card n counter have |
| `rules/stack/resolve.ts:3665` | `oneEffect` | choose_option | counterFrom card |
| `rules/stack/resolve.ts:3712` | `oneEffect` | number | moveHowMany card counter have |
| `rules/stack/resolve.ts:3744` | `oneEffect` | roll | randomCounter card list |
| `rules/stack/resolve.ts:3859` | `oneEffect` | choose_objects | revealN card n |
| `rules/stack/resolve.ts:4066` | `oneEffect` | choose_objects | nowAttacks source card |

### Stage 3: sentences built from other sentences (29)

These put in words made by `specWords`, `conditionWords`, `effectWords`, `verbWith`, `costSentence` or `groupWords`. Each of those needs a twin that returns `AskParam`s, or the question stays in English. They are the largest part of the work and should come last; stages 1 and 2 do not depend on them.

| Where | Function | Kind | Key and values |
|---|---|---|---|
| `rules/engine/keywordActions.ts:52` | `inChosenOrder` | order_items | orderCards verb |
| `rules/engine/live.ts:989` | `choosePlayer` | choose_objects | passes on its caller's ask |
| `rules/engine/live.ts:993` | `choosePlayer` | choose_objects | passes on its caller's ask |
| `rules/engine/live.ts:1312` | `askTargets` | choose_objects | targetSpec card spec |
| `rules/engine/live.ts:1521` | `payMana` | may | tiedMana source mana use what |
| `rules/engine/live.ts:2146` | `cast` | choose_objects | helpPay card (convoke, improvise, delve: one key each) |
| `rules/engine/live.ts:2217` | `cast` | may | manaRider source card what |
| `rules/engine/live.ts:2501` | `payCosts` | choose_objects | costChoose card verb |
| `rules/engine/live.ts:2782` | `activate` | may | activateIf card condition |
| `rules/engine/live.ts:3984` | `askDamage` | divide | divideDamage card n rule; `problem` |
| `rules/engine/live.ts:4001` | `askDamage` | choose_option | combatSummary lines; option dealDamage |
| `rules/engine/replace.ts:162` | `ordered` | choose_option | severalReplace what; options |
| `rules/engine/replace.ts:242` | `plusTokens` | choose_option | tokensReplace what |
| `rules/engine/replace.ts:879` | `revealFromHand` | choose_objects | revealFor card spec why |
| `rules/stack/resolve.ts:1011` | `resolveItem` | may | isItTrue card condition |
| `rules/stack/resolve.ts:1240` | `resolveItem` | choose_objects | chooseSpec card spec |
| `rules/stack/resolve.ts:1534` | `resolveItem` | choose_objects | verbOfThem card verb n spec |
| `rules/stack/resolve.ts:1569` | `resolveItem` | choose_objects | verbSpec card verb n spec |
| `rules/stack/resolve.ts:1836` | `resolveItem` | may | isItTrue card condition |
| `rules/stack/resolve.ts:1975` | `resolveItem` | choose_objects | newTarget what rule |
| `rules/stack/resolve.ts:2205` | `oneEffect` | choose_objects | keepOne (variable) |
| `rules/stack/resolve.ts:2697` | `oneEffect` | search | searchFor spec total |
| `rules/stack/resolve.ts:2759` | `oneEffect` | may | putWhere card what where |
| `rules/stack/resolve.ts:2853` | `oneEffect` | pay | payFor / payOrCountered / paySentence card cost |
| `rules/stack/resolve.ts:2927` | `oneEffect` | may | collectEvidence / mayEffect card effects |
| `rules/stack/resolve.ts:3077` | `oneEffect` | dig | lookTop card n take rest |
| `rules/stack/resolve.ts:3875` | `oneEffect` | dig | lookAt card whose zone |
| `rules/stack/resolve.ts:3916` | `oneEffect` | number | (variable) numberFor |
| `rules/stack/resolve.ts:4088` | `resolveItem` | may | mayEffect card effects targets |

## 5. Order of work, after the merge

1. Add `ask?` and `optionAsks?` to `Question` and to `Pending`, and copy them wherever `text` is copied (`resolveTop`, `nextStep`, the replay question).
2. Stage 1, with a test that plays each question and checks that `renderAsk(q.ask)` in English equals `askWords(q.text)`.
3. Stage 2, with the new words in both languages. The same test applies.
4. Stage 3, one word builder at a time, starting with `specWords` (targets and searches are asked most often).
