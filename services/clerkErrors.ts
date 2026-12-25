/** Clerk's errors as sentences for the player, and the "email me a code" request the sign-in screens share. */
import type { useSignIn } from '@clerk/clerk-expo';

export type SignInResource = NonNullable<ReturnType<typeof useSignIn>['signIn']>;

type ClerkErr = { code?: string; message?: string; errors?: { code?: string; message?: string; longMessage?: string }[] };
type Translate = (key: string, values?: Record<string, unknown>) => string;

const KNOWN_ERRORS: Record<string, string> = {
  form_identifier_exists: 'auth.errors.otherProvider',
  oauth_account_exists: 'auth.errors.otherProvider',
  external_account_exists: 'auth.errors.otherProvider',
  form_password_incorrect: 'auth.errors.wrongPassword',
  form_password_pwned: 'auth.errors.passwordPwned',
  form_password_length_too_short: 'auth.errors.passwordShort',
  form_password_not_strong_enough: 'auth.errors.passwordWeak',
  form_param_format_invalid: 'auth.errors.invalidEmail',
  form_code_incorrect: 'auth.errors.wrongCode',
  verification_expired: 'auth.errors.codeExpired',
  verification_failed: 'auth.errors.codeExpired',
  too_many_requests: 'auth.errors.tooMany',
  network_error: 'auth.errors.noSignal',
};

export function clerkErrorCode(e: unknown): string | undefined {
  const err = e as ClerkErr | undefined;
  const code = err?.errors?.[0]?.code ?? err?.code;
  if (code) return code;
  // React Native's own fetch failure, when Clerk lets it through.
  return /network request failed|failed to fetch|offline/i.test(err?.message ?? '') ? 'network_error' : undefined;
}

/**
 * User-facing message for a Clerk error (BR-AUTH-05). Known codes are
 * translated; anything else shows Clerk's own message instead of a generic
 * "something went wrong", so a new failure is visible instead of hidden.
 */
export function clerkErrorMessage(e: unknown, t: Translate): string {
  const code = clerkErrorCode(e);
  if (code && KNOWN_ERRORS[code]) return t(KNOWN_ERRORS[code]);
  const first = (e as ClerkErr)?.errors?.[0];
  if (__DEV__) console.warn('[auth] Clerk error', JSON.stringify((e as ClerkErr)?.errors ?? e));
  return first?.longMessage || first?.message || t('auth.errors.generic');
}

export type CodeRequest =
  | { kind: 'sent'; signIn: SignInResource }
  /** No account for this email. The screen says the same as for 'sent'. */
  | { kind: 'unknown' }
  /** The account exists but cannot do this: `providers` are the buttons it does sign in with. */
  | { kind: 'unavailable'; providers: string[] };

const PROVIDER_NAMES: Record<string, string> = { oauth_google: 'Google', oauth_apple: 'Apple' };

/** Starts a sign-in for `email` and has Clerk email a 6-digit code. Throws Clerk's error for anything else. */
export async function requestEmailCode(
  signIn: SignInResource,
  email: string,
  strategy: 'email_code' | 'reset_password_email_code',
): Promise<CodeRequest> {
  let started: SignInResource;
  try {
    started = await signIn.create({ identifier: email });
  } catch (e) {
    if (clerkErrorCode(e) === 'form_identifier_not_found') return { kind: 'unknown' };
    throw e;
  }
  // Clerk answers an offline request with an empty resource instead of an error.
  if (!started?.status) throw { code: 'network_error' };
  const factors = started.supportedFirstFactors ?? [];
  for (const factor of factors) {
    if (factor.strategy === strategy && 'emailAddressId' in factor) {
      await started.prepareFirstFactor({ strategy, emailAddressId: factor.emailAddressId });
      return { kind: 'sent', signIn: started };
    }
  }
  return {
    kind: 'unavailable',
    providers: factors.map((f) => PROVIDER_NAMES[f.strategy]).filter(Boolean),
  };
}

export function unavailableMessage(providers: string[], t: Translate): string {
  return providers.length
    ? t('auth.errors.useProvider', { provider: providers.join(' / ') })
    : t('auth.errors.codeUnavailable');
}

/** Whether the Clerk project has "Email verification code" sign-in switched on. Unreadable counts as off. */
export function emailCodeEnabled(clerk: unknown): boolean {
  const env = (clerk as { __unstable__environment?: { userSettings?: { attributes?: Record<string, { first_factors?: string[] }> } } })
    ?.__unstable__environment;
  return env?.userSettings?.attributes?.email_address?.first_factors?.includes('email_code') ?? false;
}
