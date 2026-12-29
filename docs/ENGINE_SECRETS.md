# Hidden information, by construction

Three leaks were found by hand in December 2026, each by luck. Since 27 December every private decision has a check: the same step is
played twice with only that secret changed, and everything every other seat and a spectator is sent must be the same to the letter
(`rules/scripts/invariants/secret.ts`, `orderSecret` and `secrets` in `twin.ts`).

What a seat is sent is its log lines, its table events and its view of the table. The view holds the questions, their options, the notes, the
stack and what the engine remembers. The recap, the live show, the event line and the phone's texts are made on the phone from those three, so
nothing has to be compared twice. Push notifications come from the server: they never name a card and say only whom the game waits for, which is in the view.

## How the list is complete

No card and no question is listed in the checks. They work from three facts about any step, so a card added tomorrow is covered on its first day:

1. **An answer** is a secret when what it chose among holds a card another seat can't see, or when the question is marked secret. Another card is chosen.
2. **What lies hidden** (hands, libraries, cards face down) is a secret always. It is reordered, exchanged and replaced by blank cards.
3. **Chance** whose result only orders hidden cards is a secret. Other random numbers are used.

A secret ends when the card itself is shown to that seat, in the step or before the resolution it belongs to is over.
A fourth check needs no second play: nothing that belongs to a card (name, cost, colour, value, kind) stands beside the id of one the viewer can't see.

## What the checks missed until 28 December

A step often stops in the middle to ask something, and what it kept of a secret is told only once that is answered. A check that looks at the
step alone sees nothing, and the next step can't show it either: there the secret is changed anew, but what was kept of it stays as it was.

| Check | Had the hole | Now |
|---|---|---|
| the order of a library stays secret | **yes**: it missed R9-167, for which it was written | both plays go on to the end of what is asked |
| a private choice stays private | **yes** | the same |
| what lies hidden changes nothing for the others | **yes** | both plays go on from one table, each with what the engine kept, and get the same answers (`onward`) |
| chance nobody sees is told to nobody | **yes** | the same |
| hidden stays hidden | **another one**: a name read is given twelve steps to be shown, and a scene that ended sooner was never judged | judged as the scene ends (`Watch.end`); in the stability gate also when a game is won |
| nothing is said beside a hidden card | no: it reads all that is sent after every step, so what is told late is seen then | the same, with a test |

Looking further also found things that are no secret, and the checks were told so the same day, by reason and not by card: numbers chosen in secret and then revealed together (the check stops before the last choice is shown), cards of a shuffled library turned over for all or drawn by their own player, and who attacks and blocks, which is said out loud in any order (508.1, 509.1).

`secrets.test.ts` and `libraryOrder.test.ts` plant a leak told one answer late for each; with the old checks the leaks of the first five are not found.
Each check also has the case beside it that is no leak, by its reason and not by an item's name:

- an order among fewer than two cards that stay cards (111.7);
- a spell announced or on the stack, whose card still lies in the hand (601.2a, 733.1), but not one cast face down (708.4);
- the cards of a player who has left the game (800.4a), unless somebody still playing holds the same card;
- what a player has just drawn, shown in their own question.

**How far they look:** to the end of what is being asked, twelve questions at the most, each with its plain answer. What the engine kept and told only at a
later priority, turns after, is seen by the last two checks alone, and only if it is a name, an id or a value.

**What they still let pass:** a secret told early, when the card is shown to that seat before the resolution is over anyway. With "each player discards a card", the next player
may not know what the one before chose (101.4a), and these checks would not see it if they did.

## Every secret, with a verdict

| Secret | Where it comes from | Check | Verdict |
|---|---|---|---|
| The order cards are put into a library in | questions `order_library`, `choose_objects` in order, `dig` | the order of a library stays secret | leak repaired 27 Dec (401.4) |
| Scry and surveil: what goes where | `order_library`, `dig` | a private choice stays private | holds: how many went to the bottom is public (701.22a), a card put into the graveyard is shown |
| Which card was searched for | `search` | a private choice stays private | holds unless the effect says "reveal" (701.23e) |
| That a search found nothing | `search` | a private choice stays private | public on purpose: whether a card moved is seen (701.23b) |
| What "look at the top N" found | `dig` | what lies hidden | **leak repaired**: the others read "none of them can be taken", or how many could be; a note said "nothing there could be put onto the battlefield" (401.2) |
| What was drawn | the event `draw`, the memory's `draws`, `drawn` | what lies hidden | **leak repaired**: an emptied list went away as the drawn card was played |
| Which card was chosen from a hand | `choose_objects`, `dig` | a private choice stays private | holds; discarded, played or revealed it is shown |
| A hand's cards and their order | the view | what lies hidden | holds; a question nothing can answer is asked all the same, below |
| What a face-down permanent is | the view, the memory of the turn | nothing is said beside a hidden card; a face-down permanent keeps its secret (`underFaceDown`) | **leak repaired**: a manifested or cloaked card's mana cost was in the memory of the turn (708.2) |
| What a face-down spell or a card face down in exile is | the view | what lies hidden | holds |
| The id of a card | the view | a test, `table.test.ts` | **leak repaired**: ids were dealt in the order of the deck list. A card put into a library gets a new id (400.7) |
| A number, name, player or mode chosen in secret | questions marked `secret` | a private choice stays private | holds; it is shown when the effect reveals it |
| What a player answered before the next one is asked | `pending.answers` | a private choice stays private | leak repaired 27 Dec: only how many answers there were is sent |
| A random order nobody sees: a shuffle, cards on the bottom | the caller's random numbers | chance nobody sees is told to nobody | leak repaired 27 Dec (702.85a, 701.24a) |
| A card discarded at random | the event | public | shown as it is discarded (701.9a) |
| Cards put on the bottom in a mulligan | table events | `hiddenInfo` tests | how many is public (103.5), which is not sent |
| Triggers waiting, the engine's own replay state | `waiting`, `rolls`, `held`, `pay`, and which question each kept answer was given to (`id`, `ids`: made from the cards it speaks of) | the view leaves them out | holds |

## A question nobody can answer

**A question that isn't asked** used to tell that nothing in the hand fitted. Each player chooses what happens, in the pass sheet (27 December, the owner's decision):

| Setting | What it does | What the others learn |
|---|---|---|
| **Always ask me** (how every game begins) | With nothing that fits the question comes all the same, in the same words, and "none" is the only answer | Nothing |
| **Skip what I can't do** | No question, nor the "you may" before it | That there was nothing that fits |

Why asking is the default: hiding a hand is the rule here, and it costs a tap every few games.

- **Where:** `rules/engine/asks.ts` decides, for every such place: a card from a hand onto the battlefield, into exile or shown; a land that looks at the hand as it enters; a free cast from the hand; the top card looked at; a choice from another player's hand.
- **Still not asked:** with no card in the hand at all (everybody sees that, 402.3), alone at a table, and a cost, which its player begins and can't begin without the card (118.3).
- **Another player's hand:** skipped only when the one who chooses *and* the one whose hand it is both skip. A setting gives away nothing of anybody else's.
- **Chosen during a question,** it counts from the next one (`skipAsksNext`): the answers of what is being done are counted by its questions.
- **The computer** always is asked, and waits the same short time whatever it holds.
- **An older app** has no such setting, is asked, and shows the question with only its "none" button. An older table server refuses the setting and changes nothing: the server goes first.

**Left as they are, by the owner's choice:** a miracle (asked in neutral words), a card that may begin the game on the battlefield, and "Hold when I could answer", whose hint says what it tells.

## The id of a card

What other seats are sent of a card they can't see, zone by zone (`visibility` in `game/view.ts`):

| Zone | Its id is sent | |
|---|---|---|
| Hand, library | no: a placeholder with its place | also for a face-down spell on the stack, whose card waits in the hand |
| Face down on the battlefield, face down in exile | **yes** | it has to be pointed at |

- **Dealt at the start:** in a random order since 27 December, for tables made from then on. A table that was open before keeps its old ids until it ends. A table is given up after 14 days without a move, so one that is played has no limit. The ids of an open table can't be dealt again safely: the saved state, the undo steps, the event log and every phone name cards by them.
- **From a public zone into a hand or a library:** the card gets a new id (400.7, `remint` in `game/core.ts`).
- **From a hand or a library to face down: the id stays, and that is a leak that is open.** The new id is the next number in a row everybody can count: a creature returned to its owner's hand becomes c33, and the card played face down next turn is c33. The same for a card another player saw while it was looked at or revealed. Rare (a face-down card is needed), and only somebody who reads the data sees it. Two ways to close it:

| | What it touches | For | Against |
|---|---|---|---|
| A new id as a card goes face down out of a hidden zone | `game/core.ts`; every place in the engine that goes on naming that card in the same resolution (manifest, cloak, morph, hideaway, foretell, "exiled with"); a flag for new tables, since old event logs would come out with other ids | one id for everybody | wide, and tables already open keep the leak |
| **An alias in what each seat is sent** (recommended) | `viewFor` and `redact` in `game/view.ts`; the place where the table server takes a player's action, to turn the alias back; the log's ids; a secret per table that is never sent, to make aliases from | the true state, undo, saved games and the engine stay as they are; helps open tables too | every path to and from a phone has to go through it, and a miss is a card that can't be tapped |

The every-secret check leaves ids out: with another card in the same place the id is the same in both plays. A test on ids has to go with the repair.

**Decided (27 December): the alias.** It is built on its own branch (`claude/card-alias`) and ships after this one.
