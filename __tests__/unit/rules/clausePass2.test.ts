/**
 * The clause pass over the two decks added on 26 December 2026 (docs/ENGINE_CLAUSE_PASS.md): each clause that was wrong or
 * by hand before it, on a scene of rules/scripts/clauses/scenes/part-i.ts, judged by what the players see.
 */
jest.setTimeout(170000);
type Seen = { /** Must be there. */ has?: RegExp[]; /** Must not. */ not?: RegExp[]; /** So many times. */ times?: [RegExp, number][] };
/** scene → [what it shows, what is seen] */
const SCENES: Record<string, [string, Seen]> = {
  dil_seven: ['a modal spell you cast is a dilemma you face (700.17)', { has: [/Seven of Nine \(trigger\) — draw 1 card/, /# life: You 43, Opp 38/] }],
  dil_opp: ["an opponent's dilemma isn't yours", { has: [/# Opp hand: \n|# Opp hand: $/m], not: [/Seven of Nine \(trigger\)/] }],
  dil_caretaker: ['the end step after a dilemma: the nonland card found is cast, the rest stays exiled', { has: [/cast Lab Bear without paying its mana cost\?/, /You cast Lab Bear/, /# Opp exile: Forest, Forest/] }],
  dil_caretaker0: ['no dilemma this turn: no trigger (603.4)', { not: [/Revealed/, /The Caretaker \(trigger\)/] }],
  koba: ['a mode not chosen before, until only losing is left', { has: [/Transport — [^|]*\(off: already chosen\)/, /You lost the game/] }],
  hall: ['a mode not chosen before; it becomes a copy for good', { has: [/\(off: already chosen\)/, /became a copy of Lab Dragon/] }],
  vision: ['a mode not chosen this turn', { has: [/\(off: already chosen this turn\)/] }],
  beam: ['beam me up: another creature goes back, the spell is exiled (702.196)', { has: [/Lab Bear: battlefield → hand/, /# You exile: Lab Shock/, /Opp 38/] }],
  beamOnly: ['not itself', { has: [/REFUSED: Lab Shock: nothing to return/, /Opp 40/] }],
  dare: ['damage to you from your own source, twice over', { has: [/# life: You 39, Opp 39, Cara 40/, /You may play Lab Bear until the end of their next turn/] }],
  dareOpp: ["damage from an opponent's source: nothing", { has: [/# life: You 39, Opp 40/], not: [/Daredevil, Fearless Fighter \(trigger\)/] }],
  dareAtk: ['damage equal to the exiled card\'s mana value', { has: [/log: Life −6 \(You\)/, /log: Life −6 \(Opp\)/] }],
  dareChar: ['the half of a burn spell dealt to you counts', { has: [/# life: You 38, Opp 34/] }],
  ian: ['modified: damage to the target and to you', { has: [/log: Life −3 \(You\)/, /# life: You 37, Opp 31/] }],
  ian0: ['not modified: no trigger', { not: [/Ian the Reckless \(trigger\)/] }],
  elektra: ['the target is chosen after the damage to you (603.12)', { has: [/deal 2 damage to you\?/, /Lab Bear died/, /# life: You 38, Opp 40/] }],
  fortune: ['damage stops at 1 life', { has: [/# life: You 1, Opp 40/], not: [/You lost the game/] }],
  hellion: ['a chosen number of damage to both; echo is the life total then', { has: [/# life: You 7, Opp 40/, /Lab Dragon died/, /pay \{7\}\?/, /Volcano Hellion was sacrificed/] }],
  furnace: ['all damage doubled', { has: [/# life: You 36, Opp 32/] }],
  conduit: ['two target players exchange life totals', { has: [/# life: You 40, Opp 40, Cara 7/] }],
  clash: ['flipped again until all are heads', { has: [/# life: You 40, Opp 39/], times: [[/Flipped a coin/g, 4]] }],
  hidetsugu: ['half of each life total, rounded down', { has: [/# life: You 20, Opp 4/] }],
  acidic: ['each player for their own lands, then their own nonbasic ones', { has: [/# life: You 18, Opp 37/, /# life: You 18, Opp 33/] }],
  voltaic: ['a spell exiled with it transforms it', { has: [/Transformed Voltaic Visionary/, /# life: You 38/] }],
  voltaicLand: ['a land exiled with it transforms it', { has: [/Transformed Voltaic Visionary/] }],
  voltaicNo: ['nothing else does', { not: [/Transformed/] }],
  gate: ['a spell that shares a type; a land and a sorcery that do not', { has: [/# life: You 38, Opp 40/], times: [[/Life −2 \(You\)/g, 1]] }],
  cursed: ['the next instant or sorcery, once', { has: [/new target for the copy of Lab Bolt\?/], not: [/copy of Lab Shock/, /by hand/] }],
  cursedNext: ['only this turn; at seven counters, 20 damage', { has: [/−7 time/, /# life: You 20, Opp 39/], not: [/new target for the copy/] }],
  gear: ['the instant is exiled as it leaves the stack', { has: [/# You exile: Lab Shock/, /# You graveyard: Lab Rite/] }],
  gearNo: ['declined: it stays', { has: [/# You graveyard: Lab Shock/] }],
  seed: ['incubate X, then transformed (701.53, 111.10i)', { has: [/Created an Incubator token/, /Incubator \[\+1\/\+1×2 2\/2\]/] }],
  metal: ['an X/X, X the spell\'s mana value', { has: [/Construct \[2\/2\]/] }],
  ojer: ['rebound from the hand; back transformed with three counters', { has: [/Lab Shock gains rebound/, /\+3 time/, /# life: You 40, Opp 36/, /REFUSED: .*activate only if the number of time counters/] }],
  clock: ['the twelfth counter', { times: [[/Drew 7 cards/g, 1]], has: [/# You exile: Midnight Clock/] }],
  dreams: ['it stays tapped one untap step', { has: [/Lab Bear doesn't untap \(Dreamshackle Geist\)/, /Lab Bear \[T 2\/2\]/] }],
  loch: ["its controller's own graveyard is counted", { has: [/cards from its controller's graveyard \[Lab Elf\(Opp\), Lab Dragon\(Cara\)\]/, /Lab Dragon died/] }],
  lochSpell: ['a spell by its controller\'s graveyard', { has: [/# You graveyard: Forest, Lab Rite/] }],
  tide: ['one kept each; a card for each opponent with more', { has: [/Drew a card \(You\)/, /# Opp hand: Lab Elf, Lab Shrine, Lab Blade/, /choose a nonland permanent\. Then: return each nonland permanent not chosen this way/], not: [/can't check/] }],
  spouts: ['each attacker to the top or the bottom, its owner says, and in which order', { has: [/choose any number of attacking creatures you own\. Then: .* to the top .* not chosen this way to the bottom/, /# top: Lab Bear, Lab Dragon \/ bottom: Lab Elf/] }],
  spoutsLow: ['the order on the bottom is their owner\'s (401.4)', { has: [/put them on the bottom in which order\?/, /# bottom: Lab Elf, Lab Dragon/] }],
  onyx: ['one of three to the hand; the greatest power is sacrificed', { has: [/Lab Dragon was sacrificed/, /# life: You 39, Opp 40/, /# life: You 41, Opp 38/] }],
  t45: ['stays tapped; one energy untaps it and gives a counter', { has: [/Energy counters \+2/, /Lab Bear doesn't untap/, /\+1 trample on Lab Bear/] }],
  jitte: ['two counters a hit, one of three for each', { has: [/\+2 charge/, /Lab Elf died/] }],
  dissect: ['attached to the card it manifested; equip paid with a creature', { has: [/Attached Dissection Tools to Face-down creature 1/, /Lab Dragon \[facedown 4\/4 deathtouch\+lifelink\]/, /Lab Elf was sacrificed/, /Lab Bear \[4\/4 deathtouch\+lifelink\]/] }],
  avarice: ['shuffled, and the card on top, before the draw (608.2c)', { has: [/# You hand: Lab Rite, Lab Bear, Lab Elf/, /# life: You 37/] }],
  ojerCopy: ["a copy that isn't a transforming double-faced card stays in the graveyard (712.11a)", { has: [/# You graveyard: Glasspool Mimic/] }],
  image: ['the ability it has besides what it copies is heard (707.9a)', { has: [/Lab Dragon was sacrificed/, /graveyard: Phantasmal Image/] }],
  jitteGone: ['the creature it was last attached to gets the bonus (608.2h)', { has: [/Lab Bear \[4\/4\]/], not: [/by hand/] }],
  jitteFree: ['attached to nothing, nothing happens', { has: [/−1 charge/, /Lab Bear \[2\/2\]/], not: [/by hand/] }],
  t45Free: ['attached to nothing, no kind of counter is asked', { has: [/pay 1 \{E\}/], not: [/by hand/, /T-45 Power Armor — choose one/] }],
  punk: ["spells can't be countered", { has: [/Lab Bear can't be countered/, /You cast Lab Bear/] }],
  nyota: ['the number chosen, 0 to 10', { has: [/choose a number \(0 to 10\)/, /Chose 2/], times: [[/Drew a card \(You\)/g, 1]] }],
  vortex: ['paid for: nothing; free: 5 damage; no life gained', { has: [/Opp's life total can't go up/, /log: Life −5 \(Opp\)/], not: [/is it true/], times: [[/Life −5/g, 1]] }],
  boromir: ['paid for: nothing; free: countered', { has: [/# life: You 40, Opp 45/], not: [/is it true/] }],
  synth: ["only on somebody else's turn", { times: [[/Vision, Synthezoid Avenger's trigger/g, 1]] }],
  pumpkin: ['an opponent gets it afterwards', { has: [/Opp now controls Pumpkin Bombs/] }],
  reliant: ['back with a finality counter', { has: [/Lab Bear \[finality×1 2\/2\]/] }],
  island: ['a 4/4 copy', { has: [/Seven of Nine \[4\/4\]/] }],
  orb: ['back at the next end step', { has: [/Put Lab Bear onto the battlefield from the graveyard/] }],
  phenom: ['the option chosen as it entered', { has: [/Chose Doubt/, /Lab Relic: battlefield → hand/] }],
  consider: ['the greatest power, and life for the cards drawn', { has: [/# life: You 35, Opp 40/] }],
  charm: ['one or two cards back', { has: [/# You hand: Lab Bear, Lab Elf/] }],
  pyro: ['no creatures at the end step', { has: [/Pyrohemia was sacrificed/, /# life: You 39, Opp 39/] }],
  reper: ['as much damage to its controller', { has: [/# life: You 40, Opp 38/] }],
  tar: ['a 3/2 until end of turn', { has: [/Creeping Tar Pit \[3\/2\]/] }],
  sewer: ['tapped unless a player has 13 or less life', { has: [/Murky Sewer \[T\]/], times: [[/Murky Sewer \[T\]/g, 1]], not: [/check it/] }],
  lair: ['the turn it entered, or with a basic land', { has: [/REFUSED: Hidden Lair/], not: [/Is that so now/] }],
  quake: ['every creature without horsemanship, flying too, and each player', { has: [/# life: You 38, Opp 38/, /Lab Elf died/] }],
  gravit: ['the second card drawn', { times: [[/Graviton, Fundamental Force's trigger/g, 1]] }],
  theory: ['base power and toughness', { has: [/Lab Dragon \[1\/1 flying\]/] }],
  tpol: ['an ability is countered', { has: [/# life: You 40, Opp 40/] }],
  acro: ['both modes, one or two targets', { has: [/tap 1 or 2 target creatures/, /Lab Bear \[T 2\/2\], Lab Elf \[T 1\/1\]/] }],
  cleaver: ['lifelink for a Human only', { has: [/Lab Bear \[5\/2\]/, /6\/3 lifelink/] }],
  sorrow: ['the damage as it is tapped', { has: [/# life: You 38, Opp 40/, /Lab Bear died/] }],
  nullb: ['up to one target: none, and the card is drawn', { has: [/Drew a card \(You\)/, /destroy target multicolored permanent \[Seven of Nine/] }],
};
const said: Record<string, string> = {};
beforeAll(() => {
  const lines: string[] = [];
  const quiet = jest.spyOn(console, 'log').mockImplementation((l: string) => { lines.push(String(l)); });
  try {
    jest.isolateModules(() => {
      const stage = jest.requireActual('../../../rules/scripts/audit/stage') as typeof import('../../../rules/scripts/audit/stage');
      jest.doMock('../../../rules/scripts/audit/stage', () => ({ ...stage, play: (all: Record<string, () => void>) => { for (const [id, run] of Object.entries(all)) if (id in SCENES) { lines.length = 0; try { run(); } catch (e) { lines.push(`! SCRIPT FAILED ${(e as Error).message}`); } said[id] = lines.join('\n'); } } }));
      jest.requireActual('../../../rules/scripts/clauses/scenes/part-i');
    });
  } finally { quiet.mockRestore(); }
});
for (const [id, [what, seen]] of Object.entries(SCENES)) {
  it(`${id}: ${what}`, () => {
    const t = said[id] ?? '';
    expect(t).not.toMatch(/SCRIPT FAILED|# SCRIPT|STUCK|CRASH/);
    expect(t.length).toBeGreaterThan(60);
    for (const r of seen.has ?? []) expect(t).toMatch(r);
    for (const r of seen.not ?? []) expect(t).not.toMatch(r);
    for (const [r, n] of seen.times ?? []) expect(t.match(r) ?? []).toHaveLength(n);
  });
}
