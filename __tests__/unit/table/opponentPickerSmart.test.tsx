/**
 * LABS "Smart AI" in the opponent step (components/table/OpponentPicker.tsx): off by default, switchable only
 * when AI features, consent and a Claude key are all there, else a one-line reason; Play passes the choice.
 */
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: async () => null }) }));
jest.mock('@/hooks/useDecks', () => ({ useDecks: () => ({ decks: [], loading: false }) }));
jest.mock('@/services/api', () => ({ apiFetch: jest.fn(async () => ({ data: [] })) }));
jest.mock('@/components/table/opponentChoice', () => ({ MIRROR: 'mirror', loadOpponentChoice: async () => null, saveOpponentChoice: async () => {} }));
jest.mock('@/components/match/DeckPickerModal', () => ({ DeckPickerModal: () => null }));
jest.mock('@/components/ui/ManaSymbol', () => ({ ManaIdentityRow: () => null }));
jest.mock('@/components/ui/GoldFinish', () => ({ GoldFill: () => null, useGoldGlow: () => ({}) }));
jest.mock('@/services/labs/smartAi', () => ({ smartAiGate: jest.fn(async () => 'ok') }));

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { OpponentPicker } from '@/components/table/OpponentPicker';
import { smartAiGate } from '@/services/labs/smartAi';

const picker = (onPlay = jest.fn()) => { render(<OpponentPicker deckId="d1" deckName="Faces" onPlay={onPlay} onAlone={() => {}} />); return onPlay; };

it('off by default; switched on, Play asks for the study', async () => {
  const onPlay = picker();
  await waitFor(() => expect(screen.getByTestId('smart-ai-hint').props.children).toMatch(/Claude studies the computer’s deck/));
  expect(screen.getByTestId('smart-ai-switch').props.value).toBe(false);
  fireEvent.press(screen.getByText('Play'));
  expect(onPlay).toHaveBeenLastCalledWith({ mirror: true }, false);
  fireEvent(screen.getByTestId('smart-ai-switch'), 'valueChange', true);
  fireEvent.press(screen.getByText('Play'));
  expect(onPlay).toHaveBeenLastCalledWith({ mirror: true }, true);
});

it.each([
  ['ai_off', /AI features on/],
  ['consent', /your OK/],
  ['key', /Claude key/],
])('not available (%s): a one-line reason, and it stays off', async (gate, words) => {
  (smartAiGate as jest.Mock).mockResolvedValueOnce(gate);
  const onPlay = picker();
  await waitFor(() => expect(screen.getByTestId('smart-ai-hint').props.children).toMatch(words));
  expect(screen.getByTestId('smart-ai-switch').props.disabled).toBe(true);
  fireEvent.press(screen.getByText('Play'));
  expect(onPlay).toHaveBeenLastCalledWith({ mirror: true }, false);
});
