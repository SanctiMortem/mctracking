import { n, scenes, type Seam } from '../kit';

/** Untapped permanents with this name a seat controls: what a payment left over. */
const free = (s: Seam, seat: number, name: string): number => s.perms(name, seat as never).filter((i) => !(s as any).t.cards[i].tapped).length;
const grave = (s: Seam, seat: number): number => (s as any).t.players[seat].zones.graveyard.length;
/** Tries to play a land (put back when refused) and says how many of that name You has on the battlefield after it. */
const tryLand = (s: Seam, name: string): number => { s.tries(() => { s.land(name, 0); return true; }); return s.count(name, 0); };
const note = (s: Seam) => s as any;

export default scenes([
  {
    id: 'S-CC-01', seam: 'costs × dash from the command zone, commander tax, an increase and a reduction',
    setup: "You: commander Ragavan, Nimble Pilferer in the command zone (never cast yet), Ruby Medallion, 8 Mountain. Opp: Sphere of Resistance, Lab Kill in hand.",
    steps: ['You cast Ragavan from the command zone for its mana cost, paying with Mountains; it resolves', 'Opp destroys it with Lab Kill; You put it into the command zone', 'You cast Ragavan from the command zone for its dash cost, paying with Mountains; it resolves', "The turn goes on to Opp's main phase; whenever You may put Ragavan into the command zone, You does"],
    seats: [{ command: ['Ragavan, Nimble Pilferer'], battlefield: ['Ruby Medallion', ...n(8, 'Mountain')] }, { battlefield: ['Sphere of Resistance'], hand: ['Lab Kill'] }],
    play: (s) => {
      s.casts('Ragavan, Nimble Pilferer', 0, { from: 'command', pay: 'lands' }); s.all_(); s.mark('first');
      s.yes(0); s.casts('Lab Kill', 1, { at: 'Ragavan, Nimble Pilferer' }); s.all_();
      s.casts('Ragavan, Nimble Pilferer', 0, { from: 'command', alt: 'dash', pay: 'lands' }); s.all_(); s.mark('dashed');
      s.yes(0); s.go('main2'); s.pass(2); s.all_(); s.turnOf(1);
    },
    facts: [
      { ask: 'How many of the 8 Mountains are untapped after the first casting?', be: 7, rule: '601.2f', at: 'first', see: (s) => free(s, 0, 'Mountain') },
      { ask: 'How many Mountains are untapped after the second casting?', be: 3, rule: '118.9d', at: 'dashed', see: (s) => free(s, 0, 'Mountain') },
      { ask: 'Does Ragavan have haste then?', be: true, rule: '702.109a', at: 'dashed', see: (s) => s.has('Ragavan, Nimble Pilferer', 'haste') },
      { ask: "Where is Ragavan in Opp's main phase?", be: 'You command', rule: '903.9b', see: (s) => s.where('Ragavan, Nimble Pilferer') },
    ],
  },
  {
    id: 'S-CC-02', seam: 'costs × two alternative costs for one spell (warp and free Dragons), cast again from exile',
    setup: 'You: Tannuk, Steadfast Second, Dracogenesis, 5 Mountain, Lab Dragon (red 5/5 flyer) in hand. Opp and Cara: no creatures.',
    steps: ['You cast Lab Dragon from hand for the warp cost Tannuk gives it, paying with Mountains; it resolves', 'You attack Cara with Lab Dragon', 'On the next turn of You, in the main phase, You try to cast Lab Dragon from exile for a warp cost', 'You then casts it from exile in the ordinary way (Dracogenesis lets it be free)', "Play goes on to Opp's next main phase"],
    seats: [{ battlefield: ['Tannuk, Steadfast Second', 'Dracogenesis', ...n(5, 'Mountain')], hand: ['Lab Dragon'] }, {}, {}],
    play: (s) => {
      s.casts('Lab Dragon', 0, { alt: 'warp', pay: 'lands' }); s.all_(); s.mark('warped');
      s.attacks(['Lab Dragon'], 2); s.blocks(); s.damage(); s.pass(3); s.all_();
      s.turnOf(1); s.mark('away');
      s.turnOf(0); note(s).got = s.tries(() => s.casts('Lab Dragon', 0, { from: 'exile', alt: 'warp' }));
      s.casts('Lab Dragon', 0, { from: 'exile' }); s.all_(); s.turnOf(1);
    },
    facts: [
      { ask: 'How many of the 5 Mountains are untapped after the first casting?', be: 2, rule: '118.9a', at: 'warped', see: (s) => free(s, 0, 'Mountain') },
      { ask: "Cara's life after combat (starts at 40)", be: 35, rule: '702.10b', at: 'away', see: (s) => s.life(2) },
      { ask: "Where is Lab Dragon in Opp's first main phase?", be: 'You exile', rule: '702.185a', at: 'away', see: (s) => s.where('Lab Dragon') },
      { ask: 'Could You cast it from exile for a warp cost?', be: false, rule: '702.185a', see: (s) => note(s).got },
      { ask: "Where is Lab Dragon in Opp's second main phase?", be: 'You battlefield', rule: '608.3a', see: (s) => s.where('Lab Dragon') },
    ],
  },
  {
    id: 'S-CC-03', seam: 'costs × plotted spell cast for free, kicked, under a tax on spells from exile',
    setup: 'You: 8 Mountain, Burst Lightning in hand. Opp: Aven Interrupter in hand. Cara: nothing.',
    steps: ['You cast Burst Lightning at Cara, not kicked', "Opp casts Aven Interrupter; its trigger exiles Burst Lightning, which becomes plotted", 'Still this turn, You try to cast Burst Lightning from exile', 'On the next turn of You, in the main phase, You cast the plotted Burst Lightning kicked at Cara, paying with Mountains; it resolves'],
    seats: [{ battlefield: n(8, 'Mountain'), hand: ['Burst Lightning'] }, { hand: ['Aven Interrupter'] }, {}],
    play: (s) => {
      s.casts('Burst Lightning', 0, { at: 'Cara' }); s.choose(1, 'Burst Lightning'); s.casts('Aven Interrupter', 1); s.all_(); s.mark('plotted');
      note(s).got = s.tries(() => s.casts('Burst Lightning', 0, { from: 'exile', at: 'Cara' }));
      s.turnOf(0); s.casts('Burst Lightning', 0, { from: 'exile', free: true, kicked: 1, at: 'Cara', pay: 'lands' }); s.all_();
    },
    facts: [
      { ask: 'Where is Burst Lightning after the trigger?', be: 'You exile', rule: '702.170c', at: 'plotted', see: (s) => s.where('Burst Lightning') },
      { ask: 'Could You cast it from exile that same turn?', be: false, rule: '702.170d', see: (s) => note(s).got },
      { ask: 'How many of the 8 Mountains are untapped after the plotted casting?', be: 2, rule: '118.9d', see: (s) => free(s, 0, 'Mountain') },
      { ask: "Cara's life at the end (starts at 40)", be: 36, rule: '702.33d', see: (s) => s.life(2) },
      { ask: 'Where is Burst Lightning at the end?', be: 'You graveyard', rule: '608.2n', see: (s) => s.where('Burst Lightning') },
    ],
  },
  {
    id: 'S-CC-04', seam: 'costs × a spell with X cast for free while another resolves',
    setup: 'You: 8 Mountain, Lab Ox, Electrodominance and Song of Totentanz in hand. Opp: 40 life.',
    steps: ['You cast Electrodominance with X = 4 at Opp, paying with Mountains', 'As it resolves, You cast Song of Totentanz without paying its mana cost', 'Everything resolves'],
    seats: [{ battlefield: ['Lab Ox', ...n(8, 'Mountain')], hand: ['Electrodominance', 'Song of Totentanz'] }, {}, {}],
    play: (s) => { s.choose(0, 'Song of Totentanz'); s.casts('Electrodominance', 0, { x: 4, at: 'Opp', pay: 'lands' }); s.all_(); },
    facts: [
      { ask: "Opp's life at the end", be: 36, rule: '107.3a', see: (s) => s.life(1) },
      { ask: 'How many Rat tokens do You control?', be: 0, rule: '107.3b', see: (s) => s.count('Rat', 0) },
      { ask: 'Does Lab Ox have haste?', be: true, rule: '608.2n', see: (s) => s.has('Lab Ox', 'haste') },
      { ask: 'Where is Song of Totentanz?', be: 'You graveyard', rule: '608.2n', see: (s) => s.where('Song of Totentanz') },
      { ask: 'How many of the 8 Mountains are untapped?', be: 2, rule: '601.2f', see: (s) => free(s, 0, 'Mountain') },
    ],
  },
  {
    id: 'S-CC-05', seam: 'costs × flashback under two taxes and a reduction',
    setup: 'You: Emerald Medallion, Lab Bear (2/2), 10 Forest, Increasing Savagery in the graveyard. Opp: Aven Interrupter. Cara: Thalia, Guardian of Thraben.',
    steps: ['You cast Increasing Savagery from the graveyard for its flashback cost, targeting Lab Bear, paying with Forests', 'It resolves'],
    seats: [{ battlefield: ['Emerald Medallion', 'Lab Bear', ...n(10, 'Forest')], graveyard: ['Increasing Savagery'] }, { battlefield: ['Aven Interrupter'] }, { battlefield: ['Thalia, Guardian of Thraben'] }],
    play: (s) => { s.casts('Increasing Savagery', 0, { from: 'graveyard', alt: 'flashback', at: 'Lab Bear', pay: 'lands' }); s.mark('cast'); s.all_(); },
    facts: [
      { ask: 'How many of the 10 Forests are untapped after casting?', be: 1, rule: '601.2f', at: 'cast', see: (s) => free(s, 0, 'Forest') },
      { ask: 'How many +1/+1 counters are on Lab Bear?', be: 10, rule: '608.2n', see: (s) => s.counter('Lab Bear') },
      { ask: 'Where is Increasing Savagery at the end?', be: 'You exile', rule: '702.34a', see: (s) => s.where('Increasing Savagery') },
    ],
  },
  {
    id: 'S-CC-06', seam: 'costs × escape countered and cast again',
    setup: "You: 4 Swamp, 4 Mountain; graveyard: Kroxa, Titan of Death's Hunger and 10 Island. Opp: hand Lab No and Forest. Cara: hand Lab Rite. Dani: empty hand. Everyone has 40 life.",
    steps: ['You cast Kroxa from the graveyard by escape, exiling 5 Islands, paying with lands', 'Opp counters it with Lab No', 'You cast Kroxa by escape again, exiling the other 5 Islands, paying with lands; it resolves and its triggers resolve', 'Opp discards Forest, Cara discards Lab Rite'],
    seats: [{ battlefield: [...n(4, 'Swamp'), ...n(4, 'Mountain')], graveyard: ["Kroxa, Titan of Death's Hunger", ...n(10, 'Island')] }, { hand: ['Lab No', 'Forest'] }, { hand: ['Lab Rite'] }, {}],
    play: (s) => {
      const k = "Kroxa, Titan of Death's Hunger";
      s.choose(0, ...n(5, 'Island')); s.casts(k, 0, { from: 'graveyard', alt: 'escape', pay: 'lands' }); s.casts('Lab No', 1, { at: k }); s.all_(); s.mark('countered');
      s.choose(0, ...n(5, 'Island')); s.choose(1, 'Forest'); s.choose(2, 'Lab Rite'); s.casts(k, 0, { from: 'graveyard', alt: 'escape', pay: 'lands' }); s.all_();
    },
    facts: [
      { ask: 'Where is Kroxa after being countered?', be: 'You graveyard', rule: '701.6a', at: 'countered', see: (s) => s.where("Kroxa, Titan of Death's Hunger") },
      { ask: 'How many cards are in the graveyard of You then?', be: 6, rule: '601.2h', at: 'countered', see: (s) => grave(s, 0) },
      { ask: 'Where is Kroxa at the end?', be: 'You battlefield', rule: '702.138b', see: (s) => s.where("Kroxa, Titan of Death's Hunger") },
      { ask: "The life of Opp, Cara and Dani at the end", be: [37, 40, 37], rule: '119.3', see: (s) => [s.life(1), s.life(2), s.life(3)] },
      { ask: 'How many of the 8 lands of You are untapped at the end?', be: 0, rule: '702.138a', see: (s) => free(s, 0, 'Swamp') + free(s, 0, 'Mountain') },
    ],
  },
  {
    id: 'S-CC-07', seam: "can't × casting from the command zone, a graveyard and exile (cascade)",
    setup: 'Opp: Drannith Magistrate, Rite of Harmony in the graveyard. You: commander Toski, Bearer of Secrets in the command zone, Bloodbraid Elf in hand, Strike It Rich in the graveyard, Lab Bear on top of the library. Cara: Lab Ox, Momentary Blink in the graveyard.',
    steps: ['You try to cast Toski from the command zone', 'You try to cast Strike It Rich by flashback', 'You cast Bloodbraid Elf from hand; cascade and the Elf resolve (if You may cast the exiled card, You do)', 'Cara tries to cast Momentary Blink by flashback on Lab Ox', 'Opp tries to cast Rite of Harmony by flashback'],
    seats: [{ command: ['Toski, Bearer of Secrets'], hand: ['Bloodbraid Elf'], graveyard: ['Strike It Rich'], library: ['Lab Bear'] }, { battlefield: ['Drannith Magistrate'], graveyard: ['Rite of Harmony'] }, { battlefield: ['Lab Ox'], graveyard: ['Momentary Blink'] }],
    play: (s) => {
      note(s).a = s.tries(() => s.casts('Toski, Bearer of Secrets', 0, { from: 'command' }));
      note(s).b = s.tries(() => s.casts('Strike It Rich', 0, { from: 'graveyard', alt: 'flashback' }));
      s.casts('Bloodbraid Elf', 0); s.all_();
      note(s).c = s.tries(() => s.casts('Momentary Blink', 2, { from: 'graveyard', alt: 'flashback', at: 'Lab Ox' }));
      note(s).d = s.tries(() => s.casts('Rite of Harmony', 1, { from: 'graveyard', alt: 'flashback' })); s.all_();
    },
    facts: [
      { ask: 'Could You cast the commander from the command zone?', be: false, rule: '601.3', see: (s) => note(s).a },
      { ask: 'Could You cast Strike It Rich by flashback?', be: false, rule: '101.2', see: (s) => note(s).b },
      { ask: 'Where is Lab Bear at the end?', be: 'You library', rule: '702.85a', see: (s) => s.where('Lab Bear') },
      { ask: 'Could Cara cast Momentary Blink by flashback?', be: false, rule: '101.2', see: (s) => note(s).c },
      { ask: 'Could Opp cast Rite of Harmony by flashback?', be: true, rule: '702.34a', see: (s) => note(s).d },
    ],
  },
  {
    id: 'S-CC-08', seam: "costs × waterbend paid with an artifact and a creature; can't × a sacrifice that isn't a cost",
    setup: "You: Lab Bear, Lab Relic, 1 Island, Aang's Iceberg in hand. Opp: Lab Ox. Cara: Yasharn, Implacable Earth.",
    steps: ["You cast Aang's Iceberg; its trigger exiles Lab Ox", "You activate the Iceberg's waterbend {3} ability by tapping Lab Bear, Lab Relic and the Island; it resolves"],
    seats: [{ battlefield: ['Lab Bear', 'Lab Relic', 'Island'], hand: ["Aang's Iceberg"] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Yasharn, Implacable Earth'] }],
    play: (s) => {
      s.choose(0, 'Lab Ox'); s.casts("Aang's Iceberg", 0); s.all_(); s.mark('iced');
      s.choose(0, 'Lab Bear', 'Lab Relic'); s.activate("Aang's Iceberg", 0, 0, { pay: ['Island'] }); s.all_();
    },
    facts: [
      { ask: 'Where is Lab Ox after the enters trigger?', be: 'Opp exile', rule: '406.1', at: 'iced', see: (s) => s.where('Lab Ox') },
      { ask: 'Are Lab Bear and Lab Relic tapped at the end?', be: [true, true], rule: '701.67a', see: (s) => [s.tapped('Lab Bear'), s.tapped('Lab Relic')] },
      { ask: "Where is Aang's Iceberg at the end?", be: 'You graveyard', rule: '701.21a', see: (s) => s.where("Aang's Iceberg") },
      { ask: 'Where is Lab Ox at the end?', be: 'Opp battlefield', rule: '610.3', see: (s) => s.where('Lab Ox') },
    ],
  },
  {
    id: 'S-CC-09', seam: "can't × opponents' spells, creature abilities, mana abilities, land abilities and triggers in one turn",
    setup: 'You: Grand Abolisher, Lab Rite in hand. Opp: Esper Sentinel, Lab Bolt in hand. Cara: Linvala, Shield of Sea Gate, Windswept Heath. Dani: Elvish Mystic. Everyone has 40 life.',
    steps: ["It is the main phase of You. You cast Lab Rite; Opp's Esper Sentinel triggers", 'Opp tries to cast Lab Bolt at You', "Cara tries to activate Linvala's sacrifice ability", "Dani tries to activate Elvish Mystic's mana ability", 'Cara activates Windswept Heath and finds a Forest', "Everything resolves; You don't pay for Esper Sentinel"],
    seats: [{ battlefield: ['Grand Abolisher'], hand: ['Lab Rite'] }, { battlefield: ['Esper Sentinel'], hand: ['Lab Bolt'] }, { battlefield: ['Linvala, Shield of Sea Gate', 'Windswept Heath'] }, { battlefield: ['Elvish Mystic'] }],
    play: (s) => {
      s.no(0); s.casts('Lab Rite', 0);
      note(s).a = s.tries(() => s.casts('Lab Bolt', 1, { at: 'You' }));
      note(s).b = s.tries(() => s.activate('Linvala, Shield of Sea Gate', 0, 2));
      note(s).c = s.tries(() => s.activate('Elvish Mystic', 0, 3, { mana: true }));
      s.choose(2, 'Forest'); s.activate('Windswept Heath', 0, 2); s.all_();
    },
    facts: [
      { ask: 'Could Opp cast Lab Bolt?', be: false, rule: '101.2', see: (s) => note(s).a },
      { ask: "Could Cara activate Linvala's ability?", be: false, rule: '602.5', see: (s) => note(s).b },
      { ask: "Could Dani activate Elvish Mystic's mana ability?", be: false, rule: '605.3', see: (s) => note(s).c },
      { ask: "Cara's life and number of Forests on the battlefield", be: [39, 1], rule: '602.2', see: (s) => [s.life(2), s.count('Forest', 2)] },
      { ask: "How many cards are in Opp's hand at the end?", be: 2, rule: '603.2', see: (s) => s.handSize(1) },
    ],
  },
  {
    id: 'S-CC-10', seam: "can't × gaining life as part of a drain, and the triggers that would follow",
    setup: 'You: Vito, Thorn of the Dusk Rose, Lab Ox (3/3), Rite of Consumption in hand. Opp: Erebos, God of the Dead. Cara: nothing. Dani: Blood Artist. Everyone has 40 life.',
    steps: ['You cast Rite of Consumption at Cara, sacrificing Lab Ox', "Dani's Blood Artist trigger targets Cara", 'Everything resolves'],
    seats: [{ battlefield: ['Vito, Thorn of the Dusk Rose', 'Lab Ox'], hand: ['Rite of Consumption'] }, { battlefield: ['Erebos, God of the Dead'] }, {}, { battlefield: ['Blood Artist'] }],
    play: (s) => { s.choose(3, 'Cara'); s.casts('Rite of Consumption', 0, { at: ['Cara', 'Lab Ox'] }); s.all_(); },
    facts: [
      { ask: "Cara's life at the end", be: 36, rule: '119.3', see: (s) => s.life(2) },
      { ask: 'The life of You at the end', be: 40, rule: '119.7', see: (s) => s.life(0) },
      { ask: "Dani's life at the end", be: 40, rule: '119.7', see: (s) => s.life(3) },
      { ask: "Opp's life at the end", be: 40, rule: '119.9', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-CC-11', seam: "can't × paying life when the life total can't change",
    setup: "You (40 life): Platinum Emperion, Prismatic Vista, hand Toxic Deluge and Night's Whisper. Opp: Lab Zap in hand.",
    steps: ['You try to activate Prismatic Vista', 'You try to cast Toxic Deluge with X = 2', 'You cast Toxic Deluge with X = 0; it resolves', "You cast Night's Whisper; it resolves", 'Opp casts Lab Zap at You; it resolves'],
    seats: [{ battlefield: ['Platinum Emperion', 'Prismatic Vista'], hand: ['Toxic Deluge', "Night's Whisper"] }, { hand: ['Lab Zap'] }],
    play: (s) => {
      // (What should be refused is put back when it isn't, so that the rest is still played as written.)
      const was = s.t; note(s).a = s.tries(() => s.activate('Prismatic Vista', 0, 0)); s.t = was;
      note(s).b = s.tries(() => s.casts('Toxic Deluge', 0, { x: 2 })); s.t = was;
      note(s).c = s.tries(() => s.casts('Toxic Deluge', 0, { x: 0 })); s.all_();
      s.casts("Night's Whisper", 0); s.all_(); s.casts('Lab Zap', 1, { at: 'You' }); s.all_();
    },
    facts: [
      { ask: 'Could You activate Prismatic Vista?', be: false, rule: '119.8', see: (s) => note(s).a },
      { ask: 'Could You cast Toxic Deluge with X = 2?', be: false, rule: '119.8', see: (s) => note(s).b },
      { ask: 'Could You cast Toxic Deluge with X = 0?', be: true, rule: '119.4b', see: (s) => note(s).c },
      { ask: 'The life of You at the end', be: 40, rule: '101.2', see: (s) => s.life(0) },
      { ask: 'How many cards are in the hand of You at the end?', be: 2, rule: '101.3', see: (s) => s.handSize(0) },
    ],
  },
  {
    id: 'S-CC-12', seam: "costs × paying exactly all life, can't × losing the game until the protector dies",
    setup: 'You (40 life): Darksteel Angel, Prismatic Vista, Toxic Deluge in hand. Opp: Lab Ox. Cara: Lab Bear.',
    steps: ['You try to cast Toxic Deluge with X = 41', 'You cast Toxic Deluge with X = 40', 'With it on the stack, You try to activate Prismatic Vista', 'Toxic Deluge resolves'],
    seats: [{ battlefield: ['Darksteel Angel', 'Prismatic Vista'], hand: ['Toxic Deluge'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }],
    play: (s) => {
      note(s).a = s.tries(() => s.casts('Toxic Deluge', 0, { x: 41 }));
      s.casts('Toxic Deluge', 0, { x: 40 }); s.mark('paid');
      note(s).b = s.tries(() => s.activate('Prismatic Vista', 0, 0));
      s.resolve();
    },
    facts: [
      { ask: 'Could You cast Toxic Deluge with X = 41?', be: false, rule: '119.4', see: (s) => note(s).a },
      { ask: 'The life of You with the X = 40 Deluge on the stack, and have You lost?', be: [0, false], rule: '101.2', at: 'paid', see: (s) => [s.life(0), s.lost(0)] },
      { ask: 'Could You then activate Prismatic Vista?', be: false, rule: '119.4', see: (s) => note(s).b },
      { ask: 'Have You lost at the end?', be: true, rule: '704.5a', see: (s) => s.lost(0) },
      { ask: 'Where is Lab Ox at the end?', be: 'Opp graveyard', rule: '704.5f', see: (s) => s.where('Lab Ox') },
    ],
  },
  {
    id: 'S-CC-13', seam: "can't × sacrificing or paying life as a cost, for everybody",
    setup: 'Opp: Yasharn, Implacable Earth, Deadly Dispute in hand. You (40 life): Lab Ox, Prismatic Vista, Evolving Wilds, hand Village Rites, Primal Growth and Crop Rotation.',
    steps: ['You try to cast Village Rites sacrificing Lab Ox', 'You try to activate Prismatic Vista', 'You try to cast Primal Growth kicked, sacrificing Lab Ox', 'Opp tries to cast Deadly Dispute sacrificing Yasharn', 'You cast Crop Rotation sacrificing Evolving Wilds and finds a Forest'],
    seats: [{ battlefield: ['Lab Ox', 'Prismatic Vista', 'Evolving Wilds'], hand: ['Village Rites', 'Primal Growth', 'Crop Rotation'] }, { battlefield: ['Yasharn, Implacable Earth'], hand: ['Deadly Dispute'] }],
    play: (s) => {
      // (What should be refused is put back when it isn't.)
      const was = s.t; note(s).a = s.tries(() => s.casts('Village Rites', 0)); s.t = was;
      note(s).b = s.tries(() => s.activate('Prismatic Vista', 0, 0)); s.t = was;
      note(s).c = s.tries(() => s.casts('Primal Growth', 0, { kicked: 1 })); s.t = was;
      note(s).d = s.tries(() => s.casts('Deadly Dispute', 1)); s.t = was;
      s.choose(0, 'Evolving Wilds'); s.choose(0, 'Forest'); s.casts('Crop Rotation', 0); s.all_();
    },
    facts: [
      { ask: 'Could You cast Village Rites?', be: false, rule: '101.2', see: (s) => note(s).a },
      { ask: 'Could You activate Prismatic Vista?', be: false, rule: '101.2', see: (s) => note(s).b },
      { ask: 'Could You cast Primal Growth kicked?', be: false, rule: '702.33a', see: (s) => note(s).c },
      { ask: 'Could Opp cast Deadly Dispute?', be: false, rule: '101.2', see: (s) => note(s).d },
      { ask: 'Where is Evolving Wilds and how many Forests do You control at the end?', be: ['You graveyard', 1], rule: '118.8', see: (s) => [s.where('Evolving Wilds'), s.count('Forest', 0)] },
    ],
  },
  {
    id: 'S-CC-14', seam: "can't × a sacrifice during resolution; costs × the land of an Adventure played from exile",
    setup: 'You: Lab Relic, 5 Swamp, hand Midgar, City of Mako (its Adventure is Reactor Raid) and Island. Opp: Yasharn, Implacable Earth. Cara: Thalia, Guardian of Thraben.',
    steps: ['You cast Reactor Raid, paying with Swamps', 'As it resolves, You choose to sacrifice Lab Relic', 'You play Midgar from exile', 'You try to play Island from hand'],
    seats: [{ battlefield: ['Lab Relic', ...n(5, 'Swamp')], hand: ['Midgar, City of Mako', 'Island'] }, { battlefield: ['Yasharn, Implacable Earth'] }, { battlefield: ['Thalia, Guardian of Thraben'] }],
    play: (s) => {
      s.yes(0); s.choose(0, 'Lab Relic'); s.casts('Midgar, City of Mako', 0, { half: 1, pay: 'lands' }); s.all_(); s.mark('raid');
      s.land('Midgar, City of Mako', 0); note(s).a = tryLand(s, 'Island');
    },
    facts: [
      { ask: 'How many of the 5 Swamps are untapped after Reactor Raid?', be: 1, rule: '601.2f', at: 'raid', see: (s) => free(s, 0, 'Swamp') },
      { ask: 'Where are Lab Relic and Midgar after Reactor Raid resolves?', be: ['You graveyard', 'You exile'], rule: '716.3d', at: 'raid', see: (s) => [s.where('Lab Relic'), s.where('Midgar, City of Mako')] },
      { ask: 'How many cards are in the hand of You then?', be: 3, rule: '118.12', at: 'raid', see: (s) => s.handSize(0) },
      { ask: 'Is Midgar on the battlefield at the end, and is it tapped?', be: ['You battlefield', true], rule: '116.2a', see: (s) => [s.where('Midgar, City of Mako'), s.tapped('Midgar, City of Mako')] },
      { ask: 'How many Islands do You control after trying?', be: 0, rule: '305.2b', see: (s) => note(s).a },
    ],
  },
  {
    id: 'S-CC-15', seam: "can't × being made to sacrifice, beside a sacrifice as one's own cost",
    setup: 'You: Crackling Doom in hand. Opp: Sigarda, Host of Herons, Lab Bear, Village Rites in hand. Cara: Lab Ox (3/3), Lab Elf (1/1). Dani: Lab Dragon. Everyone has 40 life.',
    steps: ['You cast Crackling Doom; it resolves', 'Opp casts Village Rites sacrificing Lab Bear; it resolves'],
    seats: [{ hand: ['Crackling Doom'] }, { battlefield: ['Sigarda, Host of Herons', 'Lab Bear'], hand: ['Village Rites'] }, { battlefield: ['Lab Ox', 'Lab Elf'] }, { battlefield: ['Lab Dragon'] }],
    play: (s) => { s.casts('Crackling Doom', 0); s.all_(); s.mark('doom'); s.choose(1, 'Lab Bear'); note(s).a = s.tries(() => s.casts('Village Rites', 1)); s.all_(); },
    facts: [
      { ask: 'Where is Sigarda after Crackling Doom?', be: 'Opp battlefield', rule: '101.2', at: 'doom', see: (s) => s.where('Sigarda, Host of Herons') },
      { ask: 'Where are Lab Ox, Lab Elf and Lab Dragon then?', be: ['Cara graveyard', 'Cara battlefield', 'Dani graveyard'], rule: '701.21a', at: 'doom', see: (s) => [s.where('Lab Ox'), s.where('Lab Elf'), s.where('Lab Dragon')] },
      { ask: "Opp's life then", be: 38, rule: '120.3a', at: 'doom', see: (s) => s.life(1) },
      { ask: 'Could Opp cast Village Rites?', be: true, rule: '118.8', see: (s) => note(s).a },
      { ask: "Where is Lab Bear and how many cards are in Opp's hand at the end?", be: ['Opp graveyard', 2], rule: '701.21a', see: (s) => [s.where('Lab Bear'), s.handSize(1)] },
    ],
  },
  {
    id: 'S-CC-16', seam: "can't × searching, with the cost already paid",
    setup: 'You: 2 Forest, Evolving Wilds, Crop Rotation in hand. Opp: Path to Exile in hand. Cara: Mindlock Orb, Lab Ox. Every library holds Forests.',
    steps: ['You cast Crop Rotation sacrificing Evolving Wilds; it resolves', "Opp casts Path to Exile on Cara's Lab Ox; it resolves; Cara takes whatever it offers"],
    seats: [{ battlefield: ['Forest', 'Forest', 'Evolving Wilds'], hand: ['Crop Rotation'] }, { hand: ['Path to Exile'] }, { battlefield: ['Mindlock Orb', 'Lab Ox'] }],
    play: (s) => { s.choose(0, 'Evolving Wilds'); note(s).a = s.tries(() => s.casts('Crop Rotation', 0)); s.all_(); s.casts('Path to Exile', 1, { at: 'Lab Ox' }); s.all_(); },
    facts: [
      { ask: 'Could You cast Crop Rotation?', be: true, rule: '601.2', see: (s) => note(s).a },
      { ask: 'Where is Evolving Wilds at the end?', be: 'You graveyard', rule: '601.2h', see: (s) => s.where('Evolving Wilds') },
      { ask: 'How many Forests do You and Cara control at the end?', be: [2, 0], rule: '101.2', see: (s) => [s.count('Forest', 0), s.count('Forest', 2)] },
      { ask: 'Where is Lab Ox?', be: 'Cara exile', rule: '101.3', see: (s) => s.where('Lab Ox') },
    ],
  },
  {
    id: 'S-CC-17', seam: "can't × attacking: one ban lifted by 'as though', another still there",
    setup: 'You: Walking Bulwark (0/3 defender), Angelic Wall (0/4 defender, flying). Opp (40 life): Magus of the Moat.',
    steps: ["You activate Walking Bulwark's ability on itself; it resolves", 'You activate it again on Angelic Wall; it resolves', 'You try to attack Opp with Walking Bulwark', 'You attack Opp with Angelic Wall alone; no blocks; combat damage'],
    seats: [{ battlefield: ['Walking Bulwark', 'Angelic Wall'] }, { battlefield: ['Magus of the Moat'] }],
    play: (s) => {
      s.activate('Walking Bulwark', 0, 0, { at: 'Walking Bulwark' }); s.all_(); s.activate('Walking Bulwark', 0, 0, { at: 'Angelic Wall' }); s.all_();
      note(s).a = s.tries(() => { s.attacks(['Walking Bulwark'], 1); return s.tapped('Walking Bulwark'); });
      s.attacks(['Angelic Wall'], 1); s.blocks(); s.damage();
    },
    facts: [
      { ask: 'Could You attack with Walking Bulwark?', be: false, rule: '508.1c', see: (s) => note(s).a },
      { ask: "Opp's life at the end", be: 36, rule: '609.4', see: (s) => s.life(1) },
      { ask: 'Are Walking Bulwark and Angelic Wall tapped at the end?', be: [false, true], rule: '508.1f', see: (s) => [s.tapped('Walking Bulwark'), s.tapped('Angelic Wall')] },
    ],
  },
  {
    id: 'S-CC-18', seam: "costs × 'only once each turn' after a change of control and after a change of zone",
    setup: 'Opp: Quirion Ranger, 3 Forest. You: 2 Forest, hand Act of Treason and Lab Blink. It is the turn of You.',
    steps: ["Opp activates Quirion Ranger (returning a Forest) targeting Quirion Ranger; it resolves", 'You cast Act of Treason on Quirion Ranger; it resolves', "You try to activate Quirion Ranger's ability", 'You cast Lab Blink on Quirion Ranger; it resolves', "Opp tries to activate Quirion Ranger's ability targeting itself; if it works it resolves"],
    seats: [{ battlefield: ['Forest', 'Forest'], hand: ['Act of Treason', 'Lab Blink'] }, { battlefield: ['Quirion Ranger', ...n(3, 'Forest')] }],
    play: (s) => {
      const q = s.one('Quirion Ranger'); // (By its id: You controls it later on.)
      s.choose(1, 'Forest'); s.activate(q, 0, 1, { at: q }); s.all_();
      s.casts('Act of Treason', 0, { at: q }); s.all_(); s.mark('stolen');
      const was = s.t; note(s).a = s.tries(() => s.activate(q, 0, 0, { at: q })); s.t = was;
      s.casts('Lab Blink', 0, { at: q }); s.all_();
      s.choose(1, 'Forest'); note(s).b = s.tries(() => s.activate(q, 0, 1, { at: q })); s.all_();
    },
    facts: [
      { ask: 'Who controls Quirion Ranger after Act of Treason?', be: 'You', rule: '613.1b', at: 'stolen', see: (s) => s.controller('Quirion Ranger') },
      { ask: 'Could You activate its ability?', be: false, rule: '602.5b', see: (s) => note(s).a },
      { ask: 'Could Opp activate its ability after Lab Blink?', be: true, rule: '400.7', see: (s) => note(s).b },
      { ask: 'How many Forests do You and Opp control at the end?', be: [2, 1], rule: '118.1', see: (s) => [s.count('Forest', 0), s.count('Forest', 1)] },
    ],
  },
  {
    id: 'S-CC-19', seam: "costs × 'spells as though they had flash' beside land plays and 'activate only as a sorcery'",
    setup: 'You: Leyline of Anticipation, Ba Sing Se, Island; hand Lab Rite, Lab Ox and Swamp.',
    steps: ["In Opp's upkeep You cast Lab Rite; it resolves", 'In that upkeep You cast Lab Ox; it resolves', "In that upkeep You try to activate Ba Sing Se's earthbend ability on Island", 'In that upkeep You try to play Swamp', "On You's next turn, main phase, You activate Ba Sing Se's earthbend ability on Island; it resolves"],
    seats: [{ battlefield: ['Leyline of Anticipation', 'Ba Sing Se', 'Island'], hand: ['Lab Rite', 'Lab Ox', 'Swamp'] }, {}, {}],
    play: (s) => {
      s.go('upkeep');
      note(s).a = s.tries(() => s.casts('Lab Rite', 0)); s.all_(); s.casts('Lab Ox', 0); s.all_();
      note(s).b = s.tries(() => s.activate('Ba Sing Se', 0, 0, { at: 'Island' }));
      s.prio(0); note(s).c = tryLand(s, 'Swamp'); s.mark('upkeep');
      s.turnOf(0); s.activate('Ba Sing Se', 0, 0, { at: 'Island' }); s.all_();
    },
    facts: [
      { ask: "Could You cast Lab Rite in Opp's upkeep?", be: true, rule: '609.4', see: (s) => note(s).a },
      { ask: 'Where is Lab Ox at the end of that upkeep?', be: 'You battlefield', rule: '608.3a', at: 'upkeep', see: (s) => s.where('Lab Ox') },
      { ask: "Could You activate Ba Sing Se's earthbend ability in that upkeep?", be: false, rule: '602.5d', see: (s) => note(s).b },
      { ask: 'How many Swamps do You control after trying to play one then?', be: 0, rule: '305.3', see: (s) => note(s).c },
      { ask: "Island's power/toughness at the end", be: '2/2', rule: '307.5', see: (s) => s.pt('Island') },
    ],
  },
  {
    id: 'S-CC-20', seam: "can't × responding to split second: spells, abilities, mana abilities, triggers",
    setup: "You: Lab Dragon, Elvish Mystic, hand Legolas's Quick Reflexes and Lab Bolt. Opp: Esper Sentinel, Linvala, Shield of Sea Gate, Lab Kill in hand.",
    steps: ["You cast Legolas's Quick Reflexes on Lab Dragon; Opp's Esper Sentinel triggers", 'With both on the stack: Opp tries Lab Kill on Elvish Mystic', "Opp tries Linvala's sacrifice ability", 'You try Lab Bolt at Opp', "You activate Elvish Mystic's mana ability", "Esper Sentinel's trigger resolves; You don't pay", "Legolas's Quick Reflexes resolves", 'Opp casts Lab Kill on Elvish Mystic; it resolves'],
    seats: [{ battlefield: ['Lab Dragon', 'Elvish Mystic'], hand: ["Legolas's Quick Reflexes", 'Lab Bolt'] }, { battlefield: ['Esper Sentinel', 'Linvala, Shield of Sea Gate'], hand: ['Lab Kill'] }],
    play: (s) => {
      s.casts("Legolas's Quick Reflexes", 0, { at: 'Lab Dragon' });
      note(s).a = s.tries(() => s.casts('Lab Kill', 1)); note(s).b = s.tries(() => s.activate('Linvala, Shield of Sea Gate', 0, 1)); note(s).c = s.tries(() => s.casts('Lab Bolt', 0));
      s.activate('Elvish Mystic', 0, 0, { mana: true }); s.no(0); s.resolve(); s.mark('trigger done'); s.all_();
      s.casts('Lab Kill', 1, { at: 'Elvish Mystic' }); s.all_();
    },
    facts: [
      { ask: 'Could Opp cast Lab Kill with the Quick Reflexes on the stack?', be: false, rule: '702.61a', see: (s) => note(s).a },
      { ask: "Could Opp activate Linvala's ability, and could You cast Lab Bolt, then?", be: [false, false], rule: '702.61a', see: (s) => [note(s).b, note(s).c] },
      { ask: 'Is Elvish Mystic tapped by then?', be: true, rule: '702.61b', at: 'trigger done', see: (s) => s.tapped('Elvish Mystic') },
      { ask: "How many cards are in Opp's hand once the Sentinel's trigger has resolved?", be: 2, rule: '702.61b', at: 'trigger done', see: (s) => s.handSize(1) },
      { ask: 'Was Lab Dragon among the targets offered to Opp when it cast Lab Kill at the end?', be: false, rule: '702.11b', see: (s) => s.askedOf(1, { offers: ['Lab Dragon'] }).length > 0 },
      { ask: 'Where is Elvish Mystic at the end?', be: 'You graveyard', rule: '701.8a', see: (s) => s.where('Elvish Mystic') },
    ],
  },
  {
    id: 'S-CC-21', seam: 'costs × sacrificing the reducer to pay the reduced cost, reductions beyond the generic part',
    setup: 'You (40 life): Temur Battlecrier (4/3), Lab Dragon (5/5), Goreclaw, Terror of Qal Sisma (4/3), Evercoat Ursine (6/5), 5 Forest, Momentous Fall in hand. Opp (40 life): Thalia, Guardian of Thraben. Cara (40 life): Blood Artist.',
    steps: ['On the turn of You, You cast Momentous Fall, sacrificing Temur Battlecrier and paying with Forests', "Cara's Blood Artist trigger targets Opp", 'Everything resolves'],
    seats: [{ battlefield: ['Temur Battlecrier', 'Lab Dragon', 'Goreclaw, Terror of Qal Sisma', 'Evercoat Ursine', ...n(5, 'Forest')], hand: ['Momentous Fall'] }, { battlefield: ['Thalia, Guardian of Thraben'] }, { battlefield: ['Blood Artist'] }],
    play: (s) => { s.choose(2, 'Opp'); s.choose(0, 'Temur Battlecrier'); s.casts('Momentous Fall', 0, { pay: 'lands' }); s.mark('cast'); s.all_(); },
    facts: [
      { ask: 'How many of the 5 Forests are untapped after casting?', be: 3, rule: '118.7a', at: 'cast', see: (s) => free(s, 0, 'Forest') },
      { ask: 'Where is Temur Battlecrier while Momentous Fall is on the stack?', be: 'You graveyard', rule: '601.2h', at: 'cast', see: (s) => s.where('Temur Battlecrier') },
      { ask: 'How many cards are in the hand of You at the end?', be: 4, rule: '608.2h', see: (s) => s.handSize(0) },
      { ask: 'The life of You, Opp and Cara at the end', be: [43, 39, 41], rule: '119.3', see: (s) => [s.life(0), s.life(1), s.life(2)] },
    ],
  },
  {
    id: 'S-CC-22', seam: 'costs × convoke, X, a tax, and a creature that just arrived',
    setup: 'You: 3 Plains, Lab Bear (green), Carven Caryatid (green), Elvish Warmaster (green), hand Lab Ox (green) and March of the Multitudes. Opp: Thalia, Guardian of Thraben.',
    steps: ['You cast Lab Ox; it resolves', 'The same turn You cast March of the Multitudes with X = 3, paying with the 3 Plains and by tapping Lab Ox, Lab Bear, Carven Caryatid and Elvish Warmaster', 'It resolves'],
    seats: [{ battlefield: [...n(3, 'Plains'), 'Lab Bear', 'Carven Caryatid', 'Elvish Warmaster'], hand: ['Lab Ox', 'March of the Multitudes'] }, { battlefield: ['Thalia, Guardian of Thraben'] }],
    play: (s) => {
      s.casts('Lab Ox', 0); s.all_();
      s.choose(0, 'Lab Ox', 'Lab Bear', 'Carven Caryatid', 'Elvish Warmaster');
      note(s).a = s.tries(() => s.casts('March of the Multitudes', 0, { x: 3, pay: n(3, 'Plains') })); s.all_();
    },
    facts: [
      { ask: 'Could You cast March of the Multitudes that way?', be: true, rule: '702.51a', see: (s) => note(s).a },
      { ask: 'Is Lab Ox tapped?', be: true, rule: '702.51a', see: (s) => s.tapped('Lab Ox') },
      { ask: 'How many Plains and how many of the other three creatures are untapped?', be: [0, 0], rule: '702.51b', see: (s) => [free(s, 0, 'Plains'), free(s, 0, 'Lab Bear') + free(s, 0, 'Carven Caryatid') + free(s, 0, 'Elvish Warmaster')] },
      { ask: 'How many Soldier tokens do You control?', be: 3, rule: '107.3a', see: (s) => s.count('Soldier', 0) },
    ],
  },
  {
    id: 'S-CC-23', seam: "costs × casting an opponent's card from their exile: controller and owner",
    setup: 'You: Ragavan, Nimble Pilferer (2/1), Faldorn, Dread Wolf Herald, 2 Swamp. Opp: no creatures, Zulaport Cutthroat on top of the library. Cara: Lab Kill in hand. Everyone has 40 life.',
    steps: ['You attack Opp with Ragavan; no blocks; damage; its trigger resolves', 'In the second main phase You cast Zulaport Cutthroat from exile, paying with the 2 Swamps; everything resolves', 'Cara casts Lab Kill on Zulaport Cutthroat; everything resolves'],
    seats: [{ battlefield: ['Ragavan, Nimble Pilferer', 'Faldorn, Dread Wolf Herald', 'Swamp', 'Swamp'] }, { library: ['Zulaport Cutthroat'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.attacks(['Ragavan, Nimble Pilferer'], 1); s.blocks(); s.damage(); s.mark('hit');
      s.casts(s.findAny('Zulaport Cutthroat', 1), 0, { from: 'exile', pay: n(2, 'Swamp') }); s.all_(); s.mark('cast');
      s.casts('Lab Kill', 2, { at: 'Zulaport Cutthroat' }); s.all_();
    },
    facts: [
      { ask: 'Where is Zulaport Cutthroat after combat?', be: 'Opp exile', rule: '406.1', at: 'hit', see: (s) => s.where('Zulaport Cutthroat') },
      { ask: 'Who controls Zulaport Cutthroat once it has resolved?', be: 'You', rule: '608.3a', at: 'cast', see: (s) => s.controller('Zulaport Cutthroat') },
      { ask: 'How many Wolf tokens do You control then?', be: 1, rule: '603.2', at: 'cast', see: (s) => s.count('Wolf', 0) },
      { ask: 'Where is Zulaport Cutthroat at the end?', be: 'Opp graveyard', rule: '404.1', see: (s) => s.where('Zulaport Cutthroat') },
      { ask: 'The life of You, Opp and Cara at the end', be: [41, 37, 39], rule: '119.3', see: (s) => [s.life(0), s.life(1), s.life(2)] },
    ],
  },
  {
    id: 'S-CC-24', seam: "costs × a card taken during another player's search, cast with any mana from that player's exile",
    setup: 'You: Demonic Tutor in hand, Swords to Plowshares on top of the library. Opp: Opposition Agent, 1 Forest. Cara (40 life): Lab Dragon (5/5).',
    steps: ['You cast Demonic Tutor; it resolves; the card found is Swords to Plowshares', 'Opp casts Swords to Plowshares from exile on Lab Dragon, paying with the Forest; it resolves'],
    seats: [{ hand: ['Demonic Tutor'], library: ['Swords to Plowshares'] }, { battlefield: ['Opposition Agent', 'Forest'] }, { battlefield: ['Lab Dragon'] }],
    play: (s) => {
      s.choose(1, 'Swords to Plowshares'); s.casts('Demonic Tutor', 0); s.all_(); s.mark('searched');
      note(s).a = s.tries(() => s.casts(s.findAny('Swords to Plowshares', 0), 1, { from: 'exile', at: 'Lab Dragon', pay: ['Forest'] })); s.all_();
    },
    facts: [
      { ask: 'Was Opp asked to pick the card in the search, with Swords to Plowshares on offer?', be: true, rule: '724.5', at: 'searched', see: (s) => s.askedOf(1, { offers: ['Swords to Plowshares'] }).length > 0 },
      { ask: 'Where is Swords to Plowshares after the search?', be: 'You exile', rule: '614.6', at: 'searched', see: (s) => s.where('Swords to Plowshares') },
      { ask: 'Could Opp cast it with the Forest?', be: true, rule: '609.4b', see: (s) => note(s).a },
      { ask: 'Where is Swords to Plowshares at the end?', be: 'You graveyard', rule: '608.2n', see: (s) => s.where('Swords to Plowshares') },
      { ask: "Cara's life at the end", be: 45, rule: '119.3', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-CC-25', seam: "costs × land plays: hand, graveyard, a second one, and one added by a sorcery",
    setup: 'You (40 life): Ramunap Excavator, Exploration, hand Swamp and Explore, Windswept Heath in the graveyard. The library holds only Forests.',
    steps: ['You play Swamp from hand', 'You play Windswept Heath from the graveyard, activates it and finds a Forest', 'You try to play Windswept Heath from the graveyard again', 'You cast Explore; it resolves', 'You play Windswept Heath from the graveyard, activates it and finds a Forest', 'You try to play Windswept Heath from the graveyard once more'],
    seats: [{ battlefield: ['Ramunap Excavator', 'Exploration'], hand: ['Swamp', 'Explore'], graveyard: ['Windswept Heath'] }, {}],
    play: (s) => {
      const h = 'Windswept Heath';
      s.land('Swamp', 0); s.land(h, 0); s.choose(0, 'Forest'); s.activate(h, 0, 0); s.all_(); s.mark('two');
      note(s).a = tryLand(s, h);
      s.casts('Explore', 0); s.all_(); note(s).b = tryLand(s, h);
      s.choose(0, 'Forest'); s.activate(h, 0, 0); s.all_(); note(s).c = tryLand(s, h);
    },
    facts: [
      { ask: 'How many Windswept Heaths do You control after the first attempt to replay it?', be: 0, rule: '305.2b', see: (s) => note(s).a },
      { ask: 'And after playing it following Explore?', be: 1, rule: '305.2a', see: (s) => note(s).b },
      { ask: 'And after the last attempt?', be: 0, rule: '305.2b', see: (s) => note(s).c },
      { ask: 'How many Forests do You control at the end?', be: 2, rule: '305.4', see: (s) => s.count('Forest', 0) },
      { ask: 'The life of You at the end', be: 38, rule: '118.3b', see: (s) => s.life(0) },
    ],
  },
  {
    id: 'S-CC-26', seam: 'costs × Room halves: mana value of the half cast, a tax by mana value and a reduction by type',
    setup: "You: Inquisitive Glimmer (2/3), 8 Plains, hand Dollmaker's Shop // Porcelain Gallery and Restricted Office // Lecture Hall. Opp: Reidane, God of the Worthy (2/3). Cara: Lab Ox (3/3), Abrupt Decay in hand.",
    steps: ["You cast Dollmaker's Shop, paying with Plains; it resolves", "Cara casts Abrupt Decay on Dollmaker's Shop if that is a legal target; it resolves", 'You cast Restricted Office, paying with Plains; it resolves, and what it triggers resolves'],
    seats: [{ battlefield: ['Inquisitive Glimmer', ...n(8, 'Plains')], hand: ["Dollmaker's Shop", 'Restricted Office'] }, { battlefield: ['Reidane, God of the Worthy'] }, { battlefield: ['Lab Ox'], hand: ['Abrupt Decay'] }],
    play: (s) => {
      s.casts("Dollmaker's Shop", 0, { half: 0, pay: 'lands' }); s.all_(); s.mark('shop');
      s.casts('Abrupt Decay', 2, { at: "Dollmaker's Shop" }); s.all_(); s.mark('decay');
      s.casts('Restricted Office', 0, { half: 0, pay: 'lands' }); s.all_();
    },
    facts: [
      { ask: "How many of the 8 Plains are untapped after Dollmaker's Shop?", be: 7, rule: '709.3a', at: 'shop', see: (s) => free(s, 0, 'Plains') },
      { ask: "Where is Dollmaker's Shop after Abrupt Decay?", be: 'You graveyard', rule: '709.5', at: 'decay', see: (s) => s.where("Dollmaker's Shop") },
      { ask: 'How many Plains are untapped after Restricted Office?', be: 2, rule: '601.2f', see: (s) => free(s, 0, 'Plains') },
      { ask: 'Where are Lab Ox and Reidane at the end?', be: ['Cara graveyard', 'Opp battlefield'], rule: '709.5h', see: (s) => [s.where('Lab Ox'), s.where('Reidane, God of the Worthy')] },
    ],
  },
  {
    id: 'S-CC-27', seam: 'costs × an Adventure, its creature from exile under a tax, and what is left afterwards',
    setup: 'You: 9 Island, Brazen Borrower (its Adventure is Petty Theft) in hand. Opp: Aven Interrupter, Lab Ox. Cara: Lab Kill in hand.',
    steps: ["You cast Petty Theft on Lab Ox, paying with Islands; it resolves", 'You try to cast Petty Theft from exile on Aven Interrupter', 'You cast Brazen Borrower from exile, paying with Islands; it resolves', 'Cara casts Lab Kill on Brazen Borrower; it resolves', 'You try to cast Brazen Borrower from the graveyard'],
    seats: [{ battlefield: n(9, 'Island'), hand: ['Brazen Borrower'] }, { battlefield: ['Aven Interrupter', 'Lab Ox'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      const b = 'Brazen Borrower';
      s.casts(b, 0, { half: 1, at: 'Lab Ox', pay: 'lands' }); s.all_(); s.mark('theft');
      note(s).a = s.tries(() => s.casts(b, 0, { from: 'exile', half: 1 }));
      s.casts(b, 0, { from: 'exile', half: 0, pay: 'lands' }); s.all_(); s.mark('borrower');
      s.casts('Lab Kill', 2, { at: b }); s.all_(); s.no(0); note(s).b = s.tries(() => s.casts(b, 0, { from: 'graveyard', half: 0 }));
    },
    facts: [
      { ask: 'Where are Brazen Borrower and Lab Ox after Petty Theft resolves?', be: ['You exile', 'Opp hand'], rule: '716.3d', at: 'theft', see: (s) => [s.where('Brazen Borrower'), s.where('Lab Ox')] },
      { ask: 'How many of the 9 Islands are untapped then?', be: 7, rule: '716.3a', at: 'theft', see: (s) => free(s, 0, 'Island') },
      { ask: 'Could You cast Petty Theft from exile?', be: false, rule: '716.3d', see: (s) => note(s).a },
      { ask: 'How many Islands are untapped once Brazen Borrower has resolved?', be: 2, rule: '601.2f', at: 'borrower', see: (s) => free(s, 0, 'Island') },
      { ask: 'Could You cast Brazen Borrower from the graveyard?', be: false, rule: '601.3', see: (s) => note(s).b },
    ],
  },
  {
    id: 'S-CC-28', seam: 'costs × one card with two alternative costs from the graveyard, and where each sends it',
    setup: 'You: Underworld Breach, 5 Mountain, no hand; graveyard: Faithless Looting and 3 Island. The library holds only Forests. Opp: Lab No in hand.',
    steps: ['You cast Faithless Looting by the escape Underworld Breach gives it, exiling the 3 Islands and paying with Mountains; it resolves and You discard the two Forests drawn', 'You cast Faithless Looting by its flashback, paying with Mountains', 'Opp counters it with Lab No'],
    seats: [{ battlefield: ['Underworld Breach', ...n(5, 'Mountain')], graveyard: ['Faithless Looting', ...n(3, 'Island')] }, { hand: ['Lab No'] }],
    play: (s) => {
      const l = 'Faithless Looting';
      s.choose(0, ...n(3, 'Island')); s.casts(l, 0, { from: 'graveyard', alt: 'escape', pay: 'lands' }); s.all_(); s.mark('escaped');
      s.casts(l, 0, { from: 'graveyard', alt: 'flashback', pay: 'lands' }); s.casts('Lab No', 1, { at: l }); s.all_();
    },
    facts: [
      { ask: 'Where is Faithless Looting after resolving the first time?', be: 'You graveyard', rule: '702.138a', at: 'escaped', see: (s) => s.where('Faithless Looting') },
      { ask: 'How many Mountains are untapped, and how many cards are in the graveyard of You, then?', be: [4, 3], rule: '601.2h', at: 'escaped', see: (s) => [free(s, 0, 'Mountain'), grave(s, 0)] },
      { ask: 'Where is Faithless Looting after being countered?', be: 'You exile', rule: '702.34a', see: (s) => s.where('Faithless Looting') },
      { ask: 'How many Mountains are untapped at the end?', be: 1, rule: '118.9a', see: (s) => free(s, 0, 'Mountain') },
    ],
  },
  {
    id: 'S-CC-29', seam: "costs × 'the first creature spell each turn': flash and reduction, countered, on two opponents' turns",
    setup: 'You: Radagast of Rhosgobel, 5 Forest, hand Beast Whisperer, Lab Bear and Lab Rite. Opp: Lab No in hand. Cara: nothing.',
    steps: ["In Opp's upkeep You try to cast Lab Rite", 'You cast Beast Whisperer, paying with Forests', 'Opp counters it with Lab No', 'Still in that upkeep, You try to cast Lab Bear', "In Cara's upkeep You cast Lab Bear; it resolves"],
    seats: [{ battlefield: ['Radagast of Rhosgobel', ...n(5, 'Forest')], hand: ['Beast Whisperer', 'Lab Bear', 'Lab Rite'] }, { hand: ['Lab No'] }, {}],
    play: (s) => {
      s.go('upkeep'); note(s).a = s.tries(() => s.casts('Lab Rite', 0));
      s.casts('Beast Whisperer', 0, { pay: 'lands' }); s.mark('cast'); s.casts('Lab No', 1, { at: 'Beast Whisperer' }); s.all_();
      note(s).b = s.tries(() => s.casts('Lab Bear', 0));
      s.go('main1'); s.go('upkeep'); note(s).c = s.tries(() => s.casts('Lab Bear', 0)); s.all_();
    },
    facts: [
      { ask: "Could You cast Lab Rite in Opp's upkeep?", be: false, rule: '307.1', see: (s) => note(s).a },
      { ask: 'How many of the 5 Forests are untapped after casting Beast Whisperer?', be: 3, rule: '118.7a', at: 'cast', see: (s) => free(s, 0, 'Forest') },
      { ask: "Could You cast Lab Bear in Opp's upkeep after that?", be: false, rule: '601.2i', see: (s) => note(s).b },
      { ask: "Could You cast Lab Bear in Cara's upkeep?", be: true, rule: '609.4', see: (s) => note(s).c },
    ],
  },
  {
    id: 'S-CC-30', seam: "can't × casting spells of even mana value: overload, X, kicker",
    setup: 'You (40 life): Void Winnower. Opp: hand Song of Totentanz and Burst Lightning. Cara: Cyclonic Rift in hand.',
    steps: ["It is Opp's main phase. Opp tries to cast Song of Totentanz with X = 1", 'Opp casts Song of Totentanz with X = 2; it resolves', 'Cara tries to cast Cyclonic Rift for its overload cost', 'Opp casts Burst Lightning kicked at You; it resolves'],
    seats: [{ battlefield: ['Void Winnower'] }, { hand: ['Song of Totentanz', 'Burst Lightning'] }, { hand: ['Cyclonic Rift'] }],
    play: (s) => {
      s.turnOf(1); const was = s.t; note(s).a = s.tries(() => s.casts('Song of Totentanz', 1, { x: 1 })); s.t = was;
      note(s).b = s.tries(() => s.casts('Song of Totentanz', 1, { x: 2 })); s.all_();
      note(s).c = s.tries(() => s.casts('Cyclonic Rift', 2, { alt: 'overload' }));
      s.casts('Burst Lightning', 1, { kicked: 1, at: 'You' }); s.all_();
    },
    facts: [
      { ask: 'Could Opp cast Song of Totentanz with X = 1?', be: false, rule: '202.3e', see: (s) => note(s).a },
      { ask: 'Could Opp cast it with X = 2?', be: true, rule: '601.3a', see: (s) => note(s).b },
      { ask: 'How many Rat tokens does Opp control?', be: 2, rule: '107.3a', see: (s) => s.count('Rat', 1) },
      { ask: 'Could Cara cast Cyclonic Rift for its overload cost?', be: false, rule: '118.9c', see: (s) => note(s).c },
      { ask: 'The life of You at the end', be: 36, rule: '118.8d', see: (s) => s.life(0) },
    ],
  },
  {
    id: 'S-CC-31', seam: 'costs × commander tax counts castings from the command zone only; a reducer does not reduce itself',
    setup: 'You: commander Goreclaw, Terror of Qal Sisma in the command zone (never cast yet), 15 Forest. Opp: hand Lab Bounce and Lab Kill.',
    steps: ['You cast Goreclaw from the command zone, paying with Forests; it resolves', 'Opp casts Lab Bounce on it; You let it go to hand', 'You cast Goreclaw from hand, paying with Forests; it resolves', 'Opp casts Lab Kill on it; You put it into the command zone', 'You cast Goreclaw from the command zone, paying with Forests; it resolves'],
    seats: [{ command: ['Goreclaw, Terror of Qal Sisma'], battlefield: n(15, 'Forest') }, { hand: ['Lab Bounce', 'Lab Kill'] }],
    play: (s) => {
      const g = 'Goreclaw, Terror of Qal Sisma';
      s.casts(g, 0, { from: 'command', pay: 'lands' }); s.all_(); s.mark('one');
      s.no(0); s.casts('Lab Bounce', 1, { at: g }); s.all_(); s.mark('hand');
      s.casts(g, 0, { from: 'hand', pay: 'lands' }); s.all_(); s.mark('two');
      s.yes(0); s.casts('Lab Kill', 1, { at: g }); s.all_();
      s.casts(g, 0, { from: 'command', pay: 'lands' }); s.all_();
    },
    facts: [
      { ask: 'How many of the 15 Forests are untapped after the first casting?', be: 11, rule: '601.2f', at: 'one', see: (s) => free(s, 0, 'Forest') },
      { ask: 'Where is Goreclaw after Lab Bounce?', be: 'You hand', rule: '903.9b', at: 'hand', see: (s) => s.where('Goreclaw, Terror of Qal Sisma') },
      { ask: 'How many Forests are untapped after the second casting?', be: 7, rule: '903.8', at: 'two', see: (s) => free(s, 0, 'Forest') },
      { ask: 'How many Forests are untapped after the third casting?', be: 1, rule: '903.8', see: (s) => free(s, 0, 'Forest') },
    ],
  },
  {
    id: 'S-CC-32', seam: "costs × an opponent's card played for free that still has an additional cost",
    setup: 'You: Dauthi Voidwalker, 2 Island, Lab Bear in hand. Cara: hand Big Score and Lab Ox. Opp: nothing.',
    steps: ['On the turn of You, Cara casts Big Score discarding Lab Ox; it resolves', 'You activate Dauthi Voidwalker and chooses Big Score', 'You cast Big Score from exile without paying its mana cost, discarding Lab Bear; it resolves'],
    seats: [{ battlefield: ['Dauthi Voidwalker', 'Island', 'Island'], hand: ['Lab Bear'] }, {}, { hand: ['Big Score', 'Lab Ox'] }],
    play: (s) => {
      s.casts('Big Score', 2, { at: 'Lab Ox' }); s.all_(); s.mark('cara');
      s.choose(0, 'Big Score'); s.activate('Dauthi Voidwalker', 0, 0); s.all_();
      s.casts(s.findAny('Big Score', 2), 0, { from: 'exile', free: true, at: 'Lab Bear', pay: 'lands' }); s.all_();
    },
    facts: [
      { ask: "Where are Lab Ox and Big Score after Cara's casting?", be: ['Cara exile', 'Cara exile'], rule: '614.6', at: 'cara', see: (s) => [s.where('Lab Ox'), s.where('Big Score')] },
      { ask: 'Where is Lab Bear at the end?', be: 'You graveyard', rule: '118.9d', see: (s) => s.where('Lab Bear') },
      { ask: 'How many Treasures do You and Cara control at the end?', be: [2, 2], rule: '601.2a', see: (s) => [s.count('Treasure', 0), s.count('Treasure', 2)] },
      { ask: 'How many of the 2 Islands of You are untapped?', be: 2, rule: '118.9', see: (s) => free(s, 0, 'Island') },
      { ask: 'Where is Big Score at the end?', be: 'Cara graveyard', rule: '608.2n', see: (s) => s.where('Big Score') },
    ],
  },
  {
    id: 'S-CC-33', seam: "costs × a face-down spell: which reductions apply; can't × being countered while face down",
    setup: 'You: Dream Chisel, Obscuring Aether, Ruby Medallion, 3 Mountain, Akroma, Angel of Fury in hand. Opp: Lab No in hand.',
    steps: ['You cast Akroma face down with morph, paying with Mountains', 'Opp casts Lab No on the face-down spell; it resolves'],
    seats: [{ battlefield: ['Dream Chisel', 'Obscuring Aether', 'Ruby Medallion', ...n(3, 'Mountain')], hand: ['Akroma, Angel of Fury'] }, { hand: ['Lab No'] }],
    play: (s) => {
      s.casts('Akroma, Angel of Fury', 0, { faceDown: 'morph', pay: 'lands' }); s.mark('cast');
      s.casts('Lab No', 1); s.all_();
    },
    facts: [
      { ask: 'How many of the 3 Mountains are untapped after casting?', be: 2, rule: '708.4', at: 'cast', see: (s) => free(s, 0, 'Mountain') },
      { ask: 'Where is Akroma, Angel of Fury at the end?', be: 'You graveyard', rule: '708.2', see: (s) => s.where('Akroma, Angel of Fury') },
      { ask: 'Where is Lab No at the end?', be: 'Opp graveyard', rule: '608.2n', see: (s) => s.where('Lab No') },
    ],
  },
  {
    id: 'S-CC-34', seam: "can't × untapping in the untap step, untapped by an ability whose cost is a land",
    setup: 'You: Exhaustion in hand. Opp: Elvish Mystic, Sol Ring, Scryb Ranger, 2 Forest.',
    steps: ['On the turn of You, Opp activates the mana abilities of Elvish Mystic and Sol Ring', 'You cast Exhaustion targeting Opp; it resolves', "In Opp's next main phase Opp activates Scryb Ranger, returning a Forest, targeting Elvish Mystic; it resolves"],
    seats: [{ hand: ['Exhaustion'] }, { battlefield: ['Elvish Mystic', 'Sol Ring', 'Scryb Ranger', 'Forest', 'Forest'] }, {}],
    play: (s) => {
      s.activate('Elvish Mystic', 0, 1, { mana: true }); s.activate('Sol Ring', 0, 1, { mana: true });
      s.go('main2'); // (Passing priority round for Opp's mana ended the first main phase.)
      s.casts('Exhaustion', 0, { at: 'Opp' }); s.all_(); s.turnOf(1); s.mark('untapped');
      s.choose(1, 'Forest'); s.activate('Scryb Ranger', 0, 1, { at: 'Elvish Mystic' }); s.all_();
    },
    facts: [
      { ask: "Are Elvish Mystic and Sol Ring tapped when Opp's main phase begins?", be: [true, false], rule: '502.3', at: 'untapped', see: (s) => [s.tapped('Elvish Mystic'), s.tapped('Sol Ring')] },
      { ask: 'Is Elvish Mystic tapped at the end?', be: false, rule: '701.26b', see: (s) => s.tapped('Elvish Mystic') },
      { ask: 'How many Forests does Opp control at the end?', be: 1, rule: '118.1', see: (s) => s.count('Forest', 1) },
    ],
  },
  {
    id: 'S-CC-35', seam: "can't × casting and playing from hand, permitted from the library and the command zone",
    setup: 'You: Experimental Frenzy; commander Rhonas the Indomitable in the command zone; hand Lab Bolt and Island; library: Lab Bear on top, then Forests. Opp: 40 life.',
    steps: ['You try to cast Lab Bolt from hand', 'You try to play Island from hand', 'You cast Lab Bear from the top of the library; it resolves', 'You play the Forest that is now on top of the library', 'You try to cast Rhonas from the command zone; if it works it resolves', "You activate Experimental Frenzy's {3}{R} ability; it resolves", 'You cast Lab Bolt from hand at Opp; it resolves'],
    seats: [{ battlefield: ['Experimental Frenzy'], command: ['Rhonas the Indomitable'], hand: ['Lab Bolt', 'Island'], library: ['Lab Bear'] }, {}],
    play: (s) => {
      const was = s.t; note(s).a = s.tries(() => s.casts('Lab Bolt', 0)); s.t = was; note(s).b = tryLand(s, 'Island'); s.t = was;
      s.casts('Lab Bear', 0, { from: 'library' }); s.all_(); s.land('Forest', 0);
      note(s).c = s.tries(() => s.casts('Rhonas the Indomitable', 0, { from: 'command' })); s.all_(); s.mark('frenzy');
      s.activate('Experimental Frenzy', 0, 0); s.all_(); s.casts('Lab Bolt', 0, { at: 'Opp' }); s.all_();
    },
    facts: [
      { ask: 'Could You cast Lab Bolt from hand at first?', be: false, rule: '101.2', see: (s) => note(s).a },
      { ask: 'How many Islands do You control after trying to play one?', be: 0, rule: '101.2', see: (s) => note(s).b },
      { ask: 'Where is Lab Bear, and how many Forests do You control, before the enchantment is destroyed?', be: ['You battlefield', 1], rule: '601.3', at: 'frenzy', see: (s) => [s.where('Lab Bear'), s.count('Forest', 0)] },
      { ask: 'Could You cast Rhonas from the command zone?', be: true, rule: '903.8', see: (s) => note(s).c },
      { ask: "Opp's life at the end", be: 39, rule: '611.3a', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-CC-36', seam: "costs × a card from an opponent's graveyard, any mana, a third player's tax, and exile instead",
    setup: 'You (40 life): 8 Mountain, Dire Fleet Daredevil in hand. Opp: Aven Interrupter. Cara: Read the Bones in the graveyard.',
    steps: ['You cast Dire Fleet Daredevil, paying with Mountains; its trigger targets Read the Bones and resolves', 'You cast Read the Bones from exile, paying with Mountains; it resolves'],
    seats: [{ battlefield: n(8, 'Mountain'), hand: ['Dire Fleet Daredevil'] }, { battlefield: ['Aven Interrupter'] }, { graveyard: ['Read the Bones'] }],
    play: (s) => {
      s.choose(0, 'Read the Bones'); s.casts('Dire Fleet Daredevil', 0, { pay: 'lands' }); s.all_(); s.mark('daredevil');
      note(s).a = s.tries(() => s.casts(s.findAny('Read the Bones', 2), 0, { from: 'exile', pay: 'lands' })); s.all_();
    },
    facts: [
      { ask: 'How many of the 8 Mountains are untapped after Dire Fleet Daredevil?', be: 6, rule: '601.2f', at: 'daredevil', see: (s) => free(s, 0, 'Mountain') },
      { ask: 'Could You cast Read the Bones with Mountains?', be: true, rule: '118.14', see: (s) => note(s).a },
      { ask: 'How many Mountains are untapped at the end?', be: 1, rule: '601.2f', see: (s) => free(s, 0, 'Mountain') },
      { ask: 'The life of You and the number of cards in the hand of You at the end', be: [38, 2], rule: '112.2', see: (s) => [s.life(0), s.handSize(0)] },
      { ask: 'Where is Read the Bones at the end?', be: 'Cara exile', rule: '614.6', see: (s) => s.where('Read the Bones') },
    ],
  },
  {
    id: 'S-CC-37', seam: "costs × what the mana came from decides whether anybody can respond",
    setup: "You (40 life): Shadow the Hedgehog, Sol Ring, 3 Swamp, hand Read the Bones and Night's Whisper. Opp: Lab No in hand.",
    steps: ['You cast Read the Bones, paying with Sol Ring and one Swamp', 'Opp tries to cast Lab No on it', 'Read the Bones resolves', "You cast Night's Whisper, paying with the other two Swamps", 'Opp tries to cast Lab No on it; if it works it resolves'],
    seats: [{ battlefield: ['Shadow the Hedgehog', 'Sol Ring', ...n(3, 'Swamp')], hand: ['Read the Bones', "Night's Whisper"] }, { hand: ['Lab No'] }],
    play: (s) => {
      s.casts('Read the Bones', 0, { pay: ['Sol Ring', 'Swamp'] });
      const was = s.t; note(s).a = s.tries(() => s.casts('Lab No', 1, { at: 'Read the Bones' })); s.t = was; s.all_(); s.mark('bones');
      s.casts("Night's Whisper", 0, { pay: n(2, 'Swamp') });
      note(s).b = s.tries(() => s.casts('Lab No', 1, { at: "Night's Whisper" })); s.all_();
    },
    facts: [
      { ask: 'Could Opp cast Lab No with Read the Bones on the stack?', be: false, rule: '702.61a', see: (s) => note(s).a },
      { ask: 'Is Sol Ring tapped after Read the Bones?', be: true, rule: '601.2g', at: 'bones', see: (s) => s.tapped('Sol Ring') },
      { ask: "Could Opp cast Lab No with Night's Whisper on the stack?", be: true, rule: '601.2h', see: (s) => note(s).b },
      { ask: 'The life of You and the number of cards in the hand of You at the end', be: [38, 2], rule: '701.6a', see: (s) => [s.life(0), s.handSize(0)] },
    ],
  },
  {
    id: 'S-CC-38', seam: "can't × being countered through the mana spent: a counterspell, an exile, and a later casting",
    setup: 'You: Delighted Halfling, 3 Forest, Rashmi, Eternities Crafter in hand. Opp: hand Lab No and Counterspell. Cara: Aven Interrupter in hand.',
    steps: ["You cast Rashmi, paying with the 3 Forests and one blue mana from Delighted Halfling's second mana ability", 'Opp casts Lab No on Rashmi; it resolves', "Cara then casts Aven Interrupter; it resolves and its trigger resolves, targeting Rashmi if it is on the stack", 'On the next turn of You, in the main phase, You cast the plotted Rashmi, paying with Forests', 'Opp casts Counterspell on it; it resolves'],
    seats: [{ battlefield: ['Delighted Halfling', ...n(3, 'Forest')], hand: ['Rashmi, Eternities Crafter'] }, { hand: ['Lab No', 'Counterspell'] }, { hand: ['Aven Interrupter'] }],
    play: (s) => {
      const r = 'Rashmi, Eternities Crafter';
      s.casts(r, 0, { pay: [...n(3, 'Forest'), 'Delighted Halfling:U'] });
      s.casts('Lab No', 1, { at: r }); s.resolve(); s.mark('no');
      s.choose(2, r); s.casts('Aven Interrupter', 2); s.all_(); s.mark('plotted');
      s.turnOf(0); s.casts(r, 0, { from: 'exile', free: true, pay: 'lands' }); s.mark('again'); s.casts('Counterspell', 1, { at: r }); s.all_();
    },
    facts: [
      { ask: 'Where is Rashmi after Lab No has resolved?', be: 'stack', rule: '101.2', at: 'no', see: (s) => s.where('Rashmi, Eternities Crafter') },
      { ask: 'Where is Rashmi after Aven Interrupter and its trigger?', be: 'You exile', rule: '702.170c', at: 'plotted', see: (s) => s.where('Rashmi, Eternities Crafter') },
      { ask: 'How many of the 3 Forests are untapped after the second casting?', be: 1, rule: '118.9d', at: 'again', see: (s) => free(s, 0, 'Forest') },
      { ask: 'Where is Rashmi at the end?', be: 'You graveyard', rule: '400.7', see: (s) => s.where('Rashmi, Eternities Crafter') },
    ],
  },
  {
    id: 'S-CC-39', seam: 'costs × a foretell cost given by an effect, with an additional cost on top',
    setup: 'You: 3 Mountain, hand Ethereal Valkyrie and Unexpected Windfall. The library holds only Forests. Opp: nothing.',
    steps: ["You cast Ethereal Valkyrie; its trigger draws a card and You exile Unexpected Windfall face down, foretold", 'Still this turn, You try to cast Unexpected Windfall from exile', "In Opp's main phase You cast Unexpected Windfall from exile for its foretell cost, discarding Forest and paying with Mountains; it resolves"],
    seats: [{ battlefield: n(3, 'Mountain'), hand: ['Ethereal Valkyrie', 'Unexpected Windfall'] }, {}],
    play: (s) => {
      const u = 'Unexpected Windfall';
      s.choose(0, u); s.casts('Ethereal Valkyrie', 0); s.all_(); s.mark('foretold');
      note(s).a = s.tries(() => s.casts(u, 0, { from: 'exile', alt: 'foretell' }));
      s.turnOf(1); s.casts(u, 0, { from: 'exile', alt: 'foretell', at: 'Forest', pay: 'lands' }); s.all_();
    },
    facts: [
      { ask: 'Where is Unexpected Windfall, and how many cards are in the hand of You, after the trigger?', be: ['You exile', 1], rule: '702.143d', at: 'foretold', see: (s) => [s.where('Unexpected Windfall'), s.handSize(0)] },
      { ask: 'Could You cast it that same turn?', be: false, rule: '702.143d', see: (s) => note(s).a },
      { ask: 'How many of the 3 Mountains are untapped at the end?', be: 1, rule: '118.9d', see: (s) => free(s, 0, 'Mountain') },
      { ask: 'How many cards are in the hand of You, and how many Treasures do You control, at the end?', be: [2, 2], rule: '118.8', see: (s) => [s.handSize(0), s.count('Treasure', 0)] },
      { ask: 'Where is Unexpected Windfall at the end?', be: 'You graveyard', rule: '608.2n', see: (s) => s.where('Unexpected Windfall') },
    ],
  },
  {
    id: 'S-CC-40', seam: "costs × a suspended creature cast for free in upkeep; can't × more than one spell each turn",
    setup: 'You (40 life): Rule of Law. Opp: Lab Ox (3/3), hand Lab Rite and Lab Elf. Cara: Suspend in hand. Dani: nothing.',
    steps: ["On the turn of You, Cara casts Suspend on Opp's Lab Ox; it resolves", "In Opp's next main phase Opp casts Lab Rite; it resolves", "In the upkeep of Opp's turn after that, the last time counter goes and Opp casts Lab Ox for free; it resolves", 'In the main phase of that turn Opp tries to cast Lab Elf', 'Opp attacks You with Lab Ox; no blocks; damage'],
    seats: [{ battlefield: ['Rule of Law'] }, { battlefield: ['Lab Ox'], hand: ['Lab Rite', 'Lab Elf'] }, { hand: ['Suspend'] }, {}],
    play: (s) => {
      s.casts('Suspend', 2, { at: 'Lab Ox' }); s.all_(); s.turnOf(1); s.mark('one left');
      note(s).a = s.tries(() => s.casts('Lab Rite', 1)); s.all_();
      s.yes(1); s.turnOf(1); s.mark('back'); note(s).b = s.tries(() => s.casts('Lab Elf', 1));
      s.attacks(['Lab Ox'], 0); s.blocks(); s.damage();
    },
    facts: [
      { ask: "Where is Lab Ox in Opp's first main phase?", be: 'Opp exile', rule: '702.62a', at: 'one left', see: (s) => s.where('Lab Ox') },
      { ask: 'Could Opp cast Lab Rite in that main phase?', be: true, rule: '601.3', see: (s) => note(s).a },
      { ask: "Where is Lab Ox in Opp's second main phase?", be: 'Opp battlefield', rule: '702.62a', at: 'back', see: (s) => s.where('Lab Ox') },
      { ask: 'Could Opp cast Lab Elf in that main phase?', be: false, rule: '101.2', see: (s) => note(s).b },
      { ask: 'The life of You after that combat', be: 37, rule: '702.10b', see: (s) => s.life(0) },
    ],
  },
]);
