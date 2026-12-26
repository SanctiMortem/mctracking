# Engine audit: random interactions until under 2% wrong (gate 2)

How often does the rules engine get an interaction wrong that nobody picked by hand? Each round takes a fresh random sample of at least 200
interactions from the app's 35 decks, writes down what the rules require before anything is run, plays it through the live engine with the real
cards, and judges the transcript. The gate is passed when two rounds in a row come back under 2% wrong.

Method, roles and file formats: `rules/scripts/audit/README.md`. Data: `rules/data/audit/round<N>/`. The lines of play: `rules/scripts/audit/rounds/`.
Rate: wrong ÷ (right + wrong). "Wrong" includes a right board with a question or log line that would mislead the player. By hand and not set up are
counted apart.

