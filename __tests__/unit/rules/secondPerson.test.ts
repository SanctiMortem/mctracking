/** The player alone at the table is called "You" ("Tú"): what is said of them is said to them (rules/stack/secondPerson.ts), in both languages. */
import i18n from 'i18next';
import { tw } from '../../../components/table/words';
import en from '../../../locales/en.json';
import es from '../../../locales/es.json';
import { aTi, toYou } from '../../../rules/stack/secondPerson';

it.each([
  ['the next time You casts a spell this turn, copy it (You may choose new targets)', 'the next time you cast a spell this turn, copy it (you may choose new targets)'],
  ["Opp can't attack until You's next turn", "Opp can't attack until your next turn"],
  ['You wins the game (104.2a)', 'You win the game (104.2a)'],
  ["You's life total can't go up (Roiling Vortex)", "Your life total can't go up (Roiling Vortex)"],
  ['You holds every priority', 'You hold every priority'],
  ['You lowers their hand', 'You lower your hand'],
  ['You asks to hold their next priority', 'You ask to hold your next priority'],
  ['You holds when they could answer', 'You hold when you could answer'],
  ['You skips their next turn', 'You skip your next turn'],
  ['You left the game: everything they own left with them (800.4a)', 'You left the game: everything you own left with you (800.4a)'],
  ["Inferno Titan: You divides 3 damage: 2 to Egg, 1 to You", 'Inferno Titan: You divide 3 damage: 2 to Egg, 1 to you'],
  ['Egg was prepared: You casts Rampant Growth (723.3c)', 'Egg was prepared: You cast Rampant Growth (723.3c)'],
  ['You has protection from everything: 3 damage prevented', 'You have protection from everything: 3 damage prevented'],
  ["Src: it does something only if You doesn't have the city's blessing", "Src: it does something only if you don't have the city's blessing"],
  ['3 damage to You is prevented', '3 damage to you is prevented'],
  ['damage dealt to You and permanents they control is multiplied by 2', 'damage dealt to you and permanents you control is multiplied by 2'],
  ['Gearhulk — You draws 2 cards and loses 1 life?', 'Gearhulk — You draw 2 cards and lose 1 life?'],
  ["You chooses which of Opp's creatures attack; their controller taps them", "You choose which of Opp's creatures attack; their controller taps them"],
  ['Tú controls Egg until end of turn', 'You control Egg until end of turn'],
  // As they are.
  ['You: attack Opp with which creatures?', 'You: attack Opp with which creatures?'],
  ['Src: You may play Egg this turn', 'Src: You may play Egg this turn'],
  ['You Come to a River gains flying', 'You Come to a River gains flying'],
  ['Egg gains "You draws" until end of turn', 'Egg gains "You draws" until end of turn'],
  ['Youssef casts a spell and Ana lowers their hand', 'Youssef casts a spell and Ana lowers their hand'],
])('%s', (from, to) => { expect(toYou(from)).toBe(to); expect(toYou(to)).toBe(to); });

it.each([
  ['la biblioteca de Tú está vacía', 'tu biblioteca está vacía'],
  ['en los turnos de Tú', 'en tus turnos'],
  ['en los turnos que no son de Tú', 'en los turnos que no son tuyos'],
  ['Turno 6 de Tú · Ataque', 'Tu turno 6 · Ataque'],
  ['Comandante de Tú', 'Tu comandante'],
  ['Tú se salta este turno', 'Te saltas este turno'],
  ['Tú no puede recibir contadores de veneno (Src)', 'No puedes recibir contadores de veneno (Src)'],
  ['Tú queda fuera: sin vidas', 'Quedas fuera: sin vidas'],
  ['Tú reveló Egg', 'Revelaste Egg'],
  ['Tú molió', 'Moliste'],
  ['Egg debe atacar a Tú si puede', 'Egg debe atacar a ti si puede'],
  ['Populate: Tú no tiene ninguna ficha', 'Populate: No tienes ninguna ficha'],
  ['Tú: sin máximo', 'Tú: sin máximo'],
])('%s', (from, to) => expect(aTi(from)).toBe(to));

/** Every line of the table with a name in it, filled in with the player's own: none may read as if about somebody else. */
describe('no line of the app speaks of "You" as of somebody else', () => {
  const lines = (o: object, at: string): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[at ? `${at}.${k}` : k, v] as [string, string]] : v && typeof v === 'object' ? lines(v, at ? `${at}.${k}` : k) : []));
  const said = (table: object, self: string) => lines(table, '').flatMap(([key, text]) => [...text.matchAll(/\{\{(name|who|whom|whose|player|owner|by|to|from|of)\}\}/g)].map((m) => {
    const vars = Object.fromEntries([...text.matchAll(/\{\{(\w+)\}\}/g)].map(([, v]) => [v, v === m[1] ? self : 'Egg']));
    return `${key}: ${tw(key, vars)}`;
  }));
  beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
  it('in English', async () => {
    await i18n.changeLanguage('en');
    expect(said(en.table, 'You').filter((l) => /You's\b|\b[Yy]ou (?!hands|this|unless|as\b|always)(?:[a-z]+[^s\W]s|has|does|is|was|passes|chooses|doesn't|isn't)\b/.test(l))).toEqual([]);
  });
  it('in Spanish', async () => {
    await i18n.changeLanguage('es');
    expect(said(es.table, 'Tú').filter((l) => /(?<!\p{L})(?:de|a|para|por|contra) Tú(?!\p{L})|(?<!\p{L})Tú (?:no )?(?:se )?(?:es|está|tiene|puede|debe|ataca|bloquea|queda|entra|elige|[\p{Ll}]+ó)(?!\p{L})/u.test(l))).toEqual([]);
  });
});
