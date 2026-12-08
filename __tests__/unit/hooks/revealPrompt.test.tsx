/**
 * The reveal prompt (701.20, 614.12): "reveal a Forest or Swamp card from your hand" lists only the
 * cards that fit, says every player will see it, and lets you reveal none (it enters tapped).
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { fireEvent, render, screen } from '@testing-library/react-native';

import { QuestionBody } from '@/components/table/RulesPanel';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Swamp: ['Basic Land — Swamp', '({T}: Add {B}.)'],
  Island: ['Basic Land — Island', '({T}: Add {U}.)'],
  Grove: ['Land', "As this land enters, you may reveal a Forest or Swamp card from your hand. If you don't, this land enters tapped.\n{T}: Add {B} or {G}."],
};

describe('the reveal prompt', () => {
  it('only fitting cards, a Reveal button once picked, and a way to reveal none', () => {
    const g = new LiveTable(CARDS, [['Grove', 'Swamp', 'Island'], []]).act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Grove') });
    const q = g.question!;
    const answer = jest.fn();
    render(<QuestionBody q={q} state={g.t} answer={answer} />);
    expect(screen.getByText(/Every player sees the card you pick; it stays in your hand/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Swamp' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Island' })).toBeNull();
    expect(screen.getByText("Don't reveal (it enters tapped)")).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Swamp' }));
    fireEvent.press(screen.getByText('Reveal Swamp'));
    expect(answer).toHaveBeenCalledWith([g.hand('Swamp')]);
  });

  it('revealing none answers an empty pick', () => {
    const g = new LiveTable(CARDS, [['Grove', 'Forest'], []]).act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Grove') });
    const answer = jest.fn();
    render(<QuestionBody q={g.question!} state={g.t} answer={answer} />);
    fireEvent.press(screen.getByText("Don't reveal (it enters tapped)"));
    expect(answer).toHaveBeenCalledWith([]);
  });
});
