/**
 * The clause pass (docs/ENGINE_CLAUSE_PASS.md): each clause of a deck card that gave a wrong result, took a choice away
 * or read misleadingly, on the scene that showed it (rules/scripts/clauses/scenes/), judged by what the players see.
 * CLAUSE_TRANSCRIPTS=dir reads transcripts from there instead of playing: with those of the engine as the pass found it,
 * every scene here fails.
 */
import fs from 'node:fs';
import path from 'node:path';

jest.setTimeout(170000);
type Seen = { /** Must be there. */ has?: RegExp[]; /** Must not. */ not?: RegExp[]; /** So many times. */ times?: [RegExp, number][] };
const BOTH_FACES = /cast which face of .*The Prismatic Bridge\?.*\{0: Esika, God of the Tree .* \| 1: The Prismatic Bridge/;
/** scene → [the rule or ruling it broke, what is seen now] */
const SCENES: Record<string, Record<string, [string, Seen]>> = {
  a: {
    b01_d_glory: ['mana that gives the spell haste is no trigger (106.6)', { has: [/Lab Bear has haste until end of turn \(the mana spent on it says so\)/], not: [/Arena of Glory \(mana spent\)/] }],
    b01_e_armed: ['nothing to attach to: nothing asked (608.2d)', { times: [[/choose any number of Equipment/g, 1]] }],
    b03_four_bender: ['each other target may be changed (115.7)', { has: [/new target for Kill\?/, /new target for Lab Bolt\?/, /log: Lab Bear died/] }],
    b03_four_bow: ['the order on the bottom is chosen (401.4)', { has: [/put them on the bottom in which order\?/] }],
    b06_a_hunter: ['one of two things: only the one that can be done (608.2d)', { has: [/Discarded Lab Bear/, /Drew a card/], not: [/0: sacrifice an artifact/] }],
    b06_b_hunter: ['one of two things: only the one that can be done (608.2d)', { has: [/Lab Relic was sacrificed/, /Drew a card/], not: [/choose one \{/] }],
    b07_g_dancing: ["X is the spell's mana value, not the target's", { has: [/\+6 \+1\/\+1 on Lab Bear/] }],
    b07_e_palm2: ['a source can be a spell on the stack (609.7a)', { has: [/choose a source: .*\[Lab Bolt, /, /1 damage to You is prevented/, /Life −1 \(Opp\)/] }],
  },
  b: {
    b09_b_electrodom: ['X said as the number chosen', { has: [/deal 3 damage to any target/] }],
    b09_g_fused: ['a split card not cast from the hand is never fused (702.102a)', { has: [/cast which half of Wear \/\/ Tear\?/] }],
    b09_g_conq: ['the face is chosen (712.8b)', { has: [BOTH_FACES] }],
    b09_g_storm: ['the face is chosen (712.8b)', { has: [BOTH_FACES] }],
    b09_g_casc: ['cascade: the face is chosen (712.8b, 702.85a)', { has: [BOTH_FACES] }],
    b09_d_unknown: ['a permission to play a land is given, not asked', { has: [/log: Played Island/], not: [/you may play an additional land this turn\?/, /REFUSED/] }],
    b09_d_etali: ['only the cards exiled this way (607.2a)', { has: [/cast any of them now without paying\?.*\[Lab Elf\(You\), Lab Relic\(Opp\)\] 0-2/], not: [/\[Lab Bear\(You\), Lab Rite\(Opp\), Lab Elf/] }],
    b09_i_ursine: ['the face is chosen (712.8b)', { has: [BOTH_FACES] }],
    b13_g_gix: ["a land that can't be played now is shown as such (305.3)", { has: [/greyed: Forest \(you can't play a land now \(it isn't your turn, 305\.3\)\)/], not: [/now without paying\?.*\[[^\]]*Forest/] }],
    b15_b_imoti: ['cascade given: the face is chosen (712.8b)', { has: [BOTH_FACES] }],
    b15_b_jodah: ['the face is chosen (712.8b)', { has: [BOTH_FACES] }],
    b15_c_inscr: ['any number includes none (107.1c)', { has: [/choose 0 to 3 for Inscription of Abundance .* 0-3/] }],
  },
  c: {
    b15_e_jodahNo: ['the card not cast stays in exile', { has: [/exile: Honest Rutstein/], not: [/Put Honest Rutstein/] }],
    b17_a_kindred: ['none of the type: the library is shuffled all the same (701.24d)', { times: [[/log: Shuffled the library/g, 2]] }],
    b17_a_tchalla: ['the back face is cast for its own cost (712.8b)', { has: [/Black Panther, Hope Enduring is face up/], not: [/only its front face can be cast/] }],
    b19_a_mats: ['kindred is no permanent type (110.4)', { has: [/REFUSED: .*different permanent types/], not: [/Transformed Matzalantli/] }],
    b19_d_hackerDies: ['what left is judged as it last was (608.2h)', { not: [/is it true that/, /Discarded/] }],
    b21_a_nether: ['a trigger that works from the graveyard has to be there before (603.10a)', { times: [[/Nether Traitor \(trigger\); priority Opp/g, 1]] }],
    b21_d_kaslem: ['a card that is both types is counted as either', { times: [[/Put Lab Bear onto the battlefield/g, 2]] }],
    b21_f_taq3: ['three different creatures, not three attacks', { has: [/REFUSED: .*different creatures you control that attacked this turn/] }],
  },
  d: {
    b21_c_tookTapped: ['the extra token enters as the others do', { has: [/Food \[T\]/] }],
    b23_a_plagon: ['each toughness against its own power', { has: [/Drew 3 cards/] }],
    b23_a_command: ['each mode names its own player (700.2c, 115.3)', { has: [/target which player\? — target player draws 2 cards/, /target which player\? — target player creates a Treasure token/, /Created a Treasure token \(Cara\)/] }],
    b23_e_raphmana: ['damage dealt at once triggers once (603.2c)', { has: [/You add \{R\}\{R\}\{R\}/] }],
    b23_d_crew: ['an Equipment for each token made', { has: [/attach an Equipment you control to Dwarf Berserker\?/, /choose an Equipment you control\..* \[Lab Blade/, /Attached Lab Blade to Dwarf Berserker/] }],
    b25_i_rielle: ['the first discard of the turn, wherever this was', { not: [/Rielle, the Everwise \(trigger\)/] }],
    b25_i_dethrone: ['dethrone looks at an attacked player only (702.105a)', { has: [/−3 loyalty on Liliana/], not: [/Scourge of the Throne \(trigger\)/] }],
    b25_j_selvala: ['its last power decides (608.2h)', { has: [/greatest power among other creatures/, /Lab Dragon was sacrificed/, /Selvala, Heart of the Wilds — draw 1 card\?/], not: [/is it true that/] }],
    b25_j_semester: ['counters beside its own loyalty (306.5b)', { has: [/Liliana of the Veil \[loyalty×4\]/] }],
    b25_g_jar: ['any card exiled with it, chosen as it is cast (607.2a)', { has: [/one of the cards exiled with it this turn/], not: [/nothing the engine sees lets you cast/] }],
  },
  e: {
    b27_b_shigeki: ['exactly X targets are accepted (601.2c)', { has: [/return 2 target nonlegendary cards/, /Lab Bolt: graveyard → hand/], not: [/REFUSED/] }],
    b27_c_behemoth3: ['normally, or all of it as though unblocked (510.1c)', { has: [/Not allowed: Siege Behemoth: all of its damage goes to what it attacks, or none of it/, /Life −7 \(Opp\)/] }],
    b27_c_arbiter3: ['one blocker in the whole combat (509.1b)', { has: [/note: Cara can't block/], not: [/Cara: block with which creatures\?/] }],
    b27_c_sixnoland: ['nothing that fits: not asked (608.2d)', { not: [/put (?:one|a land card) .*hand\?/] }],
    b27_d_silktreasure: ["a Treasure's mana is counted for X", { has: [/\+1 \+1\/\+1 on Lab Elf/, /\+1 \+1\/\+1 on Lab Bear/], not: [/REFUSED/] }],
    b27_d_apparition: ["the exiled card's owner gets the token", { has: [/Created an Illusion token \(Opp\)/] }],
    b27_d_apparition0: ['nothing exiled: no token', { not: [/Created an Illusion/] }],
    // (One combat, one land, one Beast. It read 2 until 28 December 2026: a jump to a step ran on into a second combat two turns later.)
    b29_b_hearth: ['both enter at the same time (603.6a)', { times: [[/Created a Beast token/g, 1]] }],
    b29_d_teysaLtb: ['leaving because it died triggers again too', { has: [/You: life 42/] }],
    b29_d_opulent: ['a player who lost counts too', { has: [/Created 2 Clue tokens/] }],
    b29_d_spark: ['damage dealt at once triggers once (603.2c)', { has: [/\+3 loyalty on The Aetherspark/], times: [[/\+1 loyalty on The Aetherspark/g, 1]] }],
    b29_c_velocity: ['the abilities given are said, and trigger twice', { has: [/gains haste, “whenever this leaves the battlefield/] }],
    b33_c_labyrinth: ['the exiled card goes back to the hand', { has: [/Ulamog, the Infinite Gyre: exile → hand/] }],
  },
  f: {
    b33_h_valki: ['every hand is revealed before a card is chosen', { has: [/revealed so far: Lab Bolt, Lab Dragon, Lab Elf/] }],
    b33_i_tibaltc: ['"as it enters" is no trigger (603.6d); any color is not colorless', { has: [/got a Tibalt, Cosmic Impostor emblem/, /doesn't cover \{3\}\{C\}/], not: [/Tibalt, Cosmic Impostor \(trigger\)/] }],
    b33_j_outburst: ['cascade: the face is chosen (712.8b)', { has: [/cast which face of Two \/\/ Faces\?/] }],
    b35_a_closet: ['a land on the back is played from the graveyard (712.9)', { has: [/Bala Ged Sanctuary is face up/], not: [/REFUSED/] }],
    b35_a_windbriskTwice: ['three different creatures, not three attacks', { has: [/exile: Lab Dragon \[facedown\]/], not: [/Cast Lab Dragon/] }],
    b35_a_kinship: ['what the engine knows is not asked', { not: [/is it true that/], times: [[/Created a Wolf/g, 1]] }],
    b35_f_room: ["no commander: the cost can't be paid (903.4f)", { has: [/REFUSED: War Room: you have no commander/] }],
    b35_f_realm: ['a land on the back is played from the graveyard (712.9)', { has: [/Bala Ged Sanctuary is face up/], not: [/nothing the engine sees lets you play/] }],
    b35_b_windbriskMdfc: ['the land on the back can be played (712.9)', { has: [/Bala Ged Sanctuary is face up/] }],
    b35_g_realm2: ['which of the milled cards is chosen', { has: [/put a permanent card from among them/, /put which of them into the hand\?/, /Lab Relic: graveyard → hand/] }],
  },
  g: {
    ginger: ['what it can be blocked by is said', { has: [/can't be blocked except by creatures with haste/] }],
    coats: ['strive said with the targets', { has: [/each target after the first costs \{1\}\{W\} more/] }],
    solidarity: ['strive said with the targets', { has: [/each target after the first costs \{1\}\{G\} more/] }],
    tempt: ['X said as the number', { has: [/create 2 1\/1 red Elemental/], not: [/create X/] }],
    botany: ['what is done with the card is said', { has: [/exile a card from a graveyard/] }],
    tube: ['tapped is said', { has: [/onto the battlefield tapped/] }],
    defiler: ['random is no coin', { has: [/Picked at random: 1 of 2/], not: [/Flipped a coin/] }],
    mindcensor: ['a search of the top four only says so', { has: [/only the top 4 cards of the library are searched \(Aven Mindcensor\)/] }],
    heirloom: ['the ability given is said', { has: [/gains trample, “whenever this deals combat damage to a player, draw 1 card” this turn/] }],
    gobakhan: ['the cost of the permission is said', { has: [/it costs \{2\} more/, /as long as it stays exiled, for \{2\} more/] }],
    partition: ['the cost of the permission is said', { has: [/as long as it stays exiled, for \{2\} more/] }],
    bulwark: ['every part of the effect is told', { has: [/can attack as though without defender/, /damage equal to toughness/] }],
    tide: ['losing its abilities is told', { has: [/loses all abilities for as long as/] }],
    cryo: ['X said as the number', { has: [/tap up to 2 target creatures/], not: [/that much/] }],
    aang: ['another, and the {2}, are said', { has: [/up to one other target creature or spell/, /for \{2\} instead of its mana cost/] }],
    midgar: ['a land with an Adventure is cast as the Adventure when no land can be played (305.2b, 715.3)', { has: [/Reactor Raid — sacrifice an artifact or creature\?/, /exiled on an adventure/] }],
    terra: ['the number is said', { has: [/draw 3 cards\?/], not: [/draw that many/] }],
  },
  h: {
    h_locke: ['a milled card a replacement exiled is still one of them (614.6)', { has: [/You: casts Lab Bear/, /battlefield: .*Lab Bear/], not: [/nothing the engine sees lets you cast/] }],
    h_torment: ['said to the player who loses it', { has: [/If not: lose 3 life/], not: [/that player loses/] }],
    h_gix: ['said to the player who draws', { has: [/pay 1 life to draw a card\?/], not: [/its controller draws/] }],
    h_study: ['what the commander is chosen for', { has: [/choose a commander you own: draw X cards, then lose X life, where X is its mana value/] }],
    h_conduit: ['what casting it costs the turn', { has: [/cast Lab Bear now, paying its costs\? If you do: you can't cast spells this turn/, /if you didn't cast a spell this turn/] }],
    h_ilharg: ['that it goes back to the hand', { has: [/tapped and attacking\. Then: if you do, at the beginning of the next end step, return it to its owner's hand/] }],
    h_ancient: ['that several creatures may get counters', { has: [/move counters onto another creature/, /up to one other creature/], not: [/move the counters onto another creature/, /one another/] }],
    h_wasp: ['all that happens to the target', { has: [/tap up to one target creature, then it loses all abilities for as long as this is on the battlefield/] }],
    h_ascension: ['that the ability is what is copied', { has: [/copy the triggered ability of Lab Charger/] }],
    h_warboss: ['this combat alone', { has: [/Goblin attacks this combat if able \(Legion Warboss\)/], not: [/attacks each combat/] }],
    h_shuttle: ["the options as the defending player's own", { has: [/\{0: sacrifice a creature \| 1: You gains control of a creature you control this turn.*attacking you\}/], not: [/0: the defending player/] }],
    h_ceremonies: ['the options as the choosing player\'s own', { has: [/You creates a Treasure token, then you create a Treasure token/], not: [/that player/] }],
    h_chain: ['what the payment buys', { has: [/pay \{R\}\{R\} to copy this/] }],
    h_denial: ['the options as the drawing player\'s own', { has: [/\{0: draw 1 card \| 1: draw 2 cards\}/] }],
    h_widow: ['which card may be cast', { has: [/If you don't: you may cast the exiled card this turn/] }],
    h_curdle: ['whose creature gets the counter', { has: [/put a menace counter on a creature you control/] }],
    h_bane: ['whose hand, and how much toughness', { has: [/from their hand with toughness 2 or less/, /put a creature card from your hand with toughness 2 or less onto the battlefield \[/] }],
    h_ultima: ['the land types go too, and for how long', { has: [/Forest loses all land types and abilities for as long as it has a blight counter on it/] }],
    h_irencrag: ['equip by its name (702.6a), and the other abilities', { has: [/gains equip \{3\}/, /The Irencrag becomes .* and loses all other abilities/] }],
  },
};
const said: Record<string, string> = {};
beforeAll(() => {
  const from = process.env.CLAUSE_TRANSCRIPTS, lines: string[] = [];
  const quiet = jest.spyOn(console, 'log').mockImplementation((l: string) => { lines.push(String(l)); });
  try {
    for (const [f, scenes] of Object.entries(SCENES)) {
      if (from) { for (const part of `\n${fs.readFileSync(path.join(from, `${f}.txt`), 'utf8')}`.split('\n### ').slice(1)) said[part.split('\n')[0].trim()] = part; continue; }
      process.env.ONLY = Object.keys(scenes).join();
      jest.isolateModules(() => {
        const stage = jest.requireActual('../../../rules/scripts/audit/stage') as typeof import('../../../rules/scripts/audit/stage');
        jest.doMock('../../../rules/scripts/audit/stage', () => ({ ...stage, play: (all: Record<string, () => void>) => { for (const [id, run] of Object.entries(all)) if (id in scenes) { lines.length = 0; try { run(); } catch (e) { lines.push(`! SCRIPT FAILED ${(e as Error).message}`); } said[id] = lines.join('\n'); } } }));
        jest.requireActual(`../../../rules/scripts/clauses/scenes/part-${f}`);
      });
    }
  } finally { quiet.mockRestore(); delete process.env.ONLY; }
});

for (const [part, scenes] of Object.entries(SCENES)) {
  describe(`part ${part}`, () => {
    for (const [id, [what, seen]] of Object.entries(scenes)) {
      it(`${id}: ${what}`, () => {
        const t = said[id] ?? '';
        expect(t).not.toMatch(/SCRIPT FAILED|STUCK|CRASH/);
        expect(t.length).toBeGreaterThan(100);
        for (const r of seen.has ?? []) expect(t).toMatch(r);
        for (const r of seen.not ?? []) expect(t).not.toMatch(r);
        for (const [r, n] of seen.times ?? []) expect(t.match(r) ?? []).toHaveLength(n);
      });
    }
  });
}
