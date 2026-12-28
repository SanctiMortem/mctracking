# What a phone may call a card

The table knows a card by one id (`c33`) for as long as it is one object to the engine. A shared table never sends that id. Every seat gets names of its own for the cards it can follow: random numbers of the same form (`c428257426`), so phones with an older version of the app read and send them like any id.

**Why.** A creature returned to a hand gets the next id, and everybody can count to it. Played face down next turn it still had that id, so anyone who read the messages knew which card it was (400.7, 406.3, 708.2).

| Rule | |
|---|---|
| A card keeps its name for a seat | while that seat can follow it, over a new connection, a restart of the server, and an undo |
| It gets a new one | once it was where that seat can't see it: another player's hand, a library |
| Two seats | have different names for the same card; spectators have their own |
| A name nobody was given | is no card, and so is the table's own id. One exception: a card you own and see face up, because a phone that plays on before the answer arrives counts the next id itself |
| What the engine remembered from before a name was given | (a spell cast this turn and countered back to its owner's hand) is said of no card |

**Where.** `AliasedTable` in `game/alias.ts` is the only way in and out of a table on the server: `welcome` for a seat that connects, `handle` for everything it asks for. It turns names into ids on the way in and ids into names on the way out: views, patches, events, questions, the engine's state, refusals. Cards kept by id are sent in the order of their names, so the order says nothing either. The names lie in the table's own storage (`aliases`), not in its log or the database. Log lines and push messages are words and have no ids.

**Not touched.** The table's state, undo, saved games, the rules engine, the replay library, and a solo game: there the phone holds the whole table and nothing is sent. The database's copy of the log keeps the table's ids; the app reads only words and seats from it.

**A table already open** gets names when the new server is up: the names start from what each seat sees at that moment. A step a phone had on its way during the change may be refused once.

**Checks.**
- `__tests__/unit/game/cardNames.test.ts`: the cases above, and every action in the replay library there and back. `cardNamesOthers.test.ts`: acting by hand on another seat's card, and reading combat, phasing, a chosen type, a Room's doors, an adventure and a face-down card on the other phone.
- `npx tsx rules/scripts/phones.ts [--two 20] [--four 10]`: whole games by computers that see only the messages and answer in the names they were given. It fails on a name nobody was given (a card that can't be tapped), an id of the table's own anywhere in a message, a patched table that isn't the fresh one, a name that changes for no reason, and a card that comes back under its old name; when a phone's whole table isn't the one its seat should see; and when something done by hand to another player's permanent is refused or changes the wrong card. Run it after any change to what a phone is sent or may ask for.
- `table-server/scripts/rules-smoke.cts` and `fake-seats.cts` against `wrangler dev`, and `restart-check.cts` over a restart. **A name read on one phone finds nothing on another**: a script with two phones looks a card up on each by what that phone sees (zone, whose, what it is called: `on()` in the smoke test).
