/**
 * SCR-001 — Auth / Login screen.
 *
 * Gate screen shown to unauthenticated, non-guest users.
 * Supports: Email/Password, Google OAuth, Apple Sign In (iOS only),
 * a 6-digit code by email (when Clerk has it switched on), and "Forgot your password?".
 * Post-auth: bootstraps user_settings via GET /auth/session, then navigates to Home.
 *
 * Design: dark theme from the active skin — surface card, WUBRG accent.
 * BR-AUTH-01: Guest mode bypasses auth.
 * BR-AUTH-02: user_settings created on first login via bootstrap call.
 * BR-AUTH-05: Email already registered with another provider → inline error.
 *
 * PLAT-003 (EPIC-05)
 */
import { useClerk, useOAuth, useSignIn, useSignUp } from '@clerk/clerk-expo';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { StatsPreview } from '@/preview/StatsPreview';
import { CombatPreviewTemp, combatPreview } from '@/components/table/CombatPreviewTemp';
import { AuthProviderButton } from '@/components/auth/AuthProviderButton';
import { PasswordResetForm } from '@/components/auth/PasswordResetForm';
import { useGuest } from '@/contexts/GuestContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useResendWait } from '@/hooks/useResendWait';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import {
  clerkErrorCode,
  clerkErrorMessage,
  emailCodeEnabled,
  requestEmailCode,
  unavailableMessage,
  type SignInResource,
} from '@/services/clerkErrors';
import { PRIVACY_URL, TERMS_URL } from '@/services/legal/terms';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

// ─── Types ───────────────────────────────────────────────────────────────────

type LoadingProvider = 'email' | 'google' | 'apple' | 'emailCode' | 'code' | 'resend' | 'reset' | null;
type EmailMode = 'idle' | 'expanded' | 'reset';
/** Waiting for the 6-digit code Clerk emailed: to verify a new account, as a sign-in second step, or instead of a password. */
type CodeStep = 'signUp' | 'signIn' | 'emailCode' | null;
// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Clerk refuses this password at sign-in (leaked, or marked unsafe): only a new one gets in. */
const PASSWORD_MUST_CHANGE = ['form_password_pwned', 'form_password_compromised', 'form_password_untrusted'];

/** Calls GET /auth/session to bootstrap user_settings after successful auth (PLAT-002). */
async function bootstrapSession() {
  try {
    await fetch('/api/auth/session');
  } catch {
    // Non-fatal: user_settings will be created on next call
  }
}

// ─── Screen ──────────────────────────────────────────────────────────────────

// PREVIEW ONLY, never merged: /auth?combat=a|b shows the table at a combat moment (preview/README.md).
const COMBAT = combatPreview();
export default function AuthOrPreview() {
  return COMBAT === 'stats' ? <StatsPreview /> : COMBAT ? <CombatPreviewTemp /> : <AuthScreen />;
}

function AuthScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { enterGuestMode } = useGuest();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);

  const clerk = useClerk();
  const { signIn, setActive: setSignInActive, isLoaded: signInLoaded } = useSignIn();
  const { signUp, setActive: setSignUpActive, isLoaded: signUpLoaded } = useSignUp();
  const { startOAuthFlow: startGoogleFlow } = useOAuth({ strategy: 'oauth_google' });
  const { startOAuthFlow: startAppleFlow } = useOAuth({ strategy: 'oauth_apple' });

  const [loading, setLoading] = useState<LoadingProvider>(null);
  const [error, setError] = useState<string | null>(null);
  const [emailMode, setEmailMode] = useState<EmailMode>('idle');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [codeStep, setCodeStep] = useState<CodeStep>(null);
  const [code, setCode] = useState('');
  const [codeSentTo, setCodeSentTo] = useState('');
  const resendWait = useResendWait();
  /** The sign-in an emailed code belongs to; null when that email has no account. */
  const codeSignIn = useRef<SignInResource | null>(null);

  const anyLoading = loading !== null;

  function clearError() {
    if (error) setError(null);
  }

  // ─── Post-auth navigation ───────────────────────────────────────────────

  async function onAuthSuccess() {
    await bootstrapSession();
    router.replace('/(tabs)/');
  }

  // ─── Google OAuth ───────────────────────────────────────────────────────

  async function handleGoogle() {
    if (!signInLoaded) return;
    setLoading('google');
    setError(null);
    try {
      const { createdSessionId, setActive } = await startGoogleFlow();
      if (createdSessionId && setActive) {
        await setActive({ session: createdSessionId });
        await onAuthSuccess();
      }
    } catch (e: unknown) {
      setError(clerkErrorMessage(e, t));
    } finally {
      setLoading(null);
    }
  }

  // ─── Apple Sign In (iOS only) ───────────────────────────────────────────

  async function handleApple() {
    if (!signInLoaded) return;
    setLoading('apple');
    setError(null);
    try {
      const { createdSessionId, setActive } = await startAppleFlow();
      if (createdSessionId && setActive) {
        await setActive({ session: createdSessionId });
        await onAuthSuccess();
      }
    } catch (e: unknown) {
      setError(clerkErrorMessage(e, t));
    } finally {
      setLoading(null);
    }
  }

  // ─── Email / Password ───────────────────────────────────────────────────

  async function handleEmailSubmit() {
    if (!signInLoaded || !signUpLoaded) return;
    const identifier = email.trim();
    if (!identifier || !password.trim()) {
      setError(t('auth.emailAndPasswordRequired'));
      return;
    }
    setLoading('email');
    setError(null);

    // Try sign-in first; fall back to sign-up if identifier not found.
    try {
      const result = await signIn!.create({ identifier, password });
      await continueSignIn(result);
    } catch (e: unknown) {
      if (clerkErrorCode(e) === 'form_identifier_not_found') {
        try {
          const result = await signUp!.create({ emailAddress: identifier, password });
          await continueSignUp(result);
        } catch (e2: unknown) {
          setError(clerkErrorMessage(e2, t));
        }
      } else if (PASSWORD_MUST_CHANGE.includes(clerkErrorCode(e) ?? '')) {
        setError(t('auth.errors.passwordMustChange'));
      } else if (clerkErrorCode(e) === 'strategy_for_user_invalid') {
        setError(t('auth.errors.noPassword'));
      } else {
        setError(clerkErrorMessage(e, t));
      }
    } finally {
      setLoading(null);
    }
  }

  type SignUpResult = Awaited<ReturnType<NonNullable<typeof signUp>['create']>>;

  /** Finishes a sign-in, or asks for the emailed code when Clerk wants a second step. */
  async function continueSignIn(result: SignInResource, unsupported = 'auth.errors.unsupportedStep') {
    if (result.status === 'complete') {
      await setSignInActive!({ session: result.createdSessionId });
      await onAuthSuccess();
      return;
    }
    if (result.status === 'needs_second_factor') {
      const factor = result.supportedSecondFactors?.find((f) => f.strategy === 'email_code');
      if (factor && factor.strategy === 'email_code') {
        await signIn!.prepareSecondFactor({ strategy: 'email_code', emailAddressId: factor.emailAddressId });
        setCodeSentTo(factor.safeIdentifier || email.trim());
        setCode('');
        setCodeStep('signIn');
        resendWait.start();
        return;
      }
    }
    if (__DEV__) console.warn('[auth] sign-in stopped at', result.status, result.supportedSecondFactors);
    setError(t(unsupported));
  }

  /**
   * Finishes a sign-up. Clerk Production requires the email to be verified,
   * so create() returns 'missing_requirements' until the emailed code is
   * entered — this used to fall through silently (the "broken signup" bug).
   */
  async function continueSignUp(result: SignUpResult) {
    if (result.status === 'complete') {
      await setSignUpActive!({ session: result.createdSessionId });
      await onAuthSuccess();
      return;
    }
    const needsEmailCode =
      result.unverifiedFields.includes('email_address') && result.missingFields.length === 0;
    if (needsEmailCode) {
      await signUp!.prepareEmailAddressVerification({ strategy: 'email_code' });
      setCodeSentTo(email.trim());
      setCode('');
      setCodeStep('signUp');
      resendWait.start();
      return;
    }
    if (__DEV__) console.warn('[auth] sign-up missing', result.missingFields, result.unverifiedFields);
    setError(t('auth.errors.unsupportedStep'));
  }

  async function handleVerifyCode() {
    if (!codeStep) return;
    const value = code.trim();
    if (value.length < 6) {
      setError(t('auth.errors.enterCode'));
      return;
    }
    setLoading('code');
    setError(null);
    try {
      if (codeStep === 'signUp') {
        const result = await signUp!.attemptEmailAddressVerification({ code: value });
        if (result.status === 'complete') {
          await setSignUpActive!({ session: result.createdSessionId });
          await onAuthSuccess();
        } else {
          if (__DEV__) console.warn('[auth] sign-up after code', result.status, result.missingFields);
          setError(t('auth.errors.unsupportedStep'));
        }
      } else if (codeStep === 'emailCode') {
        if (!codeSignIn.current) {
          setError(t('auth.errors.wrongCode'));
          return;
        }
        await continueSignIn(await codeSignIn.current.attemptFirstFactor({ strategy: 'email_code', code: value }));
      } else {
        const result = await signIn!.attemptSecondFactor({ strategy: 'email_code', code: value });
        await continueSignIn(result);
      }
    } catch (e: unknown) {
      setError(clerkErrorMessage(e, t));
    } finally {
      setLoading(null);
    }
  }

  async function handleResendCode() {
    if (!codeStep) return;
    setLoading('resend');
    setError(null);
    try {
      if (codeStep === 'signUp') {
        await signUp!.prepareEmailAddressVerification({ strategy: 'email_code' });
      } else if (codeStep === 'emailCode') {
        const request = await requestEmailCode(signIn!, codeSentTo, 'email_code');
        codeSignIn.current = request.kind === 'sent' ? request.signIn : null;
      } else {
        await signIn!.prepareSecondFactor({ strategy: 'email_code' });
      }
      setCode('');
      resendWait.start();
    } catch (e: unknown) {
      setError(clerkErrorMessage(e, t));
    } finally {
      setLoading(null);
    }
  }

  function leaveCodeStep() {
    setCodeStep(null);
    setCode('');
    setError(null);
  }

  // ─── Email me a code (no password) ──────────────────────────────────────

  async function handleEmailCode() {
    if (!signInLoaded) return;
    const address = email.trim();
    if (!address) {
      setError(t('auth.enterEmailForCode'));
      return;
    }
    setLoading('emailCode');
    setError(null);
    try {
      const request = await requestEmailCode(signIn!, address, 'email_code');
      if (request.kind === 'unavailable') {
        setError(unavailableMessage(request.providers, t));
        return;
      }
      codeSignIn.current = request.kind === 'sent' ? request.signIn : null;
      setCodeSentTo(address);
      setCode('');
      setCodeStep('emailCode');
      resendWait.start();
    } catch (e: unknown) {
      setError(clerkErrorMessage(e, t));
    } finally {
      setLoading(null);
    }
  }

  // ─── Forgot your password ───────────────────────────────────────────────

  /** The new password is saved: sign in, or go on to the emailed second step. */
  async function handlePasswordReset(result: SignInResource) {
    setPassword('');
    try {
      await continueSignIn(result, 'auth.reset.secondStep');
    } catch (e: unknown) {
      setError(clerkErrorMessage(e, t));
    }
    setEmailMode('expanded');
  }

  // ─── Guest mode ─────────────────────────────────────────────────────────

  function handleGuest() {
    enterGuestMode();
    router.replace('/guest');
  }

  // ─── Render ─────────────────────────────────────────────────────────────

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior="padding"
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ── Header ── */}
        <View style={styles.header}>
          <Text style={styles.appName}>{t('auth.appName')}</Text>
          <Text style={styles.appSubtitle}>{t('auth.appSubtitle')}</Text>
        </View>

        {/* ── Auth card ── */}
        <View style={styles.card}>

          {/* Error banner */}
          {error !== null && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {/* R-K9 (1): notice directly above the buttons that create an account. The binding tap
              is the "Agree and continue" sheet every new account gets (components/legal/TermsGate). */}
          <Text style={styles.termsNote}>
            {t('legal.signUpBefore')}
            <Text style={styles.termsLink} accessibilityRole="link" onPress={() => void Linking.openURL(TERMS_URL)}>
              {t('legal.termsLink')}
            </Text>
            {t('legal.and')}
            <Text style={styles.termsLink} accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_URL)}>
              {t('legal.privacyLink')}
            </Text>
            {t('legal.signUpAfter')}
          </Text>

          {/* Google */}
          <AuthProviderButton
            label={t('auth.continueWithGoogle')}
            onPress={handleGoogle}
            loading={loading === 'google'}
            anyLoading={anyLoading}
          />

          {/* Apple — iOS only */}
          {Platform.OS === 'ios' && (
            <AuthProviderButton
              label={t('auth.continueWithApple')}
              onPress={handleApple}
              loading={loading === 'apple'}
              anyLoading={anyLoading}
            />
          )}

          {/* Email code (new-account verification or sign-in second step) */}
          {codeStep !== null ? (
            <View style={styles.emailForm}>
              <Text style={styles.codeHint}>
                {t(codeStep === 'emailCode' ? 'auth.codeSentMaybe' : 'auth.codeSent', { email: codeSentTo })}
              </Text>
              <TextInput
                style={[styles.input, styles.codeInput]}
                placeholder="123456"
                accessibilityLabel={t('auth.codeLabel')}
                placeholderTextColor={theme.colors.text.muted}
                value={code}
                onChangeText={(v) => { setCode(v.replace(/[^0-9]/g, '').slice(0, 6)); clearError(); }}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                editable={!anyLoading}
                onSubmitEditing={handleVerifyCode}
              />
              <AuthProviderButton
                label={t('auth.verifyCode')}
                onPress={handleVerifyCode}
                loading={loading === 'code'}
                anyLoading={anyLoading}
                variant="primary"
              />
              <View style={styles.codeLinks}>
                <TouchableOpacity
                  onPress={handleResendCode}
                  disabled={anyLoading || resendWait.left > 0}
                  style={[styles.linkRow, (anyLoading || resendWait.left > 0) && styles.dimmed]}
                  accessibilityRole="button"
                >
                  <Text style={styles.linkText}>
                    {resendWait.left > 0 ? t('auth.resendIn', { seconds: resendWait.left }) : t('auth.resendCode')}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={leaveCodeStep}
                  disabled={anyLoading}
                  style={[styles.linkRow, anyLoading && styles.dimmed]}
                  accessibilityRole="button"
                >
                  <Text style={styles.linkText}>{t('auth.useDifferentEmail')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : emailMode === 'reset' ? (
            <PasswordResetForm
              initialEmail={email}
              disabled={anyLoading}
              onBusy={(busy) => setLoading(busy ? 'reset' : null)}
              onReset={handlePasswordReset}
              onBack={(typed) => { setEmail(typed); setEmailMode('expanded'); clearError(); }}
            />
          ) : emailMode === 'idle' ? (
            <AuthProviderButton
              label={t('auth.continueWithEmail')}
              onPress={() => { setEmailMode('expanded'); clearError(); }}
              loading={false}
              anyLoading={anyLoading}
            />
          ) : (
            <View style={styles.emailForm}>
              <TextInput
                style={styles.input}
                placeholder={t('auth.emailLabel')}
                placeholderTextColor={theme.colors.text.muted}
                value={email}
                onChangeText={(v) => { setEmail(v); clearError(); }}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                editable={!anyLoading}
              />
              <TextInput
                style={styles.input}
                placeholder={t('auth.passwordPlaceholder')}
                placeholderTextColor={theme.colors.text.muted}
                value={password}
                onChangeText={(v) => { setPassword(v); clearError(); }}
                secureTextEntry
                autoComplete="password"
                editable={!anyLoading}
              />
              <AuthProviderButton
                label={t('auth.signInOrCreate')}
                onPress={handleEmailSubmit}
                loading={loading === 'email'}
                anyLoading={anyLoading}
                variant="primary"
              />
              <TouchableOpacity
                onPress={() => { setEmailMode('reset'); clearError(); }}
                disabled={anyLoading}
                style={[styles.linkRow, anyLoading && styles.dimmed]}
                accessibilityRole="button"
              >
                <Text style={styles.linkText}>{t('auth.reset.link')}</Text>
              </TouchableOpacity>
              {emailCodeEnabled(clerk) && (
                <TouchableOpacity
                  onPress={handleEmailCode}
                  disabled={anyLoading}
                  style={[styles.linkRow, anyLoading && styles.dimmed]}
                  accessibilityRole="button"
                >
                  <Text style={styles.linkText}>{t('auth.emailMeCode')}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Divider */}
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerLabel}>{t('common.or')}</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Guest CTA */}
          <TouchableOpacity
            onPress={handleGuest}
            disabled={anyLoading}
            style={[styles.guestButton, anyLoading && styles.dimmed]}
            activeOpacity={0.7}
          >
            <Text style={styles.guestLabel}>{t('auth.continueWithoutAccount')}</Text>
          </TouchableOpacity>

        </View>

        {/* Footer note */}
        <Text style={styles.footerNote}>{t('auth.guestNote')}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const createStyles = (t: AppTheme) => ({
  root: {
    flex: 1 as const,
    backgroundColor: t.colors.background.primary,
  },
  scroll: {
    flexGrow: 1 as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[6],
    paddingVertical: spacing[12],
  },
  header: {
    alignItems: 'center' as const,
    marginBottom: spacing[8],
  },
  appName: {
    fontSize: t.typography.size['heading-xl'],
    fontWeight: t.typography.weight.bold,
    color: t.colors.text.primary,
    letterSpacing: t.typography.letterSpacing.wide,
    textTransform: 'uppercase' as const,
  },
  appSubtitle: {
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.regular,
    color: t.colors.text.secondary,
    letterSpacing: t.typography.letterSpacing.wider,
    marginTop: spacing[1],
    textTransform: 'uppercase' as const,
  },
  card: {
    width: '100%' as const,
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.xl,
    padding: spacing[6],
    gap: spacing[3],
    borderWidth: 1,
    borderColor: t.colors.border.subtle,
  },
  errorBanner: {
    backgroundColor: 'rgba(211,32,42,0.15)',
    borderRadius: t.radius.sm,
    padding: spacing[3],
    borderWidth: 1,
    borderColor: 'rgba(211,32,42,0.4)',
  },
  errorText: {
    color: '#E57373',
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.medium,
    textAlign: 'center' as const,
  },
  emailForm: {
    gap: spacing[2],
  },
  input: {
    height: 48,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    backgroundColor: t.colors.background.elevated,
    paddingHorizontal: spacing[4],
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-lg'],
  },
  codeHint: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    textAlign: 'center' as const,
  },
  codeInput: {
    textAlign: 'center' as const,
    letterSpacing: 8,
    fontSize: t.typography.size['heading-md'],
  },
  codeLinks: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    justifyContent: 'space-between' as const,
  },
  linkRow: {
    minHeight: 44,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  linkText: {
    color: t.colors.text.link,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.medium,
  },
  divider: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[2],
    marginVertical: spacing[1],
  },
  dividerLine: {
    flex: 1 as const,
    height: 1,
    backgroundColor: t.colors.border.subtle,
  },
  dividerLabel: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.caption,
    textTransform: 'uppercase' as const,
    letterSpacing: t.typography.letterSpacing.wide,
  },
  guestButton: {
    height: 44,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  guestLabel: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.medium,
  },
  dimmed: {
    opacity: 0.38,
  },
  termsNote: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    textAlign: 'center' as const,
    marginBottom: spacing[3],
  },
  termsLink: { color: '#4ea1ff', textDecorationLine: 'underline' as const },
  footerNote: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.caption,
    textAlign: 'center' as const,
    marginTop: spacing[6],
  },
});
