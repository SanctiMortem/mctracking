/** R-A8: large notice for 5 seconds when a recording starts, once per recording. */
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
let mockSnap: Record<string, unknown> = { phase: 'idle', matchId: null, recordingId: null };
jest.mock('@/hooks/useRecorder', () => ({ useRecorder: () => mockSnap }));
import { act, render } from '@testing-library/react-native';

import { RecordingStartBanner, START_BANNER_MS } from '@/components/recording/RecordingStartBanner';

describe('RecordingStartBanner', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  it('shows for 5 seconds on a new recording, not on resume', () => {
    const r = render(<RecordingStartBanner matchId="m1" />);
    expect(r.queryByText(/recording\.banner/)).toBeNull();
    mockSnap = { phase: 'recording', matchId: 'm1', recordingId: 'r1' };
    r.rerender(<RecordingStartBanner matchId="m1" />);
    expect(r.getByText(/recording\.banner/)).toBeTruthy();
    act(() => jest.advanceTimersByTime(START_BANNER_MS + 10));
    expect(r.queryByText(/recording\.banner/)).toBeNull();
    mockSnap = { phase: 'paused', matchId: 'm1', recordingId: 'r1' };
    r.rerender(<RecordingStartBanner matchId="m1" />);
    mockSnap = { phase: 'recording', matchId: 'm1', recordingId: 'r1' };
    r.rerender(<RecordingStartBanner matchId="m1" />);
    expect(r.queryByText(/recording\.banner/)).toBeNull();
  });
  it('ignores another match', () => {
    mockSnap = { phase: 'recording', matchId: 'm2', recordingId: 'r9' };
    const r = render(<RecordingStartBanner matchId="m1" />);
    expect(r.queryByText(/recording\.banner/)).toBeNull();
  });
});
