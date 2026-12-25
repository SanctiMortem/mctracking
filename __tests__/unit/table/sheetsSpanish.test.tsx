/** The table's sheets on a phone in Spanish: what they say is Spanish, and only card names, counters and keywords stay in English. */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));

import { fireEvent, render, screen } from '@testing-library/react-native';
import i18n from 'i18next';

import { OpponentStrip } from '@/components/table/OpponentStrip';
import { AbilityPicker, CountPrompt, StackSheet } from '@/components/table/RulesPanel';
import { CountersSheet, DiceSheet, TokenSheet } from '@/components/table/TableSheets';
import type { RulesControls } from '@/hooks/useRulesEngine';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { LiveTable } from '../rules/liveTable';

const CARDS = {
  Forest: ['Basic Land — Forest', ''] as [string, string],
  Bolt: ['Instant', 'Bolt deals 3 damage to any target.'] as [string, string],
  Bear: ['Creature — Bear', '', ['2', '2']] as [string, string, [string, string]],
};
const none = () => {};

beforeAll(async () => { await i18n.init({ lng: 'es', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
beforeEach(async () => { await i18n.changeLanguage('es'); });
afterAll(async () => { await i18n.changeLanguage('en'); });

function boltOnStack() {
  const g = new LiveTable(CARDS, [['Bear'], ['Bolt']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Bolt', 1), targets: { t0: [{ seat: 0 }] }, pay: { self: true } });
  return g;
}
const controls = (g: LiveTable, more: object = {}) => ({ snap: g.snap, act: jest.fn(), showPeek: jest.fn(), abilitiesOf: () => [], ...more }) as unknown as RulesControls;

it('the stack: its title, the item, whom it targets and what can be done with it', () => {
  const g = boltOnStack();
  const { rerender } = render(<StackSheet visible state={g.t} rules={controls(g)} onClose={none} />);
  expect(screen.getByText('La pila')).toBeTruthy();
  expect(screen.getByText('Lo de arriba se resuelve primero')).toBeTruthy();
  expect(screen.getByLabelText('Bolt: mostrar la carta')).toBeTruthy();
  expect(screen.getByText('→ tú')).toBeTruthy();
  expect(screen.getByText('hechizo · Ana')).toBeTruthy();
  expect(screen.getByText('Quitar')).toBeTruthy();
  expect(screen.getByText('no debería estar ahí')).toBeTruthy();
  g.act({ kind: 'fix', seat: 0, event: { type: 'fix_remove', seat: 0, id: g.snap.stack.items[0].id, reason: 'removed by hand' } });
  rerender(<StackSheet visible state={g.t} rules={controls(g)} onClose={none} />);
  expect(screen.getByText('Nada en la pila')).toBeTruthy();
  expect(screen.getByText('Acaba de pasar')).toBeTruthy();
  expect(screen.getByText('Bolt — quitado por ti: quitado a mano')).toBeTruthy();
});

it('an ability put on the stack by hand', () => {
  const g = boltOnStack();
  const iid = g.hand('Bear');
  const abilitiesOf = () => [{ label: 'Whenever it wins', index: 0, face: 0, kind: 'triggered' }, { label: '{T}: Draw', index: 1, face: 0, kind: 'activated' }];
  render(<AbilityPicker state={g.t} rules={controls(g, { abilityPicker: iid, pickAbility: jest.fn(), abilitiesOf })} />);
  expect(screen.getByText('Bear: poner en la pila')).toBeTruthy();
  expect(screen.getByText('Habilidades disparadas')).toBeTruthy();
  expect(screen.getByText('Habilidades activadas')).toBeTruthy();
  expect(screen.getByText('Otra cosa')).toBeTruthy();
  expect(screen.getByPlaceholderText('p. ej. roba una carta')).toBeTruthy();
  expect(screen.getByText('lo resuelves a mano')).toBeTruthy();
});

it('how many of a group of tokens', () => {
  const g = boltOnStack();
  render(<CountPrompt rules={controls(g, { countAsk: { iid: 'x', max: 3, what: 'sacrifice' }, askCount: jest.fn(), doCount: jest.fn() })} />);
  expect(screen.getByText('¿Cuántas sacrificar?')).toBeTruthy();
  expect(screen.getByText('3 fichas idénticas')).toBeTruthy();
  expect(screen.getByText('Todas')).toBeTruthy();
  expect(screen.getByText('Sacrificar 3')).toBeTruthy();
  expect(screen.getByLabelText('3 de 3')).toBeTruthy();
});

it('counters: the words in Spanish, the kinds as the cards print them', () => {
  const g = boltOnStack();
  render(<CountersSheet state={g.t} iid={g.hand('Bear')} dispatch={() => true} onClose={none} />);
  expect(screen.getByText('Contadores')).toBeTruthy();
  expect(screen.getByText('loyalty')).toBeTruthy();
  expect(screen.getByLabelText('Añadir un contador +1/+1')).toBeTruthy();
  expect(screen.getByLabelText('Quitar un contador charge')).toBeTruthy();
  expect(screen.getByPlaceholderText('Otro contador (p. ej. time, oil)')).toBeTruthy();
  expect(screen.getByText('Añadir')).toBeTruthy();
});

it('creating a token', () => {
  render(<TokenSheet visible onClose={none} dispatch={() => true} searchTokens={async () => []} />);
  for (const words of ['Crear ficha', 'Cuántas', 'Buscar una ficha', 'O crea una', 'Crear']) expect(screen.getByText(words)).toBeTruthy();
  for (const words of ['Nombre', 'Fuerza', 'Resistencia']) expect(screen.getByPlaceholderText(words)).toBeTruthy();
});

it("dice and coins: the coin's result is kept in English and drawn in Spanish", () => {
  const onRoll = jest.fn();
  render(<DiceSheet visible last="Heads" onRoll={onRoll} onClose={none} />);
  expect(screen.getByText('Dados y monedas')).toBeTruthy();
  expect(screen.getByText('Cara')).toBeTruthy();
  fireEvent.press(screen.getByText('Moneda'));
  expect(onRoll).toHaveBeenCalledWith(2);
});

it("an opponent's strip, and the commander damage sheet it opens", () => {
  const g = boltOnStack();
  render(<OpponentStrip state={g.t} mySeat={0} connected={[0, 1]} dispatch={none} onWatch={none} onZone={none} />);
  for (const words of ['vidas', 'mano', 'biblioteca', 'en juego', 'exilio']) expect(screen.getByText(words)).toBeTruthy();
  expect(screen.getByLabelText(/^Ana, \d+ vidas, \d+ cartas en mano, su turno.*\. Ver su mesa$/)).toBeTruthy();
  expect(screen.getByLabelText('Cementerio de Ana')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Ana: daño de comandante'));
  expect(screen.getByText('No hay comandantes rivales en esta mesa')).toBeTruthy();
});

it('the same sheets in English say what they always said', async () => {
  await i18n.changeLanguage('en');
  const g = boltOnStack();
  render(<StackSheet visible state={g.t} rules={controls(g)} onClose={none} />);
  for (const words of ['The stack', 'Top first: it resolves first', '→ you', 'spell · Ana', 'Remove', "it shouldn't be there"]) expect(screen.getByText(words)).toBeTruthy();
});
