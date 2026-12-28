/** The match tracker's clock ticks by itself: what is around it is not drawn again each second. */
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { MatchClock } from '@/components/tracker/MatchClock';

test('one second later the clock says so, and only it was drawn', () => {
  jest.useFakeTimers({ now: new Date('2026-12-28T20:00:00Z') });
  const around = jest.fn();
  const Tracker = () => { around(); return <MatchClock startedAt="2026-12-28T18:59:58Z">{(time) => <Text>{time}</Text>}</MatchClock>; };
  render(<Tracker />);
  expect(screen.getByText('1:00:02')).toBeTruthy();
  act(() => { jest.advanceTimersByTime(3000); });
  expect(screen.getByText('1:00:05')).toBeTruthy();
  expect(around).toHaveBeenCalledTimes(1);
  jest.useRealTimers();
});

test('no start time yet: dashes', () => {
  render(<MatchClock startedAt={null}>{(time) => <Text>{time}</Text>}</MatchClock>);
  expect(screen.getByText('--:--')).toBeTruthy();
});
