jest.mock('@/services/aiConsent', () => ({ hasAiConsent: jest.fn() }));
jest.mock('@/services/labs/aiKeys', () => ({ getAiKey: jest.fn(), isLabsEnabled: jest.fn() }));
jest.mock('@/services/recording/native', () => ({ recordingSupported: jest.fn() }));

import { hasAiConsent } from '@/services/aiConsent';
import { getAiKey, isLabsEnabled } from '@/services/labs/aiKeys';
import { readRecordingGate, recordingGate } from '@/services/recording/gate';
import { recordingSupported } from '@/services/recording/native';

const all = { supported: true, accountMatch: true, aiEnabled: true, consent: true, anthropicKey: true, deepgramKey: true };

describe('recording gate', () => {
  it('opens only when everything holds', () => {
    expect(recordingGate(all)).toEqual({ ok: true });
  });

  it.each([
    ['supported', 'unsupported'],
    ['accountMatch', 'not_account_match'],
    ['aiEnabled', 'ai_off'],
    ['consent', 'no_consent'],
    ['anthropicKey', 'no_keys'],
    ['deepgramKey', 'no_keys'],
  ])('closed without %s', (field, reason) => {
    expect(recordingGate({ ...all, [field]: false })).toEqual({ ok: false, reason });
  });

  it('reads the real switches, consent and both keys', async () => {
    (isLabsEnabled as jest.Mock).mockResolvedValue(true);
    (hasAiConsent as jest.Mock).mockResolvedValue(true);
    (recordingSupported as jest.Mock).mockReturnValue(true);
    (getAiKey as jest.Mock).mockImplementation(async (p: string) => (p === 'anthropic' ? 'sk-ant-x' : null));
    expect(await readRecordingGate(true)).toEqual({ ok: false, reason: 'no_keys' });
    (getAiKey as jest.Mock).mockResolvedValue('k');
    expect(await readRecordingGate(true)).toEqual({ ok: true });
    (hasAiConsent as jest.Mock).mockResolvedValue(false);
    expect(await readRecordingGate(true)).toEqual({ ok: false, reason: 'no_consent' });
  });

  it('is closed on web / the 1.0.2 binary', async () => {
    (recordingSupported as jest.Mock).mockReturnValue(false);
    expect(await readRecordingGate(true)).toEqual({ ok: false, reason: 'unsupported' });
  });
});
