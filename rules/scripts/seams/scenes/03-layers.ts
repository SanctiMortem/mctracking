import { n, scenes, type Seam } from '../kit';

/** Is this word on the type line of the permanent? */
const isA = (s: Seam, name: string, word: string, seat?: 0 | 1 | 2 | 3) => s.types(name, seat).includes(word);
const LUMRA = 'Lumra, Bellow of the Woods', ADELINE = 'Adeline, Resplendent Cathar', PURPHOROS = 'Purphoros, God of the Forge', NYLEA = 'Nylea, God of the Hunt';
const HALDIR = 'Haldir, Lórien Lieutenant', ELADAMRI = 'Eladamri, Korvecdal', GALILEO = 'Shuttlecraft Galileo', KOLODIN = 'Kolodin, Triumph Caster';
const URBORG = 'Urborg, Tomb of Yawgmoth', YAVIMAYA = 'Yavimaya, Cradle of Growth', SCION = 'Scion of the Ur-Dragon', SKY = 'Skysovereign, Consul Flagship', NISSA = 'Nissa, Vital Force';
// To a step of this turn, stopping there with every hand up: what triggers in it waits on the stack until `s.all_()`. (`s.turnOf(seat, 'upkeep')` overshoots: it goes to that turn's main phase first.)
const until = (s: any, step: string) => { s.all_(); s.hands(false); for (let i = 0; i < 40 && s.t.step !== step && !s.snap?.stack.items.length; i++) if (!s.act({ kind: 'advance', seat: s.t.activeSeat, until: step }, `goes to ${step}`)) break; return s.hands(); };
/** To the next turn's upkeep: this turn's end step resolves first, then what the cleanup triggers. */
const nextUpkeep = (s: any) => { until(s, 'end'); s.all_(); for (let i = 0; i < 4 && s.t.step !== 'upkeep'; i++) until(s, 'upkeep'); return s; };
// An attachment made as a move by hand (not `s.attached`), so the engine sees it and gives it its timestamp.
const worn = (s: Seam, what: string, to: string, seat: number, toSeat = seat) => (s as any).act({ kind: 'manual', seat, events: [{ type: 'attach', seat, iid: (s as any).findAny(what, seat, 'battlefield'), to: (s as any).findAny(to, toSeat, 'battlefield') }] }, `attaches ${what}`);

export default scenes([
  {
    id: 'S-LY-01', seam: 'layers × base power and toughness set several times × counters × which objects an effect reaches',
    setup: 'You: Mirror Entity, Lab Bear with three +1/+1 counters, Lab Ox in hand. Opp: Multiply by Zero in hand.',
    steps: ['You activate Mirror Entity with X=5 and it resolves', 'Opp casts Multiply by Zero on Lab Bear and it resolves', 'You cast Lab Ox and it resolves', 'You activate Mirror Entity with X=1 and it resolves', "The turn ends; Opp's turn begins"],
    seats: [{ battlefield: ['Mirror Entity', 'Lab Bear'], hand: ['Lab Ox'] }, { hand: ['Multiply by Zero'] }],
    play: (s) => {
      s.counters('Lab Bear', '+1/+1', 3);
      s.activate('Mirror Entity', 0, 0, { x: 5 }); s.all_(); s.mark('after X=5');
      s.casts('Multiply by Zero', 1, { at: 'Lab Bear' }); s.all_(); s.mark('after Multiply');
      s.casts('Lab Ox', 0); s.all_(); s.mark('Ox there');
      s.activate('Mirror Entity', 0, 0, { x: 1 }); s.all_(); s.mark('after X=1');
      nextUpkeep(s);
    },
    facts: [
      { ask: "Lab Bear's power/toughness after the first activation resolves", be: '8/8', rule: '613.4b, 613.4c', at: 'after X=5', see: (s) => s.pt('Lab Bear') },
      { ask: "Lab Bear's power/toughness after Multiply by Zero resolves", be: '3/3', rule: '613.7b, 613.4c', at: 'after Multiply', see: (s) => s.pt('Lab Bear') },
      { ask: "Lab Ox's power/toughness when it has just entered", be: '3/3', rule: '611.2c', at: 'Ox there', see: (s) => s.pt('Lab Ox') },
      { ask: "Lab Bear's power/toughness after the second activation resolves", be: '4/4', rule: '613.7b, 613.4c', at: 'after X=1', see: (s) => s.pt('Lab Bear') },
      { ask: "Lab Bear's power/toughness on Opp's turn", be: '5/5', rule: '514.2', see: (s) => s.pt('Lab Bear') },
    ],
  },
  {
    id: 'S-LY-02', seam: 'layers × switching power and toughness × later pumps and sets × damage already there',
    setup: "You: Earthbending Student (1/3), Purphoros, God of the Forge (the only red permanent), Inside Out in hand. Opp: Lab Bolt in hand. Cara: Multiply by Zero in hand.",
    steps: ['You cast Inside Out on Earthbending Student and it resolves', 'Opp casts Lab Bolt on Earthbending Student', "In response You activate Purphoros's pump ability; it resolves", 'Lab Bolt resolves', "You activate Purphoros's pump ability again and it resolves", 'Cara casts Multiply by Zero on Earthbending Student and it resolves'],
    seats: [{ battlefield: ['Earthbending Student', PURPHOROS], hand: ['Inside Out'] }, { hand: ['Lab Bolt'] }, { hand: ['Multiply by Zero'] }],
    play: (s) => {
      s.casts('Inside Out', 0, { at: 'Earthbending Student' }); s.all_(); s.mark('switched');
      s.casts('Lab Bolt', 1, { at: 'Earthbending Student' }); s.activate(PURPHOROS, 0, 0); s.resolve(); s.mark('pumped once');
      s.all_(); s.mark('after Bolt');
      s.activate(PURPHOROS, 0, 0); s.all_(); s.mark('pumped twice');
      s.casts('Multiply by Zero', 2, { at: 'Earthbending Student' }); s.all_();
    },
    facts: [
      { ask: "Earthbending Student's power/toughness after Inside Out resolves", be: '3/1', rule: '613.4d', at: 'switched', see: (s) => s.pt('Earthbending Student') },
      { ask: "Its power/toughness after Purphoros's ability resolves the first time", be: '3/2', rule: '613.4c, 613.4d', at: 'pumped once', see: (s) => s.pt('Earthbending Student') },
      { ask: 'Where is Earthbending Student after Lab Bolt has resolved?', be: 'You battlefield', rule: '704.5g', at: 'after Bolt', see: (s) => s.where('Earthbending Student') },
      { ask: "Its power/toughness after Purphoros's ability resolves the second time", be: '3/3', rule: '613.4c, 613.4d', at: 'pumped twice', see: (s) => s.pt('Earthbending Student') },
      { ask: 'Its power/toughness after Multiply by Zero resolves (type line if it is no creature, or where it is if it left)', be: '0/2', rule: '613.4b, 613.4d, 704.5g', see: (s) => (s.count('Earthbending Student') ? s.pt('Earthbending Student') : s.where('Earthbending Student')) },
    ],
  },
  {
    id: 'S-LY-03', seam: 'layers × all abilities lost × Equipment that moves afterwards (new timestamp)',
    setup: 'You: Lab Dragon with Swiftfoot Boots attached, Lab Bear. Opp: Final Showdown in hand. Cara: Lab Kill in hand.',
    steps: ['Opp casts Final Showdown choosing only its first mode (all creatures lose all abilities) and it resolves', 'You activate the equip ability of Swiftfoot Boots targeting Lab Bear and it resolves', 'Cara casts Lab Kill targeting Lab Dragon and it resolves'],
    seats: [{ battlefield: ['Lab Dragon', 'Swiftfoot Boots', 'Lab Bear'] }, { hand: ['Final Showdown'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      worn(s, 'Swiftfoot Boots', 'Lab Dragon', 0);
      s.modes(1, 0); s.casts('Final Showdown', 1); s.all_(); s.mark('after Showdown');
      s.activate('Swiftfoot Boots', 0, 0, { at: 'Lab Bear' }); s.all_(); s.mark('Boots moved');
      s.casts('Lab Kill', 2, { at: 'Lab Dragon' }); s.all_();
    },
    facts: [
      { ask: 'Does Lab Dragon have hexproof after Final Showdown resolves?', be: false, rule: '613.1f, 613.7e', at: 'after Showdown', see: (s) => s.has('Lab Dragon', 'hexproof') },
      { ask: 'Does Lab Dragon have flying after Final Showdown resolves?', be: false, rule: '613.1f', at: 'after Showdown', see: (s) => s.has('Lab Dragon', 'flying') },
      { ask: 'Does Lab Bear have hexproof once the Boots are attached to it?', be: true, rule: '613.7e', at: 'Boots moved', see: (s) => s.has('Lab Bear', 'hexproof') },
      { ask: 'Was Cara offered Lab Bear as a target for Lab Kill?', be: false, rule: '702.11b', see: (s) => s.askedOf(2, { offers: ['Lab Bear'] }).length > 0 },
      { ask: 'Where is Lab Dragon at the end?', be: 'You graveyard', rule: '701.8a', see: (s) => s.where('Lab Dragon') },
    ],
  },
  {
    id: 'S-LY-04', seam: 'layers × keyword counters × abilities lost before and after × a lord × a creature type added',
    setup: "You: Beorn the Fierce, Lab Bear, Lab Ox (enchanted by Opp's Unable to Scream), no cards in hand. Opp: Final Showdown in hand.",
    steps: ["You move to combat; Beorn's ability triggers targeting Lab Ox and resolves", 'Opp casts Final Showdown choosing only its first mode (all creatures lose all abilities) and it resolves'],
    seats: [{ battlefield: ['Beorn the Fierce', 'Lab Bear', 'Lab Ox'] }, { battlefield: ['Unable to Scream'], hand: ['Final Showdown'] }],
    play: (s) => {
      worn(s, 'Unable to Scream', 'Lab Ox', 1, 0); s.mark('start');
      s.choose(0, 'Lab Ox'); s.go('beginning_of_combat'); s.all_(); s.mark('after Beorn');
      s.modes(1, 0); s.casts('Final Showdown', 1); s.all_();
    },
    facts: [
      { ask: "Lab Ox's power/toughness at the start", be: '0/2', rule: '613.4b', at: 'start', see: (s) => s.pt('Lab Ox') },
      { ask: "Lab Ox's power/toughness after Beorn's ability resolves", be: '2/4', rule: '205.1b, 613.4c', at: 'after Beorn', see: (s) => s.pt('Lab Ox') },
      { ask: "Does Lab Ox have trample after Beorn's ability resolves?", be: true, rule: '122.1b, 613.1f, 613.7c', at: 'after Beorn', see: (s) => s.has('Lab Ox', 'trample') },
      { ask: "Cards in You's hand after Beorn's ability resolves", be: 2, rule: '608.2c', at: 'after Beorn', see: (s) => s.handSize(0) },
      { ask: 'Does Lab Ox have trample after Final Showdown resolves?', be: false, rule: '613.1f, 613.7b', see: (s) => s.has('Lab Ox', 'trample') },
      { ask: "Lab Ox's power/toughness after Final Showdown resolves", be: '0/2', rule: '613.1f, 613.4', see: (s) => s.pt('Lab Ox') },
    ],
  },
  {
    id: 'S-LY-05', seam: 'layers × a type-changing ability on a creature that has lost its abilities × power counted from lands × damage',
    setup: "You: Ashaya, Soul of the Wild (enchanted by Opp's Unable to Scream), Ulvenwald Hydra, Lab Bear, 3 Forest. Opp: Lab Kill in hand. Cara: Lab Zap in hand.",
    steps: ['Cara casts Lab Zap on Ulvenwald Hydra and it resolves', 'Opp casts Lab Kill on Ashaya and it resolves'],
    seats: [{ battlefield: ['Ashaya, Soul of the Wild', 'Ulvenwald Hydra', 'Lab Bear', ...n(3, 'Forest')] }, { battlefield: ['Unable to Scream'], hand: ['Lab Kill'] }, { hand: ['Lab Zap'] }],
    play: (s) => {
      worn(s, 'Unable to Scream', 'Ashaya, Soul of the Wild', 1, 0); s.mark('start');
      s.casts('Lab Zap', 2, { at: 'Ulvenwald Hydra' }); s.all_(); s.mark('after Zap');
      s.casts('Lab Kill', 1, { at: 'Ashaya, Soul of the Wild' }); s.all_();
    },
    facts: [
      { ask: "Ashaya's power/toughness at the start", be: '0/2', rule: '613.4b', at: 'start', see: (s) => s.pt('Ashaya, Soul of the Wild') },
      { ask: 'Is Lab Bear a land at the start?', be: true, rule: '613.1d, 613.6', at: 'start', see: (s) => isA(s, 'Lab Bear', 'Land') },
      { ask: "Ulvenwald Hydra's power/toughness at the start", be: '6/6', rule: '613.4a', at: 'start', see: (s) => s.pt('Ulvenwald Hydra') },
      { ask: 'Where is Ulvenwald Hydra after Lab Zap resolves?', be: 'You battlefield', rule: '704.5g', at: 'after Zap', see: (s) => s.where('Ulvenwald Hydra') },
      { ask: 'Where is Ulvenwald Hydra at the end?', be: 'You graveyard', rule: '611.3a, 704.5g', see: (s) => s.where('Ulvenwald Hydra') },
      { ask: 'Is Lab Bear a land at the end?', be: false, rule: '611.3b', see: (s) => isA(s, 'Lab Bear', 'Land') },
    ],
  },
  {
    id: 'S-LY-06', seam: 'layers × abilities that define power and toughness, lost × counters and Equipment × zero toughness',
    setup: `You: Faeburrow Elder, Final Showdown in hand. Opp: ${LUMRA} with Lab Blade attached, 4 Forest. Cara: ${ADELINE}, Lab Bear. Dani: ${HALDIR} with three +1/+1 counters.`,
    steps: ['You cast Final Showdown choosing only its first mode (all creatures lose all abilities) and it resolves', "The turn ends; Opp's turn begins"],
    seats: [{ battlefield: ['Faeburrow Elder'], hand: ['Final Showdown'] }, { battlefield: [LUMRA, 'Lab Blade', ...n(4, 'Forest')] }, { battlefield: [ADELINE, 'Lab Bear'] }, { battlefield: [HALDIR] }],
    play: (s) => {
      s.counters(HALDIR, '+1/+1', 3, 3); worn(s, 'Lab Blade', LUMRA, 1);
      s.modes(0, 0); s.casts('Final Showdown', 0); s.all_(); s.mark('after');
      nextUpkeep(s);
    },
    facts: [
      { ask: 'Where is Faeburrow Elder after the spell resolves?', be: 'You graveyard', rule: '613.1f, 704.5f', at: 'after', see: (s) => s.where('Faeburrow Elder') },
      { ask: "Lumra's power/toughness after the spell resolves (where it is, if it left)", be: '1/1', rule: '208.5, 613.4c', at: 'after', see: (s) => (s.count(LUMRA) ? s.pt(LUMRA) : s.where(LUMRA)) },
      { ask: "Adeline's power/toughness after the spell resolves", be: '0/4', rule: '208.5', at: 'after', see: (s) => s.pt(ADELINE) },
      { ask: "Haldir's power/toughness after the spell resolves", be: '3/3', rule: '613.4c', at: 'after', see: (s) => s.pt(HALDIR) },
      { ask: "Lumra's power/toughness on Opp's turn", be: '5/5', rule: '514.2, 604.3', see: (s) => (s.count(LUMRA) ? s.pt(LUMRA) : s.where(LUMRA)) },
    ],
  },
  {
    id: 'S-LY-07', seam: 'layers × "for as long as" that ends × damage on a permanent that is no longer a creature × becoming one again',
    setup: 'You: one Forest and one Plains, Awakener Druid and Earthbending Student in hand. Opp: Lab Zap in hand. Cara: Lab Kill in hand.',
    steps: ['You cast Awakener Druid; its ability targets the Forest; all resolves', 'Opp casts Lab Zap on the Forest and it resolves', 'Cara casts Lab Kill on Awakener Druid and it resolves', 'You cast Earthbending Student; its ability targets the Forest; everything resolves'],
    seats: [{ battlefield: ['Forest', 'Plains'], hand: ['Awakener Druid', 'Earthbending Student'] }, { hand: ['Lab Zap'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.choose(0, 'Forest'); s.casts('Awakener Druid', 0); s.all_(); s.mark('awake');
      s.casts('Lab Zap', 1, { at: 'Forest' }); s.all_();
      s.casts('Lab Kill', 2, { at: 'Awakener Druid' }); s.all_(); s.mark('Druid gone');
      s.choose(0, 'Forest'); s.casts('Earthbending Student', 0); s.all_();
    },
    facts: [
      { ask: "The Forest's power/toughness after Awakener Druid's ability resolves", be: '4/5', rule: '613.4b', at: 'awake', see: (s) => s.pt('Forest', 0) },
      { ask: 'Is the Forest a creature after Awakener Druid dies?', be: false, rule: '611.2b', at: 'Druid gone', see: (s) => isA(s, 'Forest', 'Creature', 0) },
      { ask: 'How many Forests does You control after Awakener Druid dies?', be: 1, rule: '704.5g', at: 'Druid gone', see: (s) => s.count('Forest', 0) },
      { ask: 'How many Forests does You control at the end?', be: 1, rule: '701.66a', see: (s) => s.count('Forest', 0) },
      { ask: 'Is that Forest a creature at the end?', be: false, rule: '120.6, 704.5g, 400.7', see: (s) => isA(s, 'Forest', 'Creature', 0) },
      { ask: 'Is that Forest tapped at the end?', be: true, rule: '701.66a', see: (s) => s.tapped('Forest', 0) },
    ],
  },
  {
    id: 'S-LY-08', seam: 'layers × devotion × a God in combat that stops being a creature and becomes one again',
    setup: `You: ${NYLEA}, Elvish Archdruid, ${ELADAMRI}, Leaf-Crowned Visionary in hand. Opp: Lab Kill in hand. Cara: no creatures, 40 life.`,
    steps: ['You attack Cara with Nylea and Eladamri', 'Before blocks Opp casts Lab Kill on Elvish Archdruid and it resolves', 'No blocks; combat damage', 'In the second main phase You cast Leaf-Crowned Visionary and it resolves'],
    seats: [{ battlefield: [NYLEA, 'Elvish Archdruid', ELADAMRI], hand: ['Leaf-Crowned Visionary'] }, { hand: ['Lab Kill'] }, {}],
    play: (s) => {
      s.attacks([[NYLEA, 2], [ELADAMRI, 2]]); s.mark('attacking');
      s.casts('Lab Kill', 1, { at: 'Elvish Archdruid' }); s.all_(); s.mark('Archdruid gone');
      s.blocks(); s.damage(); s.mark('after combat');
      s.casts('Leaf-Crowned Visionary', 0); s.all_();
    },
    facts: [
      { ask: 'Is Nylea a creature after Elvish Archdruid dies?', be: false, rule: '700.5, 611.3a', at: 'Archdruid gone', see: (s) => isA(s, NYLEA, 'Creature') },
      { ask: 'Does Eladamri have trample after Elvish Archdruid dies?', be: true, rule: '611.3b', at: 'Archdruid gone', see: (s) => s.has(ELADAMRI, 'trample') },
      { ask: "Cara's life after combat (starts at 40)", be: 37, rule: '506.4, 510.1', at: 'after combat', see: (s) => s.life(2) },
      { ask: "Nylea's power/toughness at the end (type line if it isn't a creature)", be: '6/6', rule: '700.5, 611.3a', see: (s) => s.pt(NYLEA) },
      { ask: 'Is Nylea tapped at the end?', be: true, rule: '508.1f', see: (s) => s.tapped(NYLEA) },
    ],
  },
  {
    id: 'S-LY-09', seam: 'layers × a God that lost all abilities × devotion that falls afterwards × destroying it',
    setup: `You: ${PURPHOROS}, Akroma, Angel of Fury, Magda, Brazen Outlaw, Lab Bear in hand. Opp: Final Showdown and Beast Within in hand. Cara: Lab Kill in hand. Everybody at 40.`,
    steps: ['Opp casts Final Showdown choosing only its first mode (all creatures lose all abilities) and it resolves', 'Cara casts Lab Kill on Akroma and it resolves', 'You cast Lab Bear and it resolves', 'Opp casts Beast Within on Purphoros and it resolves'],
    seats: [{ battlefield: [PURPHOROS, 'Akroma, Angel of Fury', 'Magda, Brazen Outlaw'], hand: ['Lab Bear'] }, { hand: ['Final Showdown', 'Beast Within'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.modes(1, 0); s.casts('Final Showdown', 1); s.all_(); s.mark('after Showdown');
      s.casts('Lab Kill', 2, { at: 'Akroma, Angel of Fury' }); s.all_(); s.mark('Akroma gone');
      s.casts('Lab Bear', 0); s.all_();
      s.casts('Beast Within', 1, { at: PURPHOROS }); s.all_();
    },
    facts: [
      { ask: "Purphoros's power/toughness after Final Showdown resolves (type line if it isn't a creature)", be: '6/5', rule: '700.5', at: 'after Showdown', see: (s) => s.pt(PURPHOROS) },
      { ask: 'Is Purphoros a creature after Akroma has died?', be: false, rule: '613.1d, 613.6, 700.5', at: 'Akroma gone', see: (s) => isA(s, PURPHOROS, 'Creature') },
      { ask: "Opp's life at the end", be: 40, rule: '611.2c, 613.1f', see: (s) => s.life(1) },
      { ask: 'Where is Purphoros at the end?', be: 'You graveyard', rule: '611.2c, 702.12b', see: (s) => s.where(PURPHOROS) },
      { ask: 'How many Beast tokens does You control at the end?', be: 1, rule: '608.2c', see: (s) => s.count('Beast', 0) },
    ],
  },
  {
    // Step corrected (D-11): the ability was first written after blocks, which 602.5d forbids; the expectations didn't change.
    id: 'S-LY-10', seam: 'layers × a color and a type added × protection × a lord for artifacts × sorcery timing',
    setup: 'You: Scryb Ranger. Cara: Lab Dragon (red, flying), Unctus, Grand Metatect. Everybody at 40.',
    steps: ["It is Cara's turn: in the first main phase Cara activates Unctus's ability targeting Lab Dragon and it resolves", 'Cara attacks You with Lab Dragon', 'You block it with Scryb Ranger', 'Combat damage'],
    seats: [{ battlefield: ['Scryb Ranger'] }, {}, { battlefield: ['Lab Dragon', 'Unctus, Grand Metatect'] }],
    play: (s) => {
      s.turnOf(2);
      s.activate('Unctus, Grand Metatect', 0, 2, { at: 'Lab Dragon' }); s.all_(); s.mark('Dragon changed');
      s.attacks([['Lab Dragon', 0]]); s.blocks([['Scryb Ranger', 'Lab Dragon']]);
      (s as any).late = s.tries(() => s.activate('Unctus, Grand Metatect', 0, 2, { at: 'Lab Dragon' }));
      s.damage();
    },
    facts: [
      { ask: "Lab Dragon's power/toughness after the ability resolves", be: '6/6', rule: '613.1d, 613.4c', at: 'Dragon changed', see: (s) => s.pt('Lab Dragon') },
      { ask: 'Does Lab Dragon still have flying then?', be: true, rule: '205.1b', at: 'Dragon changed', see: (s) => s.has('Lab Dragon', 'flying') },
      { ask: 'Where is Scryb Ranger after combat?', be: 'You battlefield', rule: '105.3, 702.16e', see: (s) => s.where('Scryb Ranger') },
      { ask: "Could Cara activate Unctus's ability again after blocks?", be: false, rule: '602.5d', see: (s) => (s as any).late },
      { ask: "Cara's life after combat", be: 40, rule: '506.4a, 509.1h', see: (s) => s.life(2) },
    ],
  },
  {
    id: 'S-LY-11', seam: 'layers × a color replaced × power counted from colors × damage already there',
    setup: 'You: Faeburrow Elder, Lab Dragon (red), Thassa, God of the Sea; no other permanents. Opp: Lab Zap in hand. Cara: Turn to Frog in hand.',
    steps: ['Opp casts Lab Zap on Faeburrow Elder and it resolves', 'Cara casts Turn to Frog on Lab Dragon and it resolves'],
    seats: [{ battlefield: ['Faeburrow Elder', 'Lab Dragon', 'Thassa, God of the Sea'] }, { hand: ['Lab Zap'] }, { hand: ['Turn to Frog'] }],
    play: (s) => {
      s.mark('start');
      s.casts('Lab Zap', 1, { at: 'Faeburrow Elder' }); s.all_(); s.mark('after Zap');
      s.casts('Turn to Frog', 2, { at: 'Lab Dragon' }); s.all_();
    },
    facts: [
      { ask: "Faeburrow Elder's power/toughness at the start", be: '4/4', rule: '105.2, 613.4c', at: 'start', see: (s) => s.pt('Faeburrow Elder') },
      { ask: 'Where is Faeburrow Elder after Lab Zap resolves?', be: 'You battlefield', rule: '704.5g', at: 'after Zap', see: (s) => s.where('Faeburrow Elder') },
      { ask: "Lab Dragon's power/toughness after Turn to Frog resolves", be: '1/1', rule: '613.4b', see: (s) => s.pt('Lab Dragon') },
      { ask: 'Where is Faeburrow Elder at the end?', be: 'You graveyard', rule: '105.3, 611.3a, 704.5g', see: (s) => s.where('Faeburrow Elder') },
    ],
  },
  {
    id: 'S-LY-12', seam: 'layers × two lords dying together × state-based actions in rounds × a dies trigger that targets the graveyard',
    setup: "You: Morcant's Loyalist, Imperious Perfect, Lab Elf with one +1/+1 counter, Sweltering Suns in hand. Cara: Dwynen, Gilt-Leaf Daen.",
    steps: ['You cast Sweltering Suns and it resolves', "Morcant's Loyalist's ability triggers; You choose Lab Elf if it is offered, and it resolves"],
    seats: [{ battlefield: ["Morcant's Loyalist", 'Imperious Perfect', 'Lab Elf'], hand: ['Sweltering Suns'] }, {}, { battlefield: ['Dwynen, Gilt-Leaf Daen'] }],
    play: (s) => {
      s.counters('Lab Elf', '+1/+1', 1); s.mark('start');
      s.choose(0, 'Lab Elf'); s.casts('Sweltering Suns', 0); s.all_();
    },
    facts: [
      { ask: "Lab Elf's power/toughness at the start", be: '4/4', rule: '613.4c', at: 'start', see: (s) => s.pt('Lab Elf') },
      { ask: "Was Lab Elf offered as a target for the Loyalist's ability?", be: true, rule: '704.3, 603.3b', see: (s) => s.askedOf(0, { offers: ['Lab Elf'] }).length > 0 },
      { ask: "Was Morcant's Loyalist offered as a target for its own ability?", be: false, rule: '115.1', see: (s) => s.askedOf(0, { offers: ["Morcant's Loyalist"] }).length > 0 },
      { ask: 'Where is Lab Elf at the end?', be: 'You hand', rule: '704.3, 704.5g', see: (s) => s.where('Lab Elf') },
      { ask: 'Where is Imperious Perfect at the end?', be: 'You graveyard', rule: '704.5g', see: (s) => s.where('Imperious Perfect') },
      { ask: 'Where is Dwynen at the end?', be: 'Cara battlefield', rule: '704.5g', see: (s) => s.where('Dwynen, Gilt-Leaf Daen') },
    ],
  },
  {
    id: 'S-LY-13', seam: 'layers × a table-wide -2/-2 × indestructible, anthem and counter × negative power read by a spell',
    setup: "You: Elesh Norn, Grand Cenobite and Swords to Plowshares in hand. Opp: Lab Bear with Mithril Coat attached. Cara: Mirari's Wake, Lab Elf with one +1/+1 counter. Dani: Duskshell Crawler (0/3), 40 life.",
    steps: ['You cast Elesh Norn and it resolves', 'You cast Swords to Plowshares on Duskshell Crawler and it resolves'],
    seats: [{ hand: ['Elesh Norn, Grand Cenobite', 'Swords to Plowshares'] }, { battlefield: ['Lab Bear', 'Mithril Coat'] }, { battlefield: ["Mirari's Wake", 'Lab Elf'] }, { battlefield: ['Duskshell Crawler'] }],
    play: (s) => {
      worn(s, 'Mithril Coat', 'Lab Bear', 1); s.counters('Lab Elf', '+1/+1', 1, 2);
      s.casts('Elesh Norn, Grand Cenobite', 0); s.all_(); s.mark('Norn there');
      s.casts('Swords to Plowshares', 0, { at: 'Duskshell Crawler' }); s.all_();
    },
    facts: [
      { ask: 'Where is Lab Bear after Elesh Norn enters?', be: 'Opp graveyard', rule: '704.5f, 702.12b', at: 'Norn there', see: (s) => s.where('Lab Bear') },
      { ask: 'What is Mithril Coat attached to after Elesh Norn enters?', be: 'nothing', rule: '704.5n', at: 'Norn there', see: (s) => s.onto('Mithril Coat') },
      { ask: "Lab Elf's power/toughness after Elesh Norn enters", be: '1/1', rule: '613.4c', at: 'Norn there', see: (s) => s.pt('Lab Elf') },
      { ask: "Duskshell Crawler's power/toughness after Elesh Norn enters", be: '-2/1', rule: '107.1b, 613.4c', at: 'Norn there', see: (s) => s.pt('Duskshell Crawler') },
      { ask: "Dani's life at the end", be: 40, rule: '107.1b', see: (s) => s.life(3) },
    ],
  },
  {
    id: 'S-LY-14', seam: 'layers × dependency between land type effects × abilities of lands lost',
    setup: `You: ${URBORG}, Forest, Blood Moon in hand. Opp: Island. Cara: Treetop Village.`,
    steps: ['You cast Blood Moon and it resolves', "Cara tries to activate Treetop Village's ability that makes it a creature"],
    seats: [{ battlefield: [URBORG, 'Forest'], hand: ['Blood Moon'] }, { battlefield: ['Island'] }, { battlefield: ['Treetop Village'] }],
    play: (s) => {
      s.mark('start');
      s.casts('Blood Moon', 0); s.all_(); s.mark('after');
      (s as any).got = s.tries(() => s.activate('Treetop Village', 0, 2));
    },
    facts: [
      { ask: "Is Opp's Island a Swamp at the start?", be: true, rule: '305.7', at: 'start', see: (s) => isA(s, 'Island', 'Swamp', 1) },
      { ask: "Is Opp's Island a Swamp after Blood Moon resolves?", be: false, rule: '613.8a, 613.8b, 305.7', at: 'after', see: (s) => isA(s, 'Island', 'Swamp', 1) },
      { ask: 'Is Urborg a Mountain after Blood Moon resolves?', be: true, rule: '305.7', at: 'after', see: (s) => isA(s, URBORG, 'Mountain') },
      { ask: 'Is Urborg still legendary after Blood Moon resolves?', be: true, rule: '305.7', at: 'after', see: (s) => isA(s, URBORG, 'Legendary') },
      { ask: "Could Cara activate Treetop Village's ability?", be: false, rule: '305.7', see: (s) => (s as any).got },
    ],
  },
  {
    id: 'S-LY-15', seam: 'layers × land types set and then added by timestamp × printed abilities that stay lost',
    setup: 'You: Blood Moon, Treetop Village, Dryad of the Ilysian Grove in hand. Opp: Lab Bounce in hand. Cara: Mutavault.',
    steps: ['You cast Dryad of the Ilysian Grove and it resolves', "You try to activate Treetop Village's ability that makes it a creature", 'Opp casts Lab Bounce on Dryad of the Ilysian Grove and it resolves'],
    seats: [{ battlefield: ['Blood Moon', 'Treetop Village'], hand: ['Dryad of the Ilysian Grove'] }, { hand: ['Lab Bounce'] }, { battlefield: ['Mutavault'] }],
    play: (s) => {
      s.casts('Dryad of the Ilysian Grove', 0); s.all_(); s.mark('Dryad there');
      (s as any).got = s.tries(() => s.activate('Treetop Village', 0, 0));
      s.casts('Lab Bounce', 1, { at: 'Dryad of the Ilysian Grove' }); s.all_();
    },
    facts: [
      { ask: 'Is Treetop Village an Island while the Dryad is there?', be: true, rule: '613.7a, 305.7', at: 'Dryad there', see: (s) => isA(s, 'Treetop Village', 'Island') },
      { ask: "Could You activate Treetop Village's own ability while the Dryad is there?", be: false, rule: '305.7', see: (s) => (s as any).got },
      { ask: "Is Cara's Mutavault an Island while the Dryad is there?", be: false, rule: '611.3a', at: 'Dryad there', see: (s) => isA(s, 'Mutavault', 'Island') },
      { ask: 'Is Treetop Village an Island at the end?', be: false, rule: '611.3b', see: (s) => isA(s, 'Treetop Village', 'Island') },
      { ask: 'Is Treetop Village a Mountain at the end?', be: true, rule: '305.7', see: (s) => isA(s, 'Treetop Village', 'Mountain') },
    ],
  },
  {
    id: 'S-LY-16', seam: 'layers × a creature turned into a land × Equipment and counters on it × a creature wipe × turning back',
    setup: 'You: Song of the Dryads and Lab Wrath in hand. Opp: Lab Dragon (5/5 flying) with two +1/+1 counters and Lab Blade attached. Cara: Lab Bear, Beast Within in hand.',
    steps: ['You cast Song of the Dryads on Lab Dragon and it resolves', 'You cast Lab Wrath and it resolves', 'Cara casts Beast Within on Song of the Dryads and it resolves'],
    seats: [{ hand: ['Song of the Dryads', 'Lab Wrath'] }, { battlefield: ['Lab Dragon', 'Lab Blade'] }, { battlefield: ['Lab Bear'], hand: ['Beast Within'] }],
    play: (s) => {
      s.counters('Lab Dragon', '+1/+1', 2, 1); worn(s, 'Lab Blade', 'Lab Dragon', 1);
      s.casts('Song of the Dryads', 0, { at: 'Lab Dragon' }); s.all_(); s.mark('Song there');
      s.casts('Lab Wrath', 0); s.all_(); s.mark('after Wrath');
      s.casts('Beast Within', 2, { at: 'Song of the Dryads' }); s.all_();
    },
    facts: [
      { ask: 'What is Lab Blade attached to once Song of the Dryads is on Lab Dragon?', be: 'nothing', rule: '704.5n, 301.5', at: 'Song there', see: (s) => s.onto('Lab Blade') },
      { ask: 'Where is Lab Dragon after Lab Wrath?', be: 'Opp battlefield', rule: '205.1a', at: 'after Wrath', see: (s) => s.where('Lab Dragon') },
      { ask: "Lab Dragon's power/toughness at the end (type line if it isn't a creature)", be: '7/7', rule: '205.1a, 613.4c', see: (s) => s.pt('Lab Dragon') },
      { ask: 'Does Lab Dragon have flying at the end?', be: true, rule: '611.3b', see: (s) => s.has('Lab Dragon', 'flying') },
      { ask: 'Who controls the Beast token?', be: 'You', rule: '303.4e', see: (s) => s.controller('Beast') },
    ],
  },
  {
    id: 'S-LY-17', seam: 'layers × creatures that become plain artifacts "for as long as" × Auras, counters, a lord × a wipe that ends it',
    setup: 'You: Kitesail Larcenist and Lab Wrath in hand, no other artifacts or creatures. Opp: Lab Dragon (5/5 flying) with one +1/+1 counter and Rancor attached (cast by Opp). Cara: Elvish Archdruid, Lab Elf. Dani: nothing.',
    steps: ["You cast Kitesail Larcenist; its ability targets Opp's Lab Dragon and Cara's Elvish Archdruid; everything resolves", 'You cast Lab Wrath and it resolves'],
    seats: [{ hand: ['Kitesail Larcenist', 'Lab Wrath'] }, { battlefield: ['Lab Dragon', 'Rancor'] }, { battlefield: ['Elvish Archdruid', 'Lab Elf'] }, {}],
    play: (s) => {
      s.counters('Lab Dragon', '+1/+1', 1, 1); worn(s, 'Rancor', 'Lab Dragon', 1);
      s.choose(0, 'Lab Dragon', 'Elvish Archdruid'); s.choose(0, 'Lab Dragon'); s.choose(0, 'Elvish Archdruid');
      s.casts('Kitesail Larcenist', 0); s.all_(); s.mark('Larcenist there');
      s.casts('Lab Wrath', 0); s.all_();
    },
    facts: [
      { ask: "Is Lab Dragon a creature after the Larcenist's ability resolves?", be: false, rule: '205.1a', at: 'Larcenist there', see: (s) => isA(s, 'Lab Dragon', 'Creature') },
      { ask: "Where is Rancor after the Larcenist's ability resolves?", be: 'Opp hand', rule: '704.5m, 303.4c', at: 'Larcenist there', see: (s) => s.where('Rancor') },
      { ask: "Lab Elf's power/toughness after the Larcenist's ability resolves", be: '1/1', rule: '613.1f', at: 'Larcenist there', see: (s) => s.pt('Lab Elf') },
      { ask: "Lab Dragon's power/toughness at the end (where it is, if it left)", be: '6/6', rule: '611.2b, 613.4c', see: (s) => (s.count('Lab Dragon') ? s.pt('Lab Dragon') : s.where('Lab Dragon')) },
      { ask: 'Where is Elvish Archdruid at the end?', be: 'Cara battlefield', rule: '205.1a, 611.2b', see: (s) => s.where('Elvish Archdruid') },
      { ask: 'Where is Lab Elf at the end?', be: 'Cara graveyard', rule: '701.8a', see: (s) => s.where('Lab Elf') },
    ],
  },
  {
    id: 'S-LY-18', seam: 'layers × bestow × a land that stops being a creature at cleanup × an enchantment-creature lord',
    setup: 'You: Mutavault, Weaver of Harmony, Springheart Nantuko in hand.',
    steps: ["You activate Mutavault's ability and it resolves", 'You cast Springheart Nantuko for its bestow cost on Mutavault and it resolves', "The turn ends; Opp's turn begins"],
    seats: [{ battlefield: ['Mutavault', 'Weaver of Harmony'], hand: ['Springheart Nantuko'] }, {}],
    play: (s) => {
      s.activate('Mutavault', 0, 0); s.all_();
      s.casts('Springheart Nantuko', 0, { alt: 'bestow', at: 'Mutavault' } as any); s.all_(); s.mark('bestowed');
      nextUpkeep(s);
    },
    facts: [
      { ask: "Mutavault's power/toughness with Nantuko on it", be: '3/3', rule: '613.4c', at: 'bestowed', see: (s) => s.pt('Mutavault') },
      { ask: 'Is Springheart Nantuko a creature right after it resolves?', be: false, rule: '702.103b', at: 'bestowed', see: (s) => isA(s, 'Springheart Nantuko', 'Creature') },
      { ask: "Is Mutavault a creature on Opp's turn?", be: false, rule: '514.2', see: (s) => isA(s, 'Mutavault', 'Creature') },
      { ask: "Where is Springheart Nantuko on Opp's turn?", be: 'You battlefield', rule: '702.103f, 514.3a', see: (s) => s.where('Springheart Nantuko') },
      { ask: "Springheart Nantuko's power/toughness on Opp's turn (type line if it isn't a creature)", be: '2/2', rule: '702.103f, 613.4c', see: (s) => (s.count('Springheart Nantuko') ? s.pt('Springheart Nantuko') : s.where('Springheart Nantuko')) },
    ],
  },
  {
    id: 'S-LY-19', seam: 'layers × station (creature from a number of counters on) × base power and toughness set later × a lord leaving',
    setup: `You: ${GALILEO} with four charge counters, Captain Kirk, Boldly Going, Lab Bear. Opp: Multiply by Zero in hand. Cara: Lab Kill in hand.`,
    steps: ['You activate station of Shuttlecraft Galileo, tapping Lab Bear, and it resolves', 'Opp casts Multiply by Zero on Shuttlecraft Galileo and it resolves', 'Cara casts Lab Kill on Captain Kirk and it resolves'],
    seats: [{ battlefield: [GALILEO, 'Captain Kirk, Boldly Going', 'Lab Bear'] }, { hand: ['Multiply by Zero'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.counters(GALILEO, 'charge', 4);
      s.choose(0, 'Lab Bear'); s.activate(GALILEO, 0, 0); s.all_(); s.mark('stationed');
      s.casts('Multiply by Zero', 1, { at: GALILEO }); s.all_(); s.mark('after Multiply');
      s.casts('Lab Kill', 2, { at: 'Captain Kirk, Boldly Going' }); s.all_();
    },
    facts: [
      { ask: 'Charge counters on Shuttlecraft Galileo after station resolves', be: 6, rule: '702.184a', at: 'stationed', see: (s) => s.counter(GALILEO, 'charge') },
      { ask: "Shuttlecraft Galileo's power/toughness after station resolves (type line if it isn't a creature)", be: '6/6', rule: '722.2b, 613.4c', at: 'stationed', see: (s) => s.pt(GALILEO) },
      { ask: 'Its power/toughness after Multiply by Zero resolves', be: '3/3', rule: '613.4b, 613.7a', at: 'after Multiply', see: (s) => s.pt(GALILEO) },
      { ask: 'Does it have flying after Multiply by Zero resolves?', be: true, rule: '722.2b', at: 'after Multiply', see: (s) => s.has(GALILEO, 'flying') },
      { ask: 'Where is Shuttlecraft Galileo at the end?', be: 'You graveyard', rule: '611.3b, 704.5f', see: (s) => s.where(GALILEO) },
    ],
  },
  {
    id: 'S-LY-20', seam: 'layers × level up × base power and toughness set by a spell × +1/+1 counters',
    setup: 'You: Student of Warfare with six level counters and two +1/+1 counters. Opp: Multiply by Zero in hand.',
    steps: ['Opp casts Multiply by Zero on Student of Warfare and it resolves', 'You activate level up once and it resolves', "The turn ends; Opp's turn begins"],
    seats: [{ battlefield: ['Student of Warfare'] }, { hand: ['Multiply by Zero'] }],
    play: (s) => {
      s.counters('Student of Warfare', 'level', 6); s.counters('Student of Warfare', '+1/+1', 2); s.mark('start');
      s.casts('Multiply by Zero', 1, { at: 'Student of Warfare' }); s.all_();
      s.activate('Student of Warfare', 0, 0); s.all_(); s.mark('leveled');
      nextUpkeep(s);
    },
    facts: [
      { ask: "Student of Warfare's power/toughness at the start", be: '5/5', rule: '711.2a, 613.4c', at: 'start', see: (s) => s.pt('Student of Warfare') },
      { ask: 'Its power/toughness after level up resolves', be: '2/2', rule: '613.4b, 613.7a, 613.7b', at: 'leveled', see: (s) => s.pt('Student of Warfare') },
      { ask: 'Does it have double strike after level up resolves?', be: true, rule: '711.2b', at: 'leveled', see: (s) => s.has('Student of Warfare', 'double strike') },
      { ask: 'Does it have first strike after level up resolves?', be: false, rule: '711.2a', at: 'leveled', see: (s) => s.has('Student of Warfare', 'first strike') },
      { ask: "Its power/toughness on Opp's turn", be: '6/6', rule: '514.2, 711.2b', see: (s) => s.pt('Student of Warfare') },
    ],
  },
  {
    id: 'S-LY-21', seam: 'layers × station × all abilities lost: one effect working in several layers × combat',
    setup: 'You: D-7 Battle Cruiser with eight charge counters, Lab Dragon (5/5 flying). Opp: Lab Bear, Final Showdown in hand, 40 life.',
    steps: ['In your main phase Opp casts Final Showdown choosing only its first mode (all creatures lose all abilities) and it resolves', 'You attack Opp with D-7 Battle Cruiser and Lab Dragon', 'Opp blocks D-7 Battle Cruiser with Lab Bear', 'Combat damage'],
    seats: [{ battlefield: ['D-7 Battle Cruiser', 'Lab Dragon'] }, { battlefield: ['Lab Bear'], hand: ['Final Showdown'] }],
    play: (s) => {
      s.counters('D-7 Battle Cruiser', 'charge', 8);
      s.modes(1, 0); s.casts('Final Showdown', 1); s.all_(); s.mark('after Showdown');
      s.attacks([['D-7 Battle Cruiser', 1], ['Lab Dragon', 1]]); s.mark('attacking');
      s.blocks([['Lab Bear', 'D-7 Battle Cruiser']]); s.damage();
    },
    facts: [
      { ask: "D-7 Battle Cruiser's power/toughness after Final Showdown resolves (type line if it isn't a creature)", be: '3/3', rule: '613.6, 722.2b', at: 'after Showdown', see: (s) => s.pt('D-7 Battle Cruiser') },
      { ask: 'Does D-7 Battle Cruiser have flying after Final Showdown resolves?', be: false, rule: '613.1f', at: 'after Showdown', see: (s) => s.has('D-7 Battle Cruiser', 'flying') },
      { ask: 'How many Klingon Warrior tokens does You control once attackers are declared?', be: 0, rule: '613.1f, 722.2a', at: 'attacking', see: (s) => s.count('Klingon Warrior', 0) },
      { ask: 'Where is Lab Bear after combat?', be: 'Opp graveyard', rule: '509.1b, 704.5g', see: (s) => s.where('Lab Bear') },
      { ask: "Opp's life after combat", be: 35, rule: '510.1', see: (s) => s.life(1) },
    ],
  },
  {
    id: 'S-LY-22', seam: 'layers × power counted from counters on lands × a replacement on counters × the land leaving without dying',
    setup: 'You: Toph, the Blind Bandit, Solid Ground, one Forest, Cracked Earth Technique in hand, 40 life. Cara: Lab Bounce in hand.',
    steps: ['You cast Cracked Earth Technique choosing the Forest for both earthbends and it resolves', 'Cara casts Lab Bounce on the Forest and it resolves'],
    seats: [{ battlefield: ['Toph, the Blind Bandit', 'Solid Ground', 'Forest'], hand: ['Cracked Earth Technique'] }, {}, { hand: ['Lab Bounce'] }],
    play: (s) => {
      s.mark('start');
      s.casts('Cracked Earth Technique', 0, { at: ['Forest', 'Forest'] }); s.all_(); s.mark('bent');
      s.casts('Lab Bounce', 2, { at: 'Forest' }); s.all_();
    },
    facts: [
      { ask: "Toph's power/toughness at the start", be: '0/3', rule: '604.3, 613.4a', at: 'start', see: (s) => s.pt('Toph, the Blind Bandit') },
      { ask: "The Forest's power/toughness after the spell resolves", be: '8/8', rule: '115.3, 614.1, 701.66a', at: 'bent', see: (s) => s.pt('Forest', 0) },
      { ask: "Toph's power/toughness after the spell resolves", be: '8/3', rule: '613.4a', at: 'bent', see: (s) => s.pt('Toph, the Blind Bandit') },
      { ask: "Toph's power/toughness at the end", be: '0/3', rule: '613.4a', see: (s) => s.pt('Toph, the Blind Bandit') },
      { ask: 'How many Forests does You control at the end?', be: 0, rule: '701.66a', see: (s) => s.count('Forest', 0) },
    ],
  },
  {
    id: 'S-LY-23', seam: 'layers × "during your turn" × a type added for a turn × combat damage in two steps',
    setup: 'You: Bayek of Siwa, Magda, Brazen Outlaw, Lab Bear, Lab Ox, Liquimetal Coating. Cara: no creatures, 40 life.',
    steps: ['You activate Liquimetal Coating targeting Lab Bear and it resolves', 'You attack Cara with Lab Bear and Lab Ox; no blocks; combat damage', "The turn ends; Opp's turn begins"],
    seats: [{ battlefield: ['Bayek of Siwa', 'Magda, Brazen Outlaw', 'Lab Bear', 'Lab Ox', 'Liquimetal Coating'] }, {}, {}],
    play: (s) => {
      s.activate('Liquimetal Coating', 0, 0, { at: 'Lab Bear' }); s.all_(); s.mark('coated');
      s.attacks([['Lab Bear', 2], ['Lab Ox', 2]]); s.blocks(); s.damage(); s.mark('after combat');
      nextUpkeep(s);
    },
    facts: [
      { ask: "Does Lab Bear have double strike after the Coating's ability resolves?", be: true, rule: '613.1d, 613.1f, 700.6', at: 'coated', see: (s) => s.has('Lab Bear', 'double strike') },
      { ask: 'Does Lab Ox have double strike then?', be: false, rule: '700.6', at: 'coated', see: (s) => s.has('Lab Ox', 'double strike') },
      { ask: "Cara's life after combat", be: 33, rule: '702.4b, 510.1', at: 'after combat', see: (s) => s.life(2) },
      { ask: "Does Magda have double strike during You's turn?", be: true, rule: '700.6, 611.3a', at: 'coated', see: (s) => s.has('Magda, Brazen Outlaw', 'double strike') },
      { ask: "Does Magda have double strike on Opp's turn?", be: false, rule: '611.3a', see: (s) => s.has('Magda, Brazen Outlaw', 'double strike') },
      { ask: "Does Bayek have double strike on Opp's turn?", be: true, rule: '702.4a', see: (s) => s.has('Bayek of Siwa', 'double strike') },
    ],
  },
  {
    id: 'S-LY-24', seam: 'layers × "as long as you control your commander" × the command zone × damage already there',
    setup: `You: ${KOLODIN} (your commander, on the battlefield), Thunderfoot Baloth, Lab Bear. Opp: Lab Zap in hand. Cara: Lab Bounce in hand.`,
    steps: ['Opp casts Lab Zap on Lab Bear and it resolves', 'Cara casts Lab Bounce on Kolodin and it resolves; You put Kolodin into the command zone if asked'],
    seats: [{ battlefield: ['Thunderfoot Baloth', 'Lab Bear'], command: [KOLODIN] }, { hand: ['Lab Zap'] }, { hand: ['Lab Bounce'] }],
    play: (s) => {
      s.bring(KOLODIN); s.mark('start');
      s.casts('Lab Zap', 1, { at: 'Lab Bear' }); s.all_(); s.mark('after Zap');
      s.yes(0); s.casts('Lab Bounce', 2, { at: KOLODIN }); s.all_();
    },
    facts: [
      { ask: "Kolodin's power/toughness at the start", be: '4/5', rule: '613.4c', at: 'start', see: (s) => s.pt(KOLODIN) },
      { ask: 'Where is Lab Bear after Lab Zap resolves?', be: 'You battlefield', rule: '704.5g', at: 'after Zap', see: (s) => s.where('Lab Bear') },
      { ask: 'Where is Kolodin at the end?', be: 'You command', rule: '903.9b', see: (s) => s.where(KOLODIN) },
      { ask: 'Where is Lab Bear at the end?', be: 'You graveyard', rule: '611.3a, 704.5g', see: (s) => s.where('Lab Bear') },
      { ask: "Thunderfoot Baloth's power/toughness at the end", be: '5/5', rule: '611.3a', see: (s) => s.pt('Thunderfoot Baloth') },
    ],
  },
  {
    id: 'S-LY-25', seam: 'layers × a lord changing sides for a turn × creatures on both sides × damage already there',
    setup: 'You: Imperious Perfect, Act of Treason in hand. Opp: Elvish Archdruid, Lab Elf. Cara: no creatures, Lab Bolt in hand, 40 life.',
    steps: ['Cara casts Lab Bolt on Lab Elf and it resolves', 'You cast Act of Treason on Elvish Archdruid and it resolves', 'You attack Cara with Elvish Archdruid; no blocks; combat damage', "The turn ends; Opp's turn begins"],
    seats: [{ battlefield: ['Imperious Perfect'], hand: ['Act of Treason'] }, { battlefield: ['Elvish Archdruid', 'Lab Elf'] }, { hand: ['Lab Bolt'] }],
    play: (s) => {
      s.casts('Lab Bolt', 2, { at: 'Lab Elf' }); s.all_(); s.mark('after Bolt');
      s.casts('Act of Treason', 0, { at: 'Elvish Archdruid' }); s.all_(); s.mark('taken');
      s.attacks([[s.one('Elvish Archdruid'), 2]]); s.blocks(); s.damage(); s.mark('after combat');
      nextUpkeep(s);
    },
    facts: [
      { ask: 'Where is Lab Elf after Lab Bolt resolves?', be: 'Opp battlefield', rule: '704.5g', at: 'after Bolt', see: (s) => s.where('Lab Elf') },
      { ask: 'Where is Lab Elf after Act of Treason resolves?', be: 'Opp graveyard', rule: '613.1b, 611.3a, 704.5g', at: 'taken', see: (s) => s.where('Lab Elf') },
      { ask: "Imperious Perfect's power/toughness after Act of Treason resolves", be: '3/3', rule: '613.1b, 613.4c', at: 'taken', see: (s) => s.pt('Imperious Perfect') },
      { ask: "Cara's life after combat", be: 37, rule: '510.1', at: 'after combat', see: (s) => s.life(2) },
      { ask: "Elvish Archdruid's power/toughness on Opp's turn", be: '2/2', rule: '514.2', see: (s) => s.pt('Elvish Archdruid') },
    ],
  },
  {
    id: 'S-LY-26', seam: 'layers × copying a creature whose power is counted × a land that stops being a land × an artifact anthem',
    setup: `You: ${LUMRA}, 4 Forest, Shore Leave Planet, Tempered Steel; no other lands.`,
    steps: ["You activate Shore Leave Planet's ability that makes it a copy, targeting Lumra, and it resolves", "The turn ends; Opp's turn begins"],
    seats: [{ battlefield: [LUMRA, ...n(4, 'Forest'), 'Shore Leave Planet', 'Tempered Steel'] }, {}],
    play: (s) => {
      s.mark('start');
      s.activate('Shore Leave Planet', 0, 0, { at: LUMRA }); s.all_(); s.mark('copied');
      nextUpkeep(s);
    },
    facts: [
      { ask: "Lumra's power/toughness at the start", be: '5/5', rule: '613.4a', at: 'start', see: (s) => s.pt(LUMRA) },
      { ask: 'Is Shore Leave Planet a land after its ability resolves?', be: false, rule: '707.2, 613.1a', at: 'copied', see: (s) => isA(s, 'Shore Leave Planet', 'Land') },
      { ask: "Shore Leave Planet's power/toughness after its ability resolves", be: '6/6', rule: '707.2, 613.4a, 613.4c', at: 'copied', see: (s) => s.pt('Shore Leave Planet') },
      { ask: 'How many permanents named Lumra, Bellow of the Woods does You control after the ability resolves?', be: 2, rule: '704.5j, 707.9b', at: 'copied', see: (s) => s.count(LUMRA, 0) },
      { ask: "Lumra's power/toughness on Opp's turn", be: '5/5', rule: '514.2', see: (s) => s.pt(LUMRA) },
    ],
  },
  {
    id: 'S-LY-27', seam: 'layers × becoming a copy after abilities and base power were changed × counters',
    setup: `You: ${SCION} with two +1/+1 counters, Dragonlord Dromoka in library. Opp: Turn to Frog in hand.`,
    steps: ["You activate Scion's ability", 'In response Opp casts Turn to Frog on Scion of the Ur-Dragon and it resolves', "Scion's ability resolves; You find Dragonlord Dromoka", "The turn ends; Opp's turn begins"],
    seats: [{ battlefield: [SCION], library: ['Dragonlord Dromoka'] }, { hand: ['Turn to Frog'] }],
    play: (s) => {
      s.counters(SCION, '+1/+1', 2);
      s.activate(SCION, 0, 0); s.casts('Turn to Frog', 1, { at: SCION }); s.resolve(); s.mark('frogged');
      s.choose(0, 'Dragonlord Dromoka'); s.all_(); s.mark('copied');
      nextUpkeep(s);
    },
    facts: [
      { ask: "Scion's power/toughness after Turn to Frog resolves", be: '3/3', rule: '613.4b, 613.4c', at: 'frogged', see: (s) => s.pt(SCION) },
      { ask: "Scion's power/toughness after its own ability resolves", be: '3/3', rule: '613.1a, 613.4b, 707.2', at: 'copied', see: (s) => s.pt(SCION) },
      { ask: 'Does Scion have lifelink after its own ability resolves?', be: false, rule: '613.1a, 613.1f', at: 'copied', see: (s) => s.has(SCION, 'lifelink') },
      { ask: "Scion's power/toughness on Opp's turn", be: '6/6', rule: '514.2', see: (s) => s.pt(SCION) },
      { ask: "Where is the Dragonlord Dromoka card on Opp's turn?", be: 'You graveyard', rule: '608.2c', see: (s) => s.where('Dragonlord Dromoka') },
    ],
  },
  {
    id: 'S-LY-28', seam: 'layers × changeling on a creature that loses its abilities × a creature type replaced × a lord',
    setup: 'You: Masked Vandal (1/3), Elvish Archdruid. Opp: The Wondrous Wasp in hand. Cara: Turn to Frog in hand.',
    steps: ['Opp casts The Wondrous Wasp; its ability targets Masked Vandal; everything resolves', 'Cara casts Turn to Frog on Masked Vandal and it resolves', "The turn ends; Opp's turn begins"],
    seats: [{ battlefield: ['Masked Vandal', 'Elvish Archdruid'] }, { hand: ['The Wondrous Wasp'] }, { hand: ['Turn to Frog'] }],
    play: (s) => {
      s.mark('start');
      s.choose(1, 'Masked Vandal'); s.casts('The Wondrous Wasp', 1); s.all_(); s.mark('stung');
      s.casts('Turn to Frog', 2, { at: 'Masked Vandal' }); s.all_(); s.mark('frogged');
      nextUpkeep(s);
    },
    facts: [
      { ask: "Masked Vandal's power/toughness at the start", be: '2/4', rule: '702.73a, 613.4c', at: 'start', see: (s) => s.pt('Masked Vandal') },
      { ask: "Its power/toughness after the Wasp's ability resolves", be: '2/4', rule: '613.1d, 613.3, 613.6', at: 'stung', see: (s) => s.pt('Masked Vandal') },
      { ask: 'Its power/toughness after Turn to Frog resolves', be: '1/1', rule: '205.1a, 613.4b', at: 'frogged', see: (s) => s.pt('Masked Vandal') },
      { ask: "Its power/toughness on Opp's turn", be: '2/4', rule: '514.2, 702.73a', see: (s) => s.pt('Masked Vandal') },
    ],
  },
  {
    id: 'S-LY-29', seam: 'layers × dependency: artifacts that become lands × lands that become Forests × earthbend on an artifact',
    setup: `You: ${YAVIMAYA}, Island, Lab Relic, Toph, the First Metalbender and Rockalanche in hand; no other lands or artifacts. Opp: Skullclamp, Lab Kill in hand.`,
    steps: ['You cast Toph, the First Metalbender and it resolves', 'You cast Rockalanche on Lab Relic and it resolves', 'Opp casts Lab Kill on Lab Relic; everything resolves'],
    seats: [{ battlefield: [YAVIMAYA, 'Island', 'Lab Relic'], hand: ['Toph, the First Metalbender', 'Rockalanche'] }, { battlefield: ['Skullclamp'], hand: ['Lab Kill'] }],
    play: (s) => {
      s.casts('Toph, the First Metalbender', 0); s.all_(); s.mark('Toph there');
      s.casts('Rockalanche', 0, { at: 'Lab Relic' }); s.all_(); s.mark('bent');
      s.casts('Lab Kill', 1, { at: 'Lab Relic' }); s.all_();
    },
    facts: [
      { ask: 'Is Lab Relic a Forest once Toph is on the battlefield?', be: true, rule: '613.8a, 613.8b', at: 'Toph there', see: (s) => isA(s, 'Lab Relic', 'Forest') },
      { ask: "Is Opp's Skullclamp a land then?", be: false, rule: '611.3a', at: 'Toph there', see: (s) => isA(s, 'Skullclamp', 'Land') },
      { ask: "Lab Relic's power/toughness after Rockalanche resolves", be: '3/3', rule: '701.66a, 613.8b', at: 'bent', see: (s) => s.pt('Lab Relic') },
      { ask: 'Where is Lab Relic at the end?', be: 'You battlefield', rule: '701.66a', see: (s) => s.where('Lab Relic') },
      { ask: 'Is Lab Relic a creature at the end?', be: false, rule: '400.7', see: (s) => isA(s, 'Lab Relic', 'Creature') },
    ],
  },
  {
    id: 'S-LY-30', seam: 'layers × Equipment that turns a planeswalker into a creature × damage, loyalty and its counters',
    setup: `You: ${NISSA} with five loyalty counters, Luxior, Giada's Gift (not attached), one Forest. Opp: Lab Zap in hand. Cara: Beast Within in hand.`,
    steps: ["You activate Luxior's equip planeswalker ability targeting Nissa and it resolves", 'Opp casts Lab Zap on Nissa and it resolves', "You activate Nissa's +1 targeting the Forest and it resolves", 'Cara casts Beast Within on Luxior and it resolves'],
    seats: [{ battlefield: [NISSA, "Luxior, Giada's Gift", 'Forest'] }, { hand: ['Lab Zap'] }, { hand: ['Beast Within'] }],
    play: (s) => {
      s.counters(NISSA, 'loyalty', 5);
      s.activate("Luxior, Giada's Gift", 0, 0, { at: NISSA }); s.all_(); s.mark('equipped');
      s.casts('Lab Zap', 1, { at: NISSA }); s.all_(); s.mark('after Zap');
      s.activate(NISSA, 0, 0, { at: 'Forest' }); s.all_(); s.mark('after +1');
      s.casts('Beast Within', 2, { at: "Luxior, Giada's Gift" }); s.all_();
    },
    facts: [
      { ask: "Nissa's power/toughness once Luxior is attached (type line if she isn't a creature)", be: '5/5', rule: '208.5, 613.4c', at: 'equipped', see: (s) => s.pt(NISSA) },
      { ask: 'Loyalty counters on Nissa after Lab Zap resolves', be: 5, rule: '120.3', at: 'after Zap', see: (s) => s.counter(NISSA, 'loyalty') },
      { ask: "Nissa's power/toughness after her +1 resolves", be: '6/6', rule: '606.4, 613.4c', at: 'after +1', see: (s) => s.pt(NISSA) },
      { ask: 'Where is Nissa at the end?', be: 'You battlefield', rule: '704.5i, 120.6', see: (s) => s.where(NISSA) },
      { ask: 'Is Nissa a planeswalker at the end?', be: true, rule: '611.3b', see: (s) => isA(s, NISSA, 'Planeswalker') },
    ],
  },
  {
    id: 'S-LY-31', seam: 'layers × reconfigure × a creature wipe × counters and an artifact anthem that wait',
    setup: 'You: Rabbit Battery with one +1/+1 counter, Lab Bear, Tempered Steel, Lab Wrath in hand. Cara: Lab Ox.',
    steps: ['You activate reconfigure of Rabbit Battery targeting Lab Bear and it resolves', 'You cast Lab Wrath and it resolves'],
    seats: [{ battlefield: ['Rabbit Battery', 'Lab Bear', 'Tempered Steel'], hand: ['Lab Wrath'] }, {}, { battlefield: ['Lab Ox'] }],
    play: (s) => {
      s.counters('Rabbit Battery', '+1/+1', 1); s.mark('start');
      s.activate('Rabbit Battery', 0, 0, { at: 'Lab Bear' }); s.all_(); s.mark('attached');
      s.casts('Lab Wrath', 0); s.all_();
    },
    facts: [
      { ask: "Rabbit Battery's power/toughness at the start", be: '4/4', rule: '613.4c', at: 'start', see: (s) => s.pt('Rabbit Battery') },
      { ask: 'Is Rabbit Battery a creature while attached?', be: false, rule: '702.151b', at: 'attached', see: (s) => isA(s, 'Rabbit Battery', 'Creature') },
      { ask: "Lab Bear's power/toughness with Rabbit Battery attached", be: '3/3', rule: '613.4c', at: 'attached', see: (s) => s.pt('Lab Bear') },
      { ask: 'Where is Lab Bear at the end?', be: 'You graveyard', rule: '701.8a', see: (s) => s.where('Lab Bear') },
      { ask: "Rabbit Battery's power/toughness at the end (where it is, if it left)", be: '4/4', rule: '702.151b, 205.1a', see: (s) => (s.count('Rabbit Battery') ? s.pt('Rabbit Battery') : s.where('Rabbit Battery')) },
    ],
  },
  {
    id: 'S-LY-32', seam: 'layers × a crewed Vehicle × an Aura that itself makes it a creature × later turns',
    setup: `You: Unable to Scream in hand. Cara: ${SKY}, Lab Ox.`,
    steps: ['In your main phase Cara crews Skysovereign by tapping Lab Ox and it resolves', 'You cast Unable to Scream on Skysovereign and it resolves', "The turn ends; Opp's whole turn passes; it is Cara's main phase", 'Cara tries to crew Skysovereign'],
    seats: [{ hand: ['Unable to Scream'] }, {}, { battlefield: [SKY, 'Lab Ox'] }],
    play: (s) => {
      s.choose(2, 'Lab Ox'); s.activate(SKY, 0, 2); s.all_(); s.mark('crewed');
      s.casts('Unable to Scream', 0, { at: SKY }); s.all_(); s.mark('enchanted');
      s.turnOf(2, 'main1'); s.mark("Cara's turn");
      (s as any).got = s.tries(() => s.activate(SKY, 0, 2));
    },
    facts: [
      { ask: "Skysovereign's power/toughness once crewed", be: '6/5', rule: '301.7b', at: 'crewed', see: (s) => s.pt(SKY) },
      { ask: "Skysovereign's power/toughness once enchanted", be: '0/2', rule: '613.4b', at: 'enchanted', see: (s) => s.pt(SKY) },
      { ask: "Skysovereign's power/toughness on Cara's turn (type line if it isn't a creature)", be: '0/2', rule: '611.3a, 613.1d', at: "Cara's turn", see: (s) => s.pt(SKY) },
      { ask: "Where is Unable to Scream on Cara's turn?", be: 'You battlefield', rule: '303.4c, 704.5m', at: "Cara's turn", see: (s) => s.where('Unable to Scream') },
      { ask: 'Could Cara crew Skysovereign on their own turn?', be: false, rule: '613.1f', see: (s) => (s as any).got },
    ],
  },
  {
    id: 'S-LY-33', seam: 'layers × the same animation resolving before and after another set × creature types and a lord',
    setup: 'You: Mutavault, Elvish Archdruid. Opp: Turn to Frog in hand.',
    steps: ["You activate Mutavault's ability that makes it a creature, and holding priority activate it a second time", 'The second activation (on top) resolves', 'With the first activation still on the stack Opp casts Turn to Frog on Mutavault and it resolves', 'The remaining activation resolves', "You try to activate Mutavault's ability once more", "The turn ends; Opp's turn begins"],
    seats: [{ battlefield: ['Mutavault', 'Elvish Archdruid'] }, { hand: ['Turn to Frog'] }],
    play: (s) => {
      s.activate('Mutavault', 0, 0); s.activate('Mutavault', 0, 0); s.resolve(); s.mark('one resolved');
      s.casts('Turn to Frog', 1, { at: 'Mutavault' }); s.resolve(); s.mark('frogged');
      s.all_(); s.mark('both resolved');
      (s as any).got = s.tries(() => s.activate('Mutavault', 0, 0));
      nextUpkeep(s);
    },
    facts: [
      { ask: "Mutavault's power/toughness after one activation has resolved", be: '3/3', rule: '613.4b, 613.4c', at: 'one resolved', see: (s) => s.pt('Mutavault') },
      { ask: "Mutavault's power/toughness after Turn to Frog resolves", be: '1/1', rule: '205.1a, 613.7b', at: 'frogged', see: (s) => s.pt('Mutavault') },
      { ask: "Mutavault's power/toughness after the other activation resolves", be: '3/3', rule: '613.7b, 613.4c', at: 'both resolved', see: (s) => s.pt('Mutavault') },
      { ask: "Could You activate Mutavault's ability once more?", be: false, rule: '613.1f', see: (s) => (s as any).got },
      { ask: "Is Mutavault a creature on Opp's turn?", be: false, rule: '514.2', see: (s) => isA(s, 'Mutavault', 'Creature') },
    ],
  },
  {
    id: 'S-LY-34', seam: 'layers × X fixed as an ability resolves × the source leaving × an Aura on a land that stops being a creature',
    setup: 'You: Destiny Spinner, Weaver of Harmony, Lab Shrine, one Plains, Rancor in hand; no other enchantments. Opp: Lab Kill in hand.',
    steps: ["You activate Destiny Spinner's ability targeting the Plains and it resolves", 'You cast Rancor on the Plains and it resolves', 'Opp casts Lab Kill on Destiny Spinner and it resolves', "The turn ends; Opp's turn begins"],
    seats: [{ battlefield: ['Destiny Spinner', 'Weaver of Harmony', 'Lab Shrine', 'Plains'], hand: ['Rancor'] }, { hand: ['Lab Kill'] }],
    play: (s) => {
      s.activate('Destiny Spinner', 0, 0, { at: 'Plains' }); s.all_(); s.mark('animated');
      s.casts('Rancor', 0, { at: 'Plains' }); s.all_(); s.mark('with Rancor');
      s.casts('Lab Kill', 1, { at: 'Destiny Spinner' }); s.all_(); s.mark('Spinner gone');
      nextUpkeep(s);
    },
    facts: [
      { ask: "The Plains's power/toughness after the ability resolves", be: '3/3', rule: '611.2d, 608.2h', at: 'animated', see: (s) => s.pt('Plains', 0) },
      { ask: 'Its power/toughness once Rancor is on it', be: '5/3', rule: '611.2d, 613.4c', at: 'with Rancor', see: (s) => s.pt('Plains', 0) },
      { ask: 'Its power/toughness after Destiny Spinner has died', be: '5/3', rule: '611.2a, 611.2d', at: 'Spinner gone', see: (s) => s.pt('Plains', 0) },
      { ask: "Where is Rancor on Opp's turn?", be: 'You hand', rule: '704.5m, 514.3a', see: (s) => s.where('Rancor') },
      { ask: "Is the Plains a creature on Opp's turn?", be: false, rule: '514.2', see: (s) => isA(s, 'Plains', 'Creature', 0) },
    ],
  },
  {
    id: 'S-LY-35', seam: 'layers × "as long as" counting a graveyard × the resolving spell that lands there × state-based actions',
    setup: 'You: Werebear, Pyroclasm in hand, exactly six cards in the graveyard (Lab Bear, Lab Relic, Lab Shrine, Lab Rite, Lab Bolt, Lab No). Opp: Lab Elf. Cara: nothing. Dani: Pharika, God of Affliction.',
    steps: ['You cast Pyroclasm and it resolves', "Dani activates Pharika's ability targeting Lab Bear in You's graveyard and it resolves"],
    seats: [{ battlefield: ['Werebear'], hand: ['Pyroclasm'], graveyard: ['Lab Bear', 'Lab Relic', 'Lab Shrine', 'Lab Rite', 'Lab Bolt', 'Lab No'] }, { battlefield: ['Lab Elf'] }, {}, { battlefield: ['Pharika, God of Affliction'] }],
    play: (s) => {
      s.mark('start');
      s.casts('Pyroclasm', 0); s.all_(); s.mark('after Pyroclasm');
      s.activate('Pharika, God of Affliction', 0, 3, { at: 'Lab Bear' }); s.all_();
    },
    facts: [
      { ask: "Werebear's power/toughness at the start", be: '1/1', rule: '611.3a', at: 'start', see: (s) => s.pt('Werebear') },
      { ask: "Werebear's power/toughness after Pyroclasm has resolved (where it is, if it left)", be: '4/4', rule: '608.2n, 704.3, 704.5g', at: 'after Pyroclasm', see: (s) => (s.count('Werebear') ? s.pt('Werebear') : s.where('Werebear')) },
      { ask: 'Where is Werebear at the end?', be: 'You graveyard', rule: '611.3a, 704.5g', see: (s) => s.where('Werebear') },
      { ask: 'Who controls the Snake token?', be: 'You', rule: '608.2c', see: (s) => s.controller('Snake') },
    ],
  },
  {
    id: 'S-LY-36', seam: 'layers × an indestructible counter and Gods × abilities lost and given in one spell × a wipe in the same spell',
    setup: `You: Lab Bear, Lab Ox, Final Showdown in hand. Opp: Magda, Brazen Outlaw with an indestructible counter. Cara: ${NYLEA}, Elvish Archdruid, ${ELADAMRI}. Dani: ${PURPHOROS} (nothing else).`,
    steps: ['You cast Final Showdown choosing all three modes (all creatures lose all abilities; a creature you control gains indestructible; destroy all creatures)', 'It resolves; You choose Lab Bear for the second mode'],
    seats: [{ battlefield: ['Lab Bear', 'Lab Ox'], hand: ['Final Showdown'] }, { battlefield: ['Magda, Brazen Outlaw'] }, { battlefield: [NYLEA, 'Elvish Archdruid', ELADAMRI] }, { battlefield: [PURPHOROS] }],
    play: (s) => {
      s.counters('Magda, Brazen Outlaw', 'indestructible', 1, 1); s.mark('start');
      s.modes(0, 0, 1, 2); s.choose(0, 'Lab Bear'); s.casts('Final Showdown', 0); s.all_();
    },
    facts: [
      { ask: 'Does Magda have indestructible at the start?', be: true, rule: '122.1b', at: 'start', see: (s) => s.has('Magda, Brazen Outlaw', 'indestructible') },
      { ask: 'Where is Magda at the end?', be: 'Opp graveyard', rule: '613.1f, 613.7b, 122.1b', see: (s) => s.where('Magda, Brazen Outlaw') },
      { ask: 'Where is Lab Bear at the end?', be: 'You battlefield', rule: '608.2c, 613.7b, 702.12b', see: (s) => s.where('Lab Bear') },
      { ask: 'Where is Nylea at the end?', be: 'Cara graveyard', rule: '700.5, 613.1f', see: (s) => s.where(NYLEA) },
      { ask: 'Where is Purphoros at the end?', be: 'Dani battlefield', rule: '700.5', see: (s) => s.where(PURPHOROS) },
    ],
  },
  {
    id: 'S-LY-37', seam: 'layers × a land type added that makes an "as long as you control" true × evasion lost before blocks',
    setup: 'You: one Forest, Prismatic Omen, Lab Ox, Wonder in the graveyard; no Island. Opp: Beast Within in hand. Cara: Lab Bear, 40 life.',
    steps: ['You attack Cara with Lab Ox', 'Before blocks Opp casts Beast Within on Prismatic Omen and it resolves', 'Cara blocks Lab Ox with Lab Bear', 'Combat damage'],
    seats: [{ battlefield: ['Forest', 'Prismatic Omen', 'Lab Ox'], graveyard: ['Wonder'] }, { hand: ['Beast Within'] }, { battlefield: ['Lab Bear'] }],
    play: (s) => {
      s.attacks([['Lab Ox', 2]]); s.mark('attacking');
      s.casts('Beast Within', 1, { at: 'Prismatic Omen' }); s.all_(); s.mark('Omen gone');
      s.blocks([['Lab Bear', 'Lab Ox']]); s.damage();
    },
    facts: [
      { ask: 'Does Lab Ox have flying when it attacks?', be: true, rule: '305.7, 113.6b, 611.3a', at: 'attacking', see: (s) => s.has('Lab Ox', 'flying') },
      { ask: 'Does Lab Ox have flying after Beast Within resolves?', be: false, rule: '611.3a, 611.3b', at: 'Omen gone', see: (s) => s.has('Lab Ox', 'flying') },
      { ask: 'Where is Lab Bear after combat?', be: 'Cara graveyard', rule: '509.1a, 704.5g', see: (s) => s.where('Lab Bear') },
      { ask: "Cara's life after combat", be: 40, rule: '509.1h, 510.1c', see: (s) => s.life(2) },
      { ask: 'Who controls the Beast token?', be: 'You', rule: '608.2c', see: (s) => s.controller('Beast') },
    ],
  },
  {
    id: 'S-LY-38', seam: 'layers × every creature type in all zones × power counted from battlefield and graveyard × damage already there',
    setup: 'You: Maskwood Nexus, Abomination of Llanowar, Lab Bear, Lab Ox; Lab Dragon and Lab Relic in the graveyard. Opp: Lab Zap in hand. Cara: Beast Within in hand.',
    steps: ['Opp casts Lab Zap on Abomination of Llanowar and it resolves', 'Cara casts Beast Within on Maskwood Nexus and it resolves'],
    seats: [{ battlefield: ['Maskwood Nexus', 'Abomination of Llanowar', 'Lab Bear', 'Lab Ox'], graveyard: ['Lab Dragon', 'Lab Relic'] }, { hand: ['Lab Zap'] }, { hand: ['Beast Within'] }],
    play: (s) => {
      s.mark('start');
      s.casts('Lab Zap', 1, { at: 'Abomination of Llanowar' }); s.all_(); s.mark('after Zap');
      s.casts('Beast Within', 2, { at: 'Maskwood Nexus' }); s.all_();
    },
    facts: [
      { ask: "Abomination of Llanowar's power/toughness at the start", be: '4/4', rule: '613.1d, 613.4a', at: 'start', see: (s) => s.pt('Abomination of Llanowar') },
      { ask: 'Where is Abomination of Llanowar after Lab Zap resolves?', be: 'You battlefield', rule: '704.5g', at: 'after Zap', see: (s) => s.where('Abomination of Llanowar') },
      { ask: 'Where is Abomination of Llanowar at the end?', be: 'You graveyard', rule: '611.3b, 704.5g', see: (s) => s.where('Abomination of Llanowar') },
      { ask: 'How many Beast tokens does You control at the end?', be: 1, rule: '608.2c', see: (s) => s.count('Beast', 0) },
    ],
  },
]);
