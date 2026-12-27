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
| A hand's cards and their order | the view | what lies hidden | holds, but for "asked or not", below |
| What a face-down permanent is | the view, the memory of the turn | nothing is said beside a hidden card; a face-down permanent keeps its secret (`underFaceDown`) | **leak repaired**: a manifested or cloaked card's mana cost was in the memory of the turn (708.2) |
| What a face-down spell or a card face down in exile is | the view | what lies hidden | holds |
| The id of a card | the view | a test, `table.test.ts` | **leak repaired**: ids were dealt in the order of the deck list. A card put into a library gets a new id (400.7) |
| A number, name, player or mode chosen in secret | questions marked `secret` | a private choice stays private | holds; it is shown when the effect reveals it |
| What a player answered before the next one is asked | `pending.answers` | a private choice stays private | leak repaired 27 Dec: only how many answers there were is sent |
| A random order nobody sees: a shuffle, cards on the bottom | the caller's random numbers | chance nobody sees is told to nobody | leak repaired 27 Dec (702.85a, 701.24a) |
| A card discarded at random | the event | public | shown as it is discarded (701.9a) |
| Cards put on the bottom in a mulligan | table events | `hiddenInfo` tests | how many is public (103.5), which is not sent |
| Triggers waiting, the engine's own replay state | `waiting`, `rolls`, `held`, `pay` | the view leaves them out | holds |

## Known and left, for the owner

**A question that isn't asked** tells that nothing could be picked: nine kinds, from lands that reveal a card as they enter to "Hold when I could answer". The list, with what each costs to close, is with the owner. The check names each as "asked or not".

## The id of a card

A card's id stands for its place in the table, and everybody sees it. Ids are dealt in a random order at the start, a card that goes into a library gets a new one, and what the check compares leaves ids out, for the same card has the same id in both plays by its nature.
