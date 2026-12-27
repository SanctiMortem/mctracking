# Class "words": questions, stack lines, notes and log lines

Line numbers are those of commit 7fe29988 (another session was editing resolve.ts and words.ts while this ran; its uncommitted lines move resolve.ts by +6 after ~3300).

## What "all" means here

- Questions: `kind: '(may|pay|choose_objects|order_library|choose_option|search|number|dig|roll|choose_modes|order_items|divide)'` with a `text` on the same line, in resolve, live, replace, run, combat, turn, drawInstead, keywordActions, keywordAbilities: 188 sites (script `try/words-index.py`). drawInstead has none of its own with text on the line. An `askKey(` line that isn't one of these is an option or a part of a text and is counted with its question.
- Notes: `notes.push(`, `.note(`, `say(`, `said.push(`: 235 lines. Instructions left to the players: `manual(`: 282 lines (resolve 223, keywordActions 50, keywordAbilities 9).
- Log lines: the 45 event cases of game/describe.ts, which game/logText.ts prints.
- Sentences: the 193 `case` lines of rules/stack/words.ts, and `rules/scripts/clauses/unsaid.ts` over the deck records.
- Scenes: `try/words-final.ts` (output `words-final.out`; its scene names F1–F18 are the script's own, `words.faults.json` ties each fault to its scene), `try/words-3.ts` to `words-9.ts`. FAULT-19 is seen in the sentences the records make, not in a play.
- Read by the text, not by a play, unless the row names a FAULT. Not opened: the code of resolve.ts 140–1290 and 1725–1994 beyond the sites listed, so what those lines pass into a text is not vouched for. scenarios.ts, sandbox.ts and rules/ai left out as told.
- The English `text` was checked. The Spanish words (askSpanish.ts) come from the same `ask` data and were not checked.

## Questions, one row each

| file:line | function | what it says | verdict | why |
|---|---|---|---|---|
| rules/stack/resolve.ts:1361 | shuffleNow | may: ${seatName(seat)}: put ${name} in the command zone instead? (9 | safe | says what a yes does; no cost hidden |
| rules/stack/resolve.ts:1410 | shuffleNow | number: ${seatName(me)}: ${srcName} — how much mana was spent to cast  | safe | number and use in the text |
| rules/stack/resolve.ts:1423 | shuffleNow | may: ${seatName(me)}: ${srcName} — is it true that ${conditionWords | safe | says what a yes does; no cost hidden |
| rules/stack/resolve.ts:1498 | amount | number: ${seatName(me)}: what was X for ${srcName}?, ask: askKey('what | safe | number and use in the text |
| rules/stack/resolve.ts:1663 | amount | number: ${seatName(me)}: how much mana did you spend to cast ${srcName | safe | number and use in the text |
| rules/stack/resolve.ts:1699 | chosenQuestion | choose_objects: ${seatName(me)}: ${srcName} — ${en}, | safe | purpose in the text |
| rules/stack/resolve.ts:2117 | objects | choose_objects: ${seatName(chooser)}: ${srcName} — ${verbWith(verb, n === 1 ?  | FAULT-2, FAULT-7 | no rider past exile/bounce; effect, duration, controller dropped |
| rules/stack/resolve.ts:2143 | objects | choose_objects: ${seatName(chooser)}: ${srcName} — ${verbWith(verb, wanted, n  | FAULT-2, FAULT-7 | no rider past exile/bounce; effect, duration, controller dropped |
| rules/stack/resolve.ts:2177 | objects | choose_objects: ${seatName(chooser)}: ${srcName} — ${verbWith(verb, wanted, n  | FAULT-2, FAULT-7 | no rider past exile/bounce; effect, duration, controller dropped |
| rules/stack/resolve.ts:2240 | attackWhom | choose_objects: ${seatName(me)}: ${srcName} — ${names // 'it'} ${entering.leng | unsure | objInfo name or 'it': a face-down attacker may read "it", not played |
| rules/stack/resolve.ts:2315 | tokensEnterAttacking | choose_objects: ${seatName(seat)}: ${srcName} — the ${name} token${count > 1 & | safe | purpose in the text |
| rules/stack/resolve.ts:2320 | tokensEnterAttacking | choose_option: ${seatName(seat)}: ${srcName} — the ${count} ${name} tokens: d | safe | options differ and say themselves |
| rules/stack/resolve.ts:2353 | divideAmong | divide: ${seatName(me)}: ${srcName} — divide ${total} ${what} (at leas | safe | total, minimum and public names |
| rules/stack/resolve.ts:2535 | condition | may: ${seatName(me)}: ${srcName} — is it true that ${conditionWords | safe | says what a yes does; no cost hidden |
| rules/stack/resolve.ts:2723 | payRest | choose_option: ${seatName(seat)}: ${srcName} — how do you pay?, ask: askKey(' | safe | options differ and say themselves |
| rules/stack/resolve.ts:2740 | payRest | choose_objects: ${seatName(seat)}: ${srcName} — remove ${n === 1 ? a ${c.count | safe | purpose in the text |
| rules/stack/resolve.ts:2750 | payRest | choose_objects: ${seatName(seat)}: ${srcName} — ${words}, ask: askKey('payCost | safe | purpose in the text |
| rules/stack/resolve.ts:2793 | payment | choose_option: q.text, ask: q.ask, optionAsks: [...options.map((o) => askKey( | unsure | text built elsewhere (variable), not followed |
| rules/stack/resolve.ts:2836 | payment | pay: words.text, ask: words.ask, ...(q.buys ? { buys: q.buys } : {} | safe | cost and result in the text |
| rules/stack/resolve.ts:2854 | formFor | choose_option: ${seatName(seat)}: cast which face of ${def!.name}? (712.8b),  | safe | options differ and say themselves |
| rules/stack/resolve.ts:2877 | castPayment | may: text (variable) | unsure | castPayment throws without known(): cards drawn or revealed before may not be shown, not played |
| rules/stack/resolve.ts:2878 | castPayment | pay: text (variable) | unsure | castPayment throws without known(): cards drawn or revealed before may not be shown, not played |
| rules/stack/resolve.ts:3100 | newTargetsFor | choose_objects: ${seatName(seat)}: new target for ${what}${many // forced ?  i | unsure | one target, not forced: the present target isn't in the text; keeping it may be a button on the phone |
| rules/stack/resolve.ts:3215 | case 'mill' | dig: ${seatName(seat)}: order the rest for the bottom, ask: askKey( | safe | cards shown, nothing depends on the order said |
| rules/stack/resolve.ts:3256 | case 'discard' | roll: ${seatName(seat)}: discard a card at random (1 of ${left.lengt | safe | die and its use shown |
| rules/stack/resolve.ts:3266 | case 'discard' | choose_objects: ${seatName(seat)}: discard ${n === 1 ? 'a card' : ${n} cards}, | FAULT-2 | no rider |
| rules/stack/resolve.ts:3359 | case 'destroy' | roll: ${seatName(me)}: ${srcName} — roll to destroy one of ${list.le | safe | die and its use shown |
| rules/stack/resolve.ts:3426 | case 'sacrifice_rest' | choose_objects: must && max === 1 ? words.replace(' keep one ', ' keep ') : wo | safe | purpose in the text |
| rules/stack/resolve.ts:3761 | case 'grant' | choose_option: ${seatName(me)}: ${srcName} — choose a ${m[1].toLowerCase()},  | unsure | choice inside grant/becomes: use not in the text, not played |
| rules/stack/resolve.ts:3816 | case 'becomes' | choose_option: ${seatName(me)}: ${srcName} — choose a creature type, ask: ask | unsure | choice inside grant/becomes: use not in the text, not played |
| rules/stack/resolve.ts:3857 | case 'prevent_damage' | choose_objects: ${seatName(me)}: ${srcName} — choose a source: the next damage | FAULT-4 | `then` unsaid |
| rules/stack/resolve.ts:3926 | case 'search_library' | may: ${seatName(seat)}: ${srcName} — ${effectsWords(does, to)}?, as | safe | says what a yes does; no cost hidden |
| rules/stack/resolve.ts:3945 | case 'search_library' | choose_option: ${seatName(seat)}: ${srcName} — search where?, ask: askKey('se | safe | options differ and say themselves |
| rules/stack/resolve.ts:3975 | case 'search_library' | search: ${seatName(seat)}: ${srcName} — search your ${e.alsoFrom?.leng | FAULT-19 | reveal unsaid; the rest is said |
| rules/stack/resolve.ts:4043 | case 'move' | may: ${seatName(me)}: ${srcName} — put ${what} ${where}?, ask: askK | safe | says what a yes does; no cost hidden |
| rules/stack/resolve.ts:4060 | case 'move' | order_items: top ? ${seatName(seat)}: ${srcName} — put them back on top in  | safe | labels built with numbers and public names |
| rules/stack/resolve.ts:4095 | case 'surveil' | order_library: ${seatName(seat)}: ${e.kind} ${n}, ask: askKey(e.kind, { n })  | safe | the action is its own name; both piles on the phone |
| rules/stack/resolve.ts:4232 | case 'may' | may: collectsEvidence(e.effects) ? ${seatName(who[0])}: ${srcName}  | FAULT-9 | what X does |
| rules/stack/resolve.ts:4289 | case 'for_each' | choose_objects: text (variable) | unsure | text built elsewhere (variable), not followed |
| rules/stack/resolve.ts:4341 | case 'piles' | choose_objects: ${seatName(by[0])}: ${srcName} — separate these into two piles | FAULT-5 | fate of the piles; "that player" said to that player |
| rules/stack/resolve.ts:4345 | case 'piles' | choose_option: ${seatName(who[0])}: ${srcName} — choose a pile: ${does}, | FAULT-5 | fate of the piles; "that player" said to that player |
| rules/stack/resolve.ts:4369 | case 'choose_one' | choose_option: ${seatName(who[0])}: ${srcName} — choose one, ask: askKey('cho | safe | options differ and say themselves |
| rules/stack/resolve.ts:4401 | case 'dig' | dig: ${seatName(seat)}: ${srcName} — ${castable.length ? cast one o | safe | cards shown, nothing depends on the order said |
| rules/stack/resolve.ts:4435 | case 'dig' | dig: ${seatName(seat)}: ${onlyLook ? ${srcName} — look at the top $ | FAULT-18 | face down, may cast |
| rules/stack/resolve.ts:4450 | case 'dig' | order_items: ${seatName(seat)}: ${srcName} — put them back on top in which  | safe | labels built with numbers and public names |
| rules/stack/resolve.ts:4519 | case 'reveal_until' | may: ${seatName(seat)}: put ${hits.length > 1 ? 'them' : 'it'} ${e. | FAULT-17 | card not named |
| rules/stack/resolve.ts:4534 | case 'reveal_until' | dig: ${seatName(seat)}: order the rest for the bottom, ask: askKey( | safe | cards shown, nothing depends on the order said |
| rules/stack/resolve.ts:4547 | case 'roll_die' | roll: ${seatName(who[0])}: roll a d${e.sides}, ask: askKey('roll', { | safe | die and its use shown |
| rules/stack/resolve.ts:4592 | case 'cast_free' | may: ${seatName(seat)}: cast ${called // 'it'} from exile without p | safe | says what a yes does; no cost hidden |
| rules/stack/resolve.ts:4605 | case 'cast_free' | choose_objects: ${seatName(seat)}: ${srcName} — which of the cards it hid?, as | safe | purpose in the text |
| rules/stack/resolve.ts:4623 | case 'cast_free' | choose_objects: ${seatName(seat)}: ${srcName} — cast ${max === 1 ? 'one' : 'an | unsure | same shape as FAULT-6, not played |
| rules/stack/resolve.ts:4632 | case 'cast_free' | may: ${seatName(caster)}: cast ${o?.name // 'the exiled card'} with | safe | says what a yes does; no cost hidden |
| rules/stack/resolve.ts:4642 | case 'cast_free' | may: ${seatName(seat)}: ${srcName} — cast ${o?.name // 'that card'} | safe | says what a yes does; no cost hidden |
| rules/stack/resolve.ts:4660 | case 'cast_free' | choose_option: ${seatName(seat)}: play the exiled card without paying its man | safe | options differ and say themselves |
| rules/stack/resolve.ts:4664 | case 'cast_free' | may: ${seatName(seat)}: play ${o?.name // 'the exiled card'} withou | safe | says what a yes does; no cost hidden |
| rules/stack/resolve.ts:4702 | case 'cast_free' | may: ${seatName(seat)}: ${srcName} — ${e.mode === 'play' ? 'play' : | safe | says what a yes does; no cost hidden |
| rules/stack/resolve.ts:4721 | case 'cast_free' | choose_objects: ${seatName(seat)}: cast one of these without paying its mana c | safe | purpose in the text |
| rules/stack/resolve.ts:4756 | case 'impulse' | choose_objects: ${seatName(who[0])}: ${srcName} — ${e.mode === 'play' && playa | FAULT-6 | no "if you don't"; exiled cards not shown |
| rules/stack/resolve.ts:5019 | case 'add_mana' | choose_option: ${seatName(seat)}: ${srcName} — add ${total === 1 ? 'one mana' | safe | options differ and say themselves |
| rules/stack/resolve.ts:5037 | case 'add_mana' | number: ${seatName(seat)}: ${srcName} — ${left} mana in any combinatio | safe | number and use in the text |
| rules/stack/resolve.ts:5146 | case 'remove_counters' | number: ${seatName(me)}: ${srcName} — remove how many ${k} counters fr | FAULT-11 | "it" for a face-down permanent |
| rules/stack/resolve.ts:5161 | case 'remove_counters' | choose_option: ${seatName(me)}: remove which counter from ${objInfo(table, ii | FAULT-11 | "it" for a face-down permanent |
| rules/stack/resolve.ts:5213 | case 'move_counters' | number: ${seatName(me)}: move how many ${k} counters from ${objInfo(ta | FAULT-11 | "it" for a face-down permanent |
| rules/stack/resolve.ts:5245 | case 'random_counter' | roll: ${seatName(me)}: ${srcName} — a counter at random: roll a d${k | safe | die and its use shown |
| rules/stack/resolve.ts:5363 | case 'reveal' | choose_option: ${seatName(seat)}: ${srcName} — reveal which card?, ask: askKe | unsure | what the reveal decides is not said; not played |
| rules/stack/resolve.ts:5375 | case 'reveal' | choose_objects: ${seatName(seat)}: ${srcName} — reveal ${n === 1 ? 'a card' :  | unsure | what the reveal decides is not said; not played |
| rules/stack/resolve.ts:5414 | case 'search_player' | dig: ${seatName(seat)}: ${srcName} — search ${seatName(owner)}'s ${ | safe | cards shown, nothing depends on the order said |
| rules/stack/resolve.ts:5437 | case 'look_at' | dig: ${seatName(who[0])}: ${srcName} — look at the face-down card${ | safe | cards shown, nothing depends on the order said |
| rules/stack/resolve.ts:5445 | case 'look_at' | dig: ${seatName(who[0])}: ${srcName} — look at ${e.what === 'hand'  | safe | cards shown, nothing depends on the order said |
| rules/stack/resolve.ts:5460 | case 'choose' | choose_option: ${seatName(seat)}: ${srcName} — choose a ${e.choice.replace(/_ | FAULT-1 | use not said |
| rules/stack/resolve.ts:5472 | case 'choose' | number: ${seatName(seat)}: ${srcName} — choose a number in secret (all | unsure | secret number: same shape as FAULT-1, not played |
| rules/stack/resolve.ts:5503 | case 'choose' | number: text (variable) | FAULT-1, FAULT-9 | use not said |
| rules/stack/resolve.ts:5513 | case 'choose' | choose_objects: ${seatName(seat)}: ${srcName} — choose ${e.choice === 'opponen | FAULT-1 | use not said |
| rules/stack/resolve.ts:5525 | case 'choose' | choose_option: ${seatName(seat)}: ${srcName} — choose a ${e.choice.replace(/_ | FAULT-1 | use not said |
| rules/stack/resolve.ts:5678 | case 'reselect_attack_target' | choose_objects: ${seatName(me)}: ${srcName} — ${objInfo(table, iid)?.name // ' | unsure | objInfo name or 'it': a face-down attacker may read "it", not played |
| rules/stack/resolve.ts:5707 | case 'reselect_attack_target' | may: ${seatName(me)}: ${srcName}${about ?  (${about}) : ''} — ${eff | safe | says what a yes does; no cost hidden |
| rules/engine/live.ts:674 | openingHands | may: ${p.name}: begin the game with ${b.name} on the battlefield${e | safe | says what a yes does; no cost hidden |
| rules/engine/live.ts:682 | openingHands | choose_objects: ${p.name}: ${b.name} — exile ${n === 1 ? 'a card' : ${n} cards | safe | purpose in the text |
| rules/engine/live.ts:1003 | checkBattles | choose_objects: ${this.table.players[c.controller]?.name}: ${nameOfCard(this.t | safe | purpose in the text |
| rules/engine/live.ts:1216 | permissionFor | may: ${this.table.players[seat]?.name}: nothing the engine sees let | safe | says what a yes does; no cost hidden |
| rules/engine/live.ts:1263 | pushTriggers | choose_modes: ${this.table.players[t.controller]?.name}: choose ${modal.min  | safe | the modes are the words |
| rules/engine/live.ts:1317 | pushTriggers | order_items: ${this.table.players[seat]?.name}: order your triggers — the f | safe | labels built with numbers and public names |
| rules/engine/live.ts:1393 | announceDivision | divide: ${who}: ${item.source.name} — divide ${d.total} ${d.what} amon | safe | total, minimum and public names |
| rules/engine/live.ts:1449 | playerTargets | choose_objects: ${this.table.players[item.controller]?.name}: ${item.source.na | FAULT-20 | what happens to the player |
| rules/engine/live.ts:1463 | playerTargets | choose_objects: ${this.table.players[item.controller]?.name}: ${item.source.na | FAULT-20 | what happens to the player |
| rules/engine/live.ts:1504 | choosePlayer | choose_objects: ${this.table.players[controller]?.name} — ${text}, ask, ...(tr | safe | purpose in the text |
| rules/engine/live.ts:1508 | choosePlayer | choose_objects: ${this.table.players[controller]?.name} — ${text}, ask, ...(tr | safe | purpose in the text |
| rules/engine/live.ts:1617 | ninjutsu | choose_objects: ${who}: ninjutsu for ${name} — return which unblocked attacker | safe | purpose in the text |
| rules/engine/live.ts:1788 | targetsFirst | choose_objects: ${this.table.players[item.controller]?.name}: choose a target  | FAULT-3 (else safe) | says what for, with numbers; only a leading "if you do" is wrong |
| rules/engine/live.ts:1926 | askTargets | choose_objects: text (variable) | FAULT-3 (else safe) | says what for, with numbers; only a leading "if you do" is wrong |
| rules/engine/live.ts:2006 | pickYield | choose_option: labels ? ${who}: ${name}, choose a colour : ${who}: ${name} —  | safe | options differ and say themselves |
| rules/engine/live.ts:2014 | pickYield | number: ${who}: ${name} — how many of the ${left} mana are {${k}}?, as | safe | number and use in the text |
| rules/engine/live.ts:2198 | payMana | pay: ${who}: ${what} — pay 2 life for {${colour}/P}${which} instead | safe | cost and result in the text |
| rules/engine/live.ts:2215 | payMana | may: ${this.table.players[seat]?.name}: ${t.source} made ${poolText | safe | says what a yes does; no cost hidden |
| rules/engine/live.ts:2497 | cast | choose_option: ${this.table.players[seat]?.name}: cast which face of ${whole. | safe | options differ and say themselves |
| rules/engine/live.ts:2619 | cast | choose_option: ${who}: cast which ${isRoom ? 'door' : isAdventure ? 'part' :  | safe | options differ and say themselves |
| rules/engine/live.ts:2682 | cast | pay: ${who}: kick ${def.name}? (kicked, it may have more of its mod | FAULT-10 | what the kick gives |
| rules/engine/live.ts:2693 | cast | choose_modes: ${who}: choose ${entwine ? ${modal.min === modal.max ? modal.m | safe | the modes are the words |
| rules/engine/live.ts:2710 | cast | number: ${who}: choose X for ${def.name}, ask: askKey('chooseX', { nam | unsure | "choose X" without what X does; phone may show the card, not played |
| rules/engine/live.ts:2718 | cast | number: ${who}: how many times is ${def.name} kicked?, ask: askKey('ki | FAULT-10 | what the kick gives |
| rules/engine/live.ts:2719 | cast | pay: ${who}: kick ${def.name}?, ask: askKey('kick', { name: def.nam | FAULT-10 | what the kick gives |
| rules/engine/live.ts:2731 | cast | choose_objects: ${who}: bargain ${def.name}? Sacrifice an artifact, enchantmen | unsure | bargain / gift: what it gives is not said, not played |
| rules/engine/live.ts:2739 | cast | choose_objects: ${who}: ${def.name} — promise which opponent the gift? (702.17 | unsure | bargain / gift: what it gives is not said, not played |
| rules/engine/live.ts:2748 | cast | pay: ${who}: pay ${def.name}'s offspring cost ${offspringMana}? (Wh | safe | cost and result in the text |
| rules/engine/live.ts:2782 | cast | number: ${who}: ${def.name} — replicate ${m}: pay it how many times? ( | safe | number and use in the text |
| rules/engine/live.ts:2797 | cast | choose_objects: ${who}: ${def.name} — conspire: tap two untapped creatures you | safe | purpose in the text |
| rules/engine/live.ts:2810 | cast | number: ${who}: ${def.name} — squad ${squad.param ?? ''}: pay it how m | safe | number and use in the text |
| rules/engine/live.ts:2839 | cast | choose_objects: ${who}: ${def.name} — sacrifice which ${kw('offering')!.param} | safe | purpose in the text |
| rules/engine/live.ts:2863 | cast | choose_option: ${who}: ${def.name} — pay which?, ask: askKey('payWhich', { ca | safe | options differ and say themselves |
| rules/engine/live.ts:2897 | cast | choose_objects: ${who}: emerge ${def.name} — sacrifice which ${altPick.emergeF | safe | purpose in the text |
| rules/engine/live.ts:2916 | cast | choose_objects: ${who}: sneak ${def.name} — return which unblocked attacker to | safe | purpose in the text |
| rules/engine/live.ts:3037 | cast | choose_objects: ${who}: ${def.name} — ${help.text}, ask: askKey(help.keyword,  | safe | purpose in the text |
| rules/engine/live.ts:3150 | cast | may: ${who}: ${sp.source}'s mana paid for ${castName}. Is it ${grou | safe | says what a yes does; no cost hidden |
| rules/engine/live.ts:3413 | turnFaceUp | choose_option: ${this.table.players[seat]?.name}: turn ${was} face up — pay w | safe | options differ and say themselves |
| rules/engine/live.ts:3446 | unlock | choose_option: ${who}: unlock which door of ${def!.name}?, ask: askKey('unloc | safe | options differ and say themselves |
| rules/engine/live.ts:3562 | payCosts | number: ${who}: ${name}, how much ${what}?, ask: askKey('howMuch', { c | safe | number and use in the text |
| rules/engine/live.ts:3574 | payCosts | choose_objects: ${who}: ${verb} for ${name}, ask }) as string[]; | safe | purpose in the text |
| rules/engine/live.ts:3611 | payCosts | choose_objects: ${who}: ${name} — sacrifice ${min ? 'one or more' : 'any numbe | safe | purpose in the text |
| rules/engine/live.ts:3653 | payCosts | choose_objects: ${who}: ${name} — exile which cards?${total ?  (their mana val | safe | purpose in the text |
| rules/engine/live.ts:3671 | payCosts | choose_objects: ${who}: remove ${n} ${c.counter === 'any' ? '' : ${c.counter}  | safe | purpose in the text |
| rules/engine/live.ts:3678 | payCosts | choose_option: ${who}: remove which counter for ${name}?, ask: askKey('counte | safe | options differ and say themselves |
| rules/engine/live.ts:3735 | payCosts | choose_objects: ${who}: behold ${kind}${c.exile ? ' and exile it' : ''} for ${ | safe | purpose in the text |
| rules/engine/live.ts:3767 | payCosts | choose_objects: ${who}: untap ${n} for ${name}, ask: askKey('untapFor', { n, c | safe | purpose in the text |
| rules/engine/live.ts:3777 | payCosts | choose_option: ${who}: ${name} — pay which?, ask: askKey('payWhich', { card:  | safe | options differ and say themselves |
| rules/engine/live.ts:3799 | payCosts | choose_objects: ${who}: ${name} — waterbend ${c.param.trim()}: tap which artif | safe | purpose in the text |
| rules/engine/live.ts:3825 | payCosts | choose_objects: ${who}: ${crewLike ? ${c.name} ${need} — tap creatures with to | safe | purpose in the text |
| rules/engine/live.ts:3906 | activate | number: ${this.table.players[seat]?.name}: choose X for ${b.name}, ask | unsure | "choose X" without what X does; phone may show the card, not played |
| rules/engine/live.ts:3914 | activate | may: ${this.table.players[seat]?.name}: ${b.name} can be activated  | safe | says what a yes does; no cost hidden |
| rules/engine/live.ts:3929 | activate | choose_modes: ${this.table.players[seat]?.name}: choose ${modal.min === moda | safe | the modes are the words |
| rules/engine/live.ts:4186 | payWhileResolving | number: ${this.table.players[seat]?.name}: ${pay.source} — choose X fo | unsure | "choose X" without what X does; phone may show the card, not played |
| rules/engine/live.ts:4722 | resolveTop | choose_option: ${this.table.players[c.seat]?.name}: play ${def.name} which wa | safe | options differ and say themselves |
| rules/engine/live.ts:4778 | nextStep | may: ${this.table.players[seat]?.name}: exert ${nameOfCard(this.tab | unsure | exert: cost said, gain not; not played |
| rules/engine/live.ts:5194 | askAttackers | choose_objects: ${again}${who}: attack${vs ?  ${vs} : ''} with which creatures | safe | purpose in the text |
| rules/engine/live.ts:5202 | askAttackers | choose_option: ${who}: attack whom?, ask: askKey('attackWhom', undefined, cho | safe | options differ and say themselves |
| rules/engine/live.ts:5211 | askAttackers | divide: ${who}: ${n} ${nameOfCard(this.table, group[0])} attack — how  | safe | total, minimum and public names |
| rules/engine/live.ts:5218 | askAttackers | choose_option: ${who}: ${nameOfCard(this.table, iid)} attacks whom?, ask: ask | safe | options differ and say themselves |
| rules/engine/live.ts:5254 | askAttackers | pay: ${who}: pay ${cost} for ${nameOfCard(this.table, a.iid)} to at | safe | cost and result in the text |
| rules/engine/live.ts:5341 | askBlockers | choose_objects: ${again}${told}${who}: block with which creatures?, ask: askKe | safe | purpose in the text |
| rules/engine/live.ts:5349 | askBlockers | divide: ${who}: ${n} ${nameOfCard(this.table, group[0])} block — how m | safe | total, minimum and public names |
| rules/engine/live.ts:5375 | askBlockers | choose_objects: ${who}: ${nameOfCard(this.table, b)} blocks which attackers? ( | safe | purpose in the text |
| rules/engine/live.ts:5379 | askBlockers | choose_option: ${who}: ${nameOfCard(this.table, b)} blocks which attacker?, a | safe | options differ and say themselves |
| rules/engine/live.ts:5451 | askDamage | choose_option: Combat damage${plan.firstStrike ? ' (first strike)' : ''}: ${l | safe | options differ and say themselves |
| rules/engine/replace.ts:196 | remember | choose_option: ${who}: ${what} — several effects change it; which applies fir | safe | options differ and say themselves |
| rules/engine/replace.ts:340 | total | choose_option: ${table.players[ev.seat]?.name}: ${words([{ def: ev.def, count | safe | options differ and say themselves |
| rules/engine/replace.ts:707 | inHand | choose_option: ${who}: you would draw ${count} card${count === 1 ? '' : 's'}  | safe | options differ and say themselves |
| rules/engine/replace.ts:742 | inHand | dig: ${who}: order the rest for the bottom, ask: askKey('orderBotto | safe | cards shown, nothing depends on the order said |
| rules/engine/replace.ts:753 | inHand | may: ${who}: ${src} — replace drawing ${many} card${many === 1 ? '' | unsure | "with its effect" does not say which effect; not played |
| rules/engine/replace.ts:797 | entersInstead | choose_objects: ${who}: ${name} would enter the battlefield — discard ${reveal | safe | purpose in the text |
| rules/engine/replace.ts:820 | destination | may: ${table.players[card.owner]?.name}: put ${nameOf(table, iid)}  | safe | says what a yes does; no cost hidden |
| rules/engine/replace.ts:896 | outcome | choose_option: ${table.players[obj.controller]?.name}: ${nameOf(table, iid)}  | safe | options differ and say themselves |
| rules/engine/replace.ts:964 | charsBefore | choose_objects: ${table.players[c.controller]?.name}: ${nameOf(table, iid)} en | safe | purpose in the text |
| rules/engine/replace.ts:1038 | charsBefore | pay: c.tapped ? ${table.players[c.controller]?.name}: pay ${cost} a | safe | cost and result in the text |
| rules/engine/replace.ts:1078 | charsBefore | number: ${who}: ${nameOf(table, iid)} enters — choose a number, ask: a | FAULT-1 | use not said (1099 played, the others have the same words) |
| rules/engine/replace.ts:1086 | charsBefore | choose_objects: ${who}: ${nameOf(table, iid)} enters — choose ${n} players, as | FAULT-1 | use not said (1099 played, the others have the same words) |
| rules/engine/replace.ts:1092 | charsBefore | choose_objects: ${who}: ${nameOf(table, iid)} enters — choose ${e.choice === ' | FAULT-1 | use not said (1099 played, the others have the same words) |
| rules/engine/replace.ts:1099 | charsBefore | choose_option: ${who}: ${nameOf(table, iid)} enters — choose ${e.choice === ' | FAULT-1 | use not said (1099 played, the others have the same words) |
| rules/engine/replace.ts:1123 | charsBefore | choose_objects: ${table.players[c.controller]?.name}: ${nameOf(table, iid)} en | safe | purpose in the text |
| rules/engine/replace.ts:1169 | charsBefore | choose_objects: ${table.players[c.controller]?.name}: ${nameOf(table, iid)} en | safe | purpose in the text |
| rules/engine/replace.ts:1254 | among | choose_objects: ${table.players[seat]?.name}: reveal ${revealWords(spec, true) | safe | purpose in the text |
| rules/engine/run.ts:279 | armorChosen | choose_option: ${who}: ${publicName(view.table, iid)} would be destroyed — a  | safe | options differ and say themselves |
| rules/engine/run.ts:353 | enchantPlayers | choose_objects: ${out.table.players[c.controller]?.name}: ${publicName(out.tab | safe | purpose in the text |
| rules/engine/run.ts:964 | batch | order_items: ${table.players[seat]?.name}: ${listed} entered at the same ti | safe | labels built with numbers and public names |
| rules/engine/run.ts:1131 | enchantPlayers | choose_objects: ${who}: the legend rule (704.5j). Keep which ${p.name}? The ot | safe | purpose in the text |
| rules/engine/run.ts:1139 | enchantPlayers | may: ${who}: move ${name} from your ${p.from} to the command zone?  | safe | says what a yes does; no cost hidden |
| rules/engine/combat.ts:1296 | key | divide: ${who}: ${g.name} prevents the next ${total} damage to ${whom} | safe | total, minimum and public names |
| rules/engine/turn.ts:283 | skips | choose_objects: ${table.players[seat].name}: discard ${extra} — your maximum h | safe | purpose in the text |
| rules/engine/keywordActions.ts:55 | inChosenOrder | order_items: ${seatName(h, seat)}: ${verb} — in which order? (the first goe | safe | labels built with numbers and public names |
| rules/engine/keywordActions.ts:127 | case 'cascade' | choose_objects: ${seatName(h, h.me)}: ${extra.source} — cascade exiled ${lands | safe | purpose in the text |
| rules/engine/keywordActions.ts:159 | case 'hideaway' | choose_objects: ${seatName(h, h.me)}: hideaway — exile one face down under ${s | safe | purpose in the text |
| rules/engine/keywordActions.ts:207 | case 'populate' | choose_objects: ${seatName(h, h.me)}: populate — choose a creature token to co | safe | purpose in the text |
| rules/engine/keywordActions.ts:270 | case 'amass' | choose_objects: ${seatName(h, seat)}: amass — choose an Army, ask: askKey('ama | unsure | result of the choice (Army counters, Ring-bearer, counter for a nonland, room effects) not in the text; not played |
| rules/engine/keywordActions.ts:353 | case 'manifest dread' | choose_objects: ${seatName(h, seat)}: manifest a card from your hand${(times ? | safe | purpose in the text |
| rules/engine/keywordActions.ts:414 | case 'blight' | choose_objects: ${seatName(h, seat)}: blight ${times} — put ${times} -1/-1 cou | safe | purpose in the text |
| rules/engine/keywordActions.ts:469 | case 'recruit' | choose_objects: ${seatName(h, seat)}: recruit — discard a card (a nonland card | safe | purpose in the text |
| rules/engine/keywordActions.ts:492 | case 'bolster' | choose_objects: ${seatName(h, seat)}: bolster ${times} — which of your creatur | safe | purpose in the text |
| rules/engine/keywordActions.ts:531 | case 'harness' | choose_objects: ${seatName(h, seat)}: the Ring tempts you — which creature is  | unsure | result of the choice (Army counters, Ring-bearer, counter for a nonland, room effects) not in the text; not played |
| rules/engine/keywordActions.ts:655 | playerKinds | choose_objects: ${seatName(h, h.me)}: proliferate — choose any number of perma | safe | purpose in the text |
| rules/engine/keywordActions.ts:678 | connive | choose_objects: ${seatName(h, seat)}: connive — discard ${n}, ask: askKey('con | unsure | result of the choice (Army counters, Ring-bearer, counter for a nonland, room effects) not in the text; not played |
| rules/engine/keywordActions.ts:704 | onField | may: ${seatName(h, seat)}: explore — put ${nameOf(h, top)} into you | FAULT-8 | both answers |
| rules/engine/keywordActions.ts:727 | enter | choose_option: ${seatName(h, seat)}: venture — which room next in ${at.name}? | unsure | result of the choice (Army counters, Ring-bearer, counter for a nonland, room effects) not in the text; not played |
| rules/engine/keywordActions.ts:738 | enter | choose_option: ${seatName(h, seat)}: venture — choose a dungeon, ask: askKey( | unsure | result of the choice (Army counters, Ring-bearer, counter for a nonland, room effects) not in the text; not played |
| rules/engine/keywordActions.ts:750 | manifest | choose_objects: ${seatName(h, seat)}: manifest dread — choose the card to mani | safe | purpose in the text |
| rules/engine/keywordAbilities.ts:533 | byHand | choose_objects: ${table.players[me.controller]?.name}: devour ${param} — as ${ | safe | purpose in the text |
| rules/engine/keywordAbilities.ts:567 | keywordEntryEvents | choose_option: ${table.players[me.controller]?.name}: riot${times > 1 ?  (${k | safe | options differ and say themselves |
| rules/engine/keywordAbilities.ts:740 | champion | choose_objects: ${seatName(h, h.me)}: champion ${e.param} — exile which one? ( | safe | purpose in the text |
| rules/engine/keywordAbilities.ts:762 | champion | pay: ${seatName(h, h.me)}: cumulative upkeep — add ${made.join('')} | safe | cost and result in the text |
| rules/engine/keywordAbilities.ts:838 | fabricate | choose_option: ${seatName(h, h.me)}: fabricate ${n} (702.123a), ask: askKey(' | safe | options differ and say themselves |
| rules/engine/keywordAbilities.ts:867 | myriad | choose_option: ${seatName(h, h.me)}: myriad — create a token copy of ${cardNa | safe | options differ and say themselves |

## Notes

| file:line | function | what it says | verdict | why | lines |
|---|---|---|---|---|---|
| rules/engine/live.ts ~4575 (pump) | resolution note | +N/+N and until when | FAULT-12 | duration of a turn said as "your" | 2 |
| rules/engine/live.ts ~4585–4589 | resolution note | gains / loses / every type | FAULT-12, FAULT-14 | same; `becomes` not told | 3 |
| rules/engine/live.ts ~4591–4597 | resolution note | rules about a player | FAULT-12, FAULT-13 | same; whose creatures | 7 |
| rules/engine/live.ts, the other note()/said lines | live | what the engine did, refused, or left to hand | safe | text of each read; names through publicName/nameOfCard, amounts from the event. Conditions for saying them were read only near the lines quoted here | 126 |
| rules/engine/replace.ts 747 | drawReplacement | whole library revealed, nothing found | unsure | same words as FAULT-16, not played | 1 |
| rules/engine/replace.ts, the rest | replace | which replacement applied, what is left by hand | safe | text read; names public; "do it by hand" where nothing was done | 62 |
| rules/stack/resolve.ts 3220 | reveal_until inside a draw | whole library, nothing found | unsure | same words as FAULT-16, not played | 1 |
| rules/stack/resolve.ts 5210 | move_counters | can't have counters | unsure | objInfo name or 'it': face-down reads "it", not played | 1 |
| rules/stack/resolve.ts, the other say() | resolve | paid / not paid, not cast, no target | safe | text read; names the player and the source | 10 |
| rules/engine/run.ts | run | what happened by a rule | safe | text read; public names and real numbers | 15 |
| rules/engine/keywordAbilities.ts | keywordAbilities | what happened by a rule | safe | text read; public names and real numbers | 3 |
| rules/engine/shields.ts | shields | what happened by a rule | safe | text read; public names and real numbers | 3 |
| rules/engine/combat.ts | combat | what happened by a rule | safe | text read; public names and real numbers | 1 |
| the four files, `manual(` | resolve, keyword actions | an instruction to do a part by hand | unsure | built from the same words as the stack line; most were read with resolve.ts, but not one by one for this class | 282 |
| rules/engine/live.ts ~4575–4598 | resolution note | the overlay events with no line at all | FAULT-15 | extra combat, extra turn, skip, prevention, regeneration, extra land, hand size, delayed, exile instead | – |
| rules/stack/resolve.ts ~4510 | reveal_until | whole library revealed, nothing found | FAULT-16 | "its mana value" when the number is known; written through `manual`, one of the 282 | – |

## Log lines (game/describe.ts, 45 cases)

| case | verdict | why |
|---|---|---|
| tap | dispute D1 | a permanent that enters tapped is logged "Tapped X" |
| move to the battlefield of a resolved spell | dispute D2 | "Cast X" is written when it resolves, after the lines of what was cast in answer |
| move to the top of a library | dispute D3 | scry or surveil with the card kept: "Put X on the top of the library" |
| goad | safe | goaded again is a new effect (played twice) |
| draw, mill, counter, player_counter, poison, attach | safe | live.ts onlyWhatHappened drops or trims them; draw 3 and mill 3 with one card left both say one (played) |
| life, control, transform, reveal | safe | total already 40, control of one's own creature, a card with one face, an empty hand: no line (played) |
| token_create | safe | a token copy reads "Created" (played); an emblem is a past fault, not replayed |
| the other 32 | safe | text read; each prints what its event holds; not played one by one. `names()` stops after three names and says how many more |

## Sentences (rules/stack/words.ts, 193 case lines)

| place | verdict | why |
|---|---|---|
| search_library | FAULT-19 | `reveal` never said (27 deck records) |
| delayed | unsure | an end is said only for `repeatsUntil: end_of_turn`; all 6 deck records have that value: no deck card |
| grant_all | unsure | "an ability" when it has no keywords (25 deck cards); I did not check where a static's words are shown |
| whenWords any_of (533) | unsure | only the first event is said; 46 deck cards have such an event, none seen in a delayed trigger, the only place I know that uses it |
| duration `permanent` on becomes, grant, gain_control | safe | no duration printed means it lasts (611.2a); PLAY_FOR covers play permissions |
| the rest | safe | unsaid.ts over the deck records leaves only defaults (you, 1, "next") |

## Disputes

- D1 (played: Arid Archway, Victimize). One reading: it never became tapped (110.5b, 603.2e), so "Tapped X" names an action that did not happen. The other: the line tells the state, and nobody is misled on the board. "enters tapped" in the same line would settle it.
- D2 (played: a creature spell with a bolt in answer). One reading: casting ended before the answer (601.2i), so the line is late and in the wrong order. The other: the app's log has one line per spell, written once. "X enters the battlefield" would be true at that moment.
- D3 (played: scry 1). One reading: nothing moved. The other: 701.22a says the rest are put on top. "kept it on top" is true in both.

## Closing the class by construction

**What the checks of today miss.**
- `unsaid.ts` sees only effects and conditions of deck records turned into sentences. It never sees a question's text, a note or a log line, nor statics, costs, trigger events or anything inside `token` and `abilities`; a field said once counts as said for that card only.
- `readable words` checks the shape of a line (holes, ids, code words, doubled words). "Choose a number", "from it" and "until your next turn" are all well shaped.
- `log truth` goes from a line to its change. It never goes from a change to a line, so faults 14 and 15 are invisible; it has no case for goad, choose, reveal, transform, search or commander damage. `nothing happens unsaid` looks only at the stack and at lost cards.
- `a question means what it says` compares drawn, milled and revealed cards and equal options. It doesn't look at cards exiled on the way, riders, durations or names.

### Check 1: `the question says what follows`

Construction: new `rules/stack/follows.ts`.
- `answerOf(e: Effect): Answer | null` tells what an effect asks for: `object` (what.quantifier a, another, chosen, up_to, any_number, one_or_more, one_of_those), `cards` (discard, dig, search_library, reveal, impulse until resolution), `value` (choose colour, type, name, number), `player`, `piles`, `yes` (may, pay).
- `reads(e: Effect, a: Answer): boolean` walks the later effect. For `object` and `cards`: quantifier that, one_of_those, chosen_this_way, source_of_that; any `…_this_way` amount or condition; conditions did, did_not, that_is, justMoved, discarded_this_way; whos its_controller, its_owner. For `value`: chosen_type, chosenName, chosen colour, number_chosen. For `player`: chosen_player, that_player.
- `follows(effects, path): Effect[]` returns the later siblings, then those of each parent (ifDo of the `may`, the rest of the item), that read it. A later effect that asks for an answer of the same kind ends the walk for `that`.
- `ask()` gets the path from the resolver (it already knows `i` and the parent) and sets `after` for every kind of question. dependsOnChoice and the special cases `sets` and `after` go away.

Test `__tests__/unit/rules/questionFollows.test.ts`, no play needed: for each deck record and each effect with `answerOf`, build the question through the same function `questionText(effect, path, record)` and require `effectsWords(follows(...))` in it. Known numbers are replaced by `#` on both sides first.
Check in rules/scripts/invariants/questions.ts, for the plays: on a new `pending` of kind resolve, take the item from the stack and `q.path`; each part of `follows` must be in `q.text`, in `q.after`, or in the last question of the same item to the same seat (a "may" that already said it). Allowed out: shuffle, and `drawn` conditions that don't read the answer. Would have caught faults 1, 2, 4, 5, 6, 9, 17, 18.
For cost questions of live.ts (kicker, bargain, gift, X): the same `reads` with `value: 'kicked' | 'bargained' | 'gift' | 'X'` over the spell's effects. For player targets: the slot's effect must be in the text (fault 20).

### Check 2: `every duration is said`

Construction: one table `DURATION_WORDS: Record<Duration | 'end_of_next_turn' | 'resolution', { you: string; named: (who: string) => string }>` in words.ts, no `Partial`. FOR_NOW, PLAY_FOR, LASTS (live.ts), UNTIL (characteristics.ts) and `until` in mayPlayWords become readers of it; a new Duration then doesn't compile without words. `permanent` is '' on purpose, `rest_of_game` is not.
Test over the deck records: every object with a `duration`, `until` or `repeatsUntil` other than permanent: `effectsWords` of the effect holds `DURATION_WORDS[d].you`.
Check for the plays, `rules/scripts/invariants/lasting.ts`: for each entry new in `overlay.effects`, `pumps`, `playerEffects` or may-play grants with `until` d: a line new in `recent` holds the source or the object, and `named(controller's name)`. For the question asked just before about that effect: `q.text` holds the `you` form. A note may not hold the word "your" outside quotation marks. Would have caught faults 7 and 12.

### Check 3: `a face-down object is named by what it is`

Construction: resolve.ts gets `called(iid) = publicName(table, iid, 'a card')`. `objInfo()` stays for rules questions and its result type loses `name` in favour of `printedName`, so a text that uses it no longer compiles.
Lint-like test `faceDownNames.test.ts`: in rules/stack and rules/engine, no line matches `/objInfo\([^)]*\)\??\.name\s*(\|\||\?\?)/`, and no `text:`, `label:`, `say(`, `note(`, `manual(` or `askKey(` line holds `objInfo(`. It starts with an allowed list for hidden-zone names (4047, 4060, 4450: cards the reader is looking at).
Check for the plays: questions carry `about?: string[]`, the objects the sentence speaks of (set at the counter, attack and divide questions). For every face-down id in `about`, `parts` or `items`: the text or label holds `faceDownName(table, iid)`. For every face-down id on the table: no shared text (`pending.text`, `recent`, log line) holds the real name unless a face-up object of that name is in sight or this step turned it up. Two face-down objects in one question must have different labels. Would have caught fault 11.

### Check 4: `a line only for a change, and a line for every change`

(a) No line without change. In `log truth`, before the cases: for each event with `describe(t, e)` not empty, compare `strip(tables[k])` with `strip(tables[k + 1])`, where strip drops `rules`, log fields and art. Equal means a violation, unless the type is one that only shows (reveal, hand_shown, top_revealed, look_top, dice, search, search_library, shuffle, choose, goad, commander_damage) or is a step. A move within a library compares the order, so a scry that keeps the card is reported if D3 is decided that way. For `goad`, `choose` and `commander_damage` compare the overlay instead. For counts, the number in the line must equal the difference (draw, mill and counters do this already; add life and tokens).
(b) No change without a line. For each step with a resolution, diff the overlay before and after: new `effects`, `playerEffects`, `delayed`, `skips`, `extraTurns`, `extraCombat*`. Each new entry needs a line in `recent` or in the log that holds its source's name, and its object's public name when it has one. Entries that belong to a line already there (cast_info, memory, entered, exiled_with, order_choice, hidden) are named in a list with the reason beside each.
Construction for (b): `overlayWords(ev: OverlayEvent, …): string | null` with an exhaustive switch (`never` in the default), used by live.ts in place of the `if` chain of `said`. A new overlay event then doesn't compile until somebody says what the table reads. Would have caught faults 14 and 15.

Faults the four checks would not catch: 3, 8, 13, 16, 19. For 19, make a field that unsaid.ts reports fail the test unless it is in QUIET with a reason; for 16, forbid "its mana value" and its like in any note (numbers are known once something resolved); 3, 8 and 13 need the words written.
