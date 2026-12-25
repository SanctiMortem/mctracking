/** Sign-in screen: "Forgot your password?" and "Email me a code", against a fake Clerk. */
const mockEn = require('../../../locales/en.json');
jest.mock('react-i18next', () => {
  const t = (k: string, v: Record<string, unknown> = {}) => {
    const s = k.split('.').reduce((o: any, p) => o?.[p], mockEn);
    return typeof s === 'string' ? s.replace(/\{\{(\w+)\}\}/g, (_, n) => String(v[n])) : k;
  };
  return { useTranslation: () => ({ t }) };
});
const mockSignIn: Record<string, any> = {};
const mockSignUp = { create: jest.fn() };
const mockSetActive = jest.fn(async () => {});
let mockFirstFactors: string[] = ['email_code'];
jest.mock('@clerk/clerk-expo', () => ({
  useClerk: () => ({ __unstable__environment: { userSettings: { attributes: { email_address: { first_factors: mockFirstFactors } } } } }),
  useSignIn: () => ({ signIn: mockSignIn, setActive: mockSetActive, isLoaded: true }),
  useSignUp: () => ({ signUp: mockSignUp, setActive: mockSetActive, isLoaded: true }),
  useOAuth: () => ({ startOAuthFlow: jest.fn() }),
}));
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock('@/contexts/GuestContext', () => ({ useGuest: () => ({ enterGuestMode: jest.fn() }) }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import AuthScreen from '@/app/auth';

const clerkError = (code: string) => ({ errors: [{ code, message: code }] });
const resetFactor = { strategy: 'reset_password_email_code', emailAddressId: 'e1', safeIdentifier: 'a@b.co' };
const press = async (label: string | RegExp) => act(async () => { fireEvent.press(screen.getByText(label)); });
const type = (field: string, value: string) => fireEvent.changeText(screen.getByPlaceholderText(field), value);
const NEW = 'New password (8 or more characters)';

beforeEach(() => {
  jest.clearAllMocks();
  mockFirstFactors = ['email_code'];
  (globalThis as any).fetch = jest.fn(async () => ({}));
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  Object.assign(mockSignIn, {
    status: 'needs_first_factor',
    supportedFirstFactors: [{ strategy: 'password' }, resetFactor],
    create: jest.fn(async () => mockSignIn),
    prepareFirstFactor: jest.fn(async () => mockSignIn),
    attemptFirstFactor: jest.fn(async () => ({ status: 'needs_new_password' })),
    resetPassword: jest.fn(async () => ({ status: 'complete', createdSessionId: 's1' })),
    prepareSecondFactor: jest.fn(async () => mockSignIn),
  });
});
afterEach(() => jest.useRealTimers());

async function openEmailForm(email = 'a@b.co') {
  render(<AuthScreen />);
  await press('Continue with Email');
  type('Email', email);
}
async function toCodeStep(email?: string) {
  await openEmailForm(email);
  await press('Forgot your password?');
  await press('Email me the code');
}
async function save(code: string | null, password: string) {
  if (code !== null) type('123456', code);
  type(NEW, password);
  await press('Save and sign in');
}

describe('forgot your password', () => {
  it('prefilled email, code and new password sign the person in', async () => {
    await toCodeStep();
    expect(mockSignIn.create).toHaveBeenCalledWith({ identifier: 'a@b.co' });
    expect(mockSignIn.prepareFirstFactor).toHaveBeenCalledWith({ strategy: 'reset_password_email_code', emailAddressId: 'e1' });
    expect(screen.getByPlaceholderText('123456').props).toMatchObject({ textContentType: 'oneTimeCode', autoComplete: 'one-time-code' });
    await save('123456', 'longenough1');
    expect(mockSignIn.attemptFirstFactor).toHaveBeenCalledWith({ strategy: 'reset_password_email_code', code: '123456' });
    expect(mockSignIn.resetPassword).toHaveBeenCalledWith({ password: 'longenough1' });
    expect(mockSetActive).toHaveBeenCalledWith({ session: 's1' });
    expect(mockReplace).toHaveBeenCalledWith('/(tabs)/');
  });

  it.each([['form_code_incorrect', /isn't right/], ['verification_expired', /code expired/]])('%s: says so, saves nothing', async (code, text) => {
    mockSignIn.attemptFirstFactor.mockRejectedValueOnce(clerkError(code));
    await toCodeStep();
    await save('000000', 'longenough1');
    expect(screen.getByText(text)).toBeTruthy();
    expect(mockSignIn.resetPassword).not.toHaveBeenCalled();
  });

  it('a leaked password is retyped without a new code', async () => {
    mockSignIn.resetPassword.mockRejectedValueOnce(clerkError('form_password_pwned'));
    await toCodeStep();
    await save('123456', 'password1');
    expect(screen.getByText(/data breach/)).toBeTruthy();
    expect(screen.queryByPlaceholderText('123456')).toBeNull();
    await save(null, 'much-better-one');
    expect(mockSignIn.attemptFirstFactor).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith('/(tabs)/');
  });

  it('an unknown email reads exactly like a known one', async () => {
    await toCodeStep('a@b.co');
    const known = screen.getByText(/If a@b.co has an account/).props.children;
    screen.unmount();
    mockSignIn.create.mockRejectedValueOnce(clerkError('form_identifier_not_found'));
    await toCodeStep('a@b.co');
    expect(screen.getByText(/If a@b.co has an account/).props.children).toBe(known);
    await save('123456', 'longenough1');
    expect(screen.getByText(/That code isn't right/)).toBeTruthy();
    expect(mockSignIn.attemptFirstFactor).not.toHaveBeenCalled();
  });

  it('a Google-only account is sent to the Google button', async () => {
    mockSignIn.supportedFirstFactors = [{ strategy: 'oauth_google' }];
    await toCodeStep();
    expect(screen.getByText(/signs in with Google\./)).toBeTruthy();
    expect(mockSignIn.prepareFirstFactor).not.toHaveBeenCalled();
  });

  it('no signal: says so and stays on the email', async () => {
    mockSignIn.create.mockRejectedValueOnce(new TypeError('Network request failed'));
    await toCodeStep();
    expect(screen.getByText(/No connection/)).toBeTruthy();
    expect(screen.getByText('Email me the code')).toBeTruthy();
  });

  it('second step: asks for the emailed code, or explains when the app cannot do it', async () => {
    mockSignIn.resetPassword.mockResolvedValueOnce({
      status: 'needs_second_factor',
      supportedSecondFactors: [{ strategy: 'email_code', emailAddressId: 'e1', safeIdentifier: 'a@b.co' }],
    });
    await toCodeStep();
    await save('123456', 'longenough1');
    expect(mockSignIn.prepareSecondFactor).toHaveBeenCalled();
    expect(screen.getByText('Verify')).toBeTruthy();
    screen.unmount();

    mockSignIn.resetPassword.mockResolvedValueOnce({ status: 'needs_second_factor', supportedSecondFactors: [{ strategy: 'totp' }] });
    await toCodeStep();
    await save('123456', 'longenough1');
    expect(screen.getByText(/new password is saved, but/)).toBeTruthy();
  });

  it('resend waits 30 seconds', async () => {
    jest.useFakeTimers();
    await toCodeStep();
    await press('Resend in 30 s');
    expect(mockSignIn.create).toHaveBeenCalledTimes(1);
    await act(async () => { jest.advanceTimersByTime(31_000); });
    await press('Resend code');
    expect(mockSignIn.create).toHaveBeenCalledTimes(2);
  });
});

describe('email me a code', () => {
  it('replaces the magic link and signs in with the code', async () => {
    mockSignIn.supportedFirstFactors = [{ strategy: 'email_code', emailAddressId: 'e1' }];
    mockSignIn.attemptFirstFactor.mockResolvedValueOnce({ status: 'complete', createdSessionId: 's2' });
    await openEmailForm();
    expect(screen.queryByText(/magic/i)).toBeNull();
    await press('Email me a code instead');
    type('123456', '654321');
    await press('Verify');
    expect(mockSignIn.attemptFirstFactor).toHaveBeenCalledWith({ strategy: 'email_code', code: '654321' });
    expect(mockSetActive).toHaveBeenCalledWith({ session: 's2' });
  });

  it('is not offered when the Clerk project has it off', async () => {
    mockFirstFactors = ['email_link'];
    await openEmailForm();
    expect(screen.queryByText('Email me a code instead')).toBeNull();
    expect(screen.getByText('Forgot your password?')).toBeTruthy();
  });
});

describe('what worked before', () => {
  it('password sign-in, and sign-up with the emailed code for a new address', async () => {
    mockSignIn.create.mockResolvedValueOnce({ status: 'complete', createdSessionId: 's3' });
    await openEmailForm();
    type('Password', 'longenough1');
    await press('Sign in / Create account');
    expect(mockSetActive).toHaveBeenCalledWith({ session: 's3' });
    screen.unmount();

    mockSignIn.create.mockRejectedValueOnce(clerkError('form_identifier_not_found'));
    const signUp = mockSignUp as any;
    signUp.create.mockResolvedValueOnce({ status: 'missing_requirements', unverifiedFields: ['email_address'], missingFields: [] });
    signUp.prepareEmailAddressVerification = jest.fn();
    signUp.attemptEmailAddressVerification = jest.fn(async () => ({ status: 'complete', createdSessionId: 's4' }));
    await openEmailForm();
    type('Password', 'longenough1');
    await press('Sign in / Create account');
    type('123456', '111111');
    await press('Verify');
    expect(mockSetActive).toHaveBeenCalledWith({ session: 's4' });
  });
});
