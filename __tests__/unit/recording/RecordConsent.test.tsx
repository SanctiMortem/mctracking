/** R-C4 / R-C7: one unticked box; Start recording works only once ticked; no read-aloud step. */
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const mockAudio = {
  getRecordingPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestNotificationPermissionsAsync: jest.fn(async () => ({ granted: true })),
};
jest.mock('@/services/recording/native', () => ({ audioModule: () => mockAudio }));
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import { RecordConsent } from '@/components/recording/RecordConsent';

describe('RecordConsent', () => {
  it('starts only after the box is ticked, then reports the tick time', async () => {
    const onConsented = jest.fn();
    const r = render(<RecordConsent onConsented={onConsented} onCancel={() => {}} />);
    expect(r.getByText('recording.consentTitle')).toBeTruthy();
    expect(r.getByText('recording.consentBox')).toBeTruthy();
    const box = r.getByRole('checkbox');
    expect(box.props.accessibilityState).toEqual({ checked: false });
    fireEvent.press(r.getByText('recording.consentStart'));
    await act(async () => {});
    expect(onConsented).not.toHaveBeenCalled();
    fireEvent.press(box);
    const before = Date.now();
    fireEvent.press(r.getByText('recording.consentStart'));
    await waitFor(() => expect(onConsented).toHaveBeenCalledTimes(1));
    expect(onConsented.mock.calls[0][0]).toBeGreaterThanOrEqual(before);
  });

  it('first time: the one-button microphone screen before the system prompt', async () => {
    mockAudio.getRecordingPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: true });
    mockAudio.requestRecordingPermissionsAsync.mockClear();
    const onConsented = jest.fn();
    const r = render(<RecordConsent onConsented={onConsented} onCancel={() => {}} />);
    fireEvent.press(r.getByRole('checkbox'));
    fireEvent.press(r.getByText('recording.consentStart'));
    await waitFor(() => expect(r.getByText('recording.micTitle')).toBeTruthy());
    expect(mockAudio.requestRecordingPermissionsAsync).not.toHaveBeenCalled();
    fireEvent.press(r.getByText('recording.micContinue'));
    await waitFor(() => expect(onConsented).toHaveBeenCalled());
  });

  it('Cancel records nothing', () => {
    const onCancel = jest.fn();
    const onConsented = jest.fn();
    const r = render(<RecordConsent onConsented={onConsented} onCancel={onCancel} />);
    fireEvent.press(r.getByText('recording.consentCancel'));
    expect(onCancel).toHaveBeenCalled();
    expect(onConsented).not.toHaveBeenCalled();
  });
});
