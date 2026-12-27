import { n, scenes } from '../kit';

export default scenes([
  {
    id: 'X-01', seam: 'example', setup: 'You: Lab Bear, 1 Lab Kill in hand. Opp: Lab Ox, Lab No in hand.',
    steps: ['You cast Lab Kill on Lab Ox', 'Opp counters it with Lab No', 'You attack Opp with Lab Bear, no blocks'],
    seats: [{ battlefield: ['Lab Bear'], hand: ['Lab Kill'] }, { battlefield: ['Lab Ox'], hand: ['Lab No'] }, { battlefield: n(2, 'Forest') }],
    play: (s) => { s.casts('Lab Kill', 0, { at: 'Lab Ox' }); s.casts('Lab No', 1, { at: 'Lab Kill' }); s.mark('both on the stack'); s.all_(); s.attacks(['Lab Bear'], 1); s.blocks(); s.damage(); },
    facts: [
      { ask: 'How many spells are on the stack after Opp casts?', be: 2, rule: '405.2', at: 'both on the stack', see: (s) => s.stack().length },
      { ask: 'Where is Lab Ox?', be: 'Opp battlefield', rule: '701.6a', see: (s) => s.where('Lab Ox') },
      { ask: "Opp's life (starts at 40)", be: 38, rule: '510.1', see: (s) => s.life(1) },
      { ask: 'Where is Lab Kill at that moment?', be: 'stack', rule: '601.2a', at: 'both on the stack', see: (s) => s.where('Lab Kill') },
      { ask: 'Whose turn and which step is it at the end?', be: 'You main2', rule: '505.1', see: (s) => s.when() },
      { ask: 'Was You offered the target Lab Ox?', be: true, rule: '601.2c', see: (s) => s.askedOf(0, { offers: ['Lab Ox'] }).length > 0 },
    ],
  },
]);
