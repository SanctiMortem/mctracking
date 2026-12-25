/**
 * "Forgot your password?" — email, then the emailed code with a new password.
 *
 * Clerk checks the code first (status `needs_new_password`) and takes the password in a second
 * call, so a weak or leaked password can be retyped without asking for another code.
 * An unknown email moves on to the code step like any other: the screen never says whether an
 * account exists.
 */
import { useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSignIn } from '@clerk/clerk-expo';
import { useTranslation } from 'react-i18next';

import { AuthProviderButton } from '@/components/auth/AuthProviderButton';
import { useTheme } from '@/contexts/ThemeContext';
import { useResendWait } from '@/hooks/useResendWait';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import {
  clerkErrorCode,
  clerkErrorMessage,
  requestEmailCode,
  unavailableMessage,
  type SignInResource,
} from '@/services/clerkErrors';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

interface PasswordResetFormProps {
  initialEmail: string;
  /** True while another button of the screen is working. */
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  /** The new password is saved: finish the sign-in (it may still need a second step). */
  onReset: (result: SignInResource) => Promise<void>;
  onBack: (email: string) => void;
}

export function PasswordResetForm({ initialEmail, disabled, onBusy, onReset, onBack }: PasswordResetFormProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { signIn, isLoaded } = useSignIn();
  const wait = useResendWait();

  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(initialEmail.trim());
  const [code, setCode] = useState('');
  const [codeAccepted, setCodeAccepted] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<'send' | 'resend' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The sign-in the code belongs to; null when the email has no account. */
  const attempt = useRef<SignInResource | null>(null);

  const locked = disabled || busy !== null;

  async function run(kind: 'send' | 'resend' | 'save', work: () => Promise<void>) {
    if (locked) return;
    setBusy(kind);
    onBusy(true);
    setError(null);
    try {
      await work();
    } catch (e: unknown) {
      setError(clerkErrorMessage(e, t));
    } finally {
      setBusy(null);
      onBusy(false);
    }
  }

  function send(kind: 'send' | 'resend') {
    if (!isLoaded || !signIn) return;
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError(t('auth.errors.invalidEmail'));
      return;
    }
    void run(kind, async () => {
      const request = await requestEmailCode(signIn, address, 'reset_password_email_code');
      if (request.kind === 'unavailable') {
        setError(unavailableMessage(request.providers, t));
        return;
      }
      attempt.current = request.kind === 'sent' ? request.signIn : null;
      setCode('');
      setStep('code');
      wait.start();
    });
  }

  function save() {
    if (!codeAccepted && code.length < 6) {
      setError(t('auth.errors.enterCode'));
      return;
    }
    if (password.length < 8) {
      setError(t('auth.errors.passwordShort'));
      return;
    }
    void run('save', async () => {
      const current = attempt.current;
      if (!current) {
        setError(t('auth.errors.wrongCode'));
        return;
      }
      if (!codeAccepted) {
        try {
          const checked = await current.attemptFirstFactor({ strategy: 'reset_password_email_code', code });
          if (checked.status !== 'needs_new_password') {
            setError(t('auth.errors.wrongCode'));
            return;
          }
        } catch (e: unknown) {
          // The signal dropped after Clerk had accepted the code: go on to the password.
          if (clerkErrorCode(e) !== 'verification_already_verified') throw e;
        }
        setCodeAccepted(true);
      }
      const result = await current.resetPassword({ password });
      if (result.status === 'needs_new_password') {
        setError(t('auth.errors.passwordWeak'));
        return;
      }
      await onReset(result);
    });
  }

  function changeEmail() {
    attempt.current = null;
    setStep('email');
    setCode('');
    setCodeAccepted(false);
    setError(null);
  }

  const link = (label: string, onPress: () => void, off = false) => (
    <Pressable
      onPress={onPress}
      disabled={locked || off}
      style={[styles.link, (locked || off) && styles.dimmed]}
      accessibilityRole="button"
      accessibilityState={{ disabled: locked || off }}
    >
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.form}>
      <Text style={styles.title} accessibilityRole="header">{t('auth.reset.title')}</Text>
      {step === 'email' ? (
        <>
          <Text style={styles.hint}>{t('auth.reset.emailHint')}</Text>
          <TextInput
            style={styles.input}
            placeholder={t('auth.emailLabel')}
            accessibilityLabel={t('auth.emailLabel')}
            placeholderTextColor={theme.colors.text.muted}
            value={email}
            onChangeText={(v) => { setEmail(v); setError(null); }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            editable={!locked}
            onSubmitEditing={() => send('send')}
          />
        </>
      ) : (
        <>
          <Text style={styles.hint}>
            {codeAccepted ? t('auth.reset.codeAccepted') : t('auth.codeSentMaybe', { email: email.trim() })}
          </Text>
          {!codeAccepted && (
            <TextInput
              style={[styles.input, styles.codeInput]}
              placeholder="123456"
              accessibilityLabel={t('auth.codeLabel')}
              placeholderTextColor={theme.colors.text.muted}
              value={code}
              onChangeText={(v) => { setCode(v.replace(/[^0-9]/g, '').slice(0, 6)); setError(null); }}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              autoFocus
              editable={!locked}
            />
          )}
          <TextInput
            style={styles.input}
            placeholder={t('auth.reset.newPassword')}
            accessibilityLabel={t('auth.reset.newPassword')}
            placeholderTextColor={theme.colors.text.muted}
            value={password}
            onChangeText={(v) => { setPassword(v); setError(null); }}
            secureTextEntry={!showPassword}
            textContentType="newPassword"
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!locked}
            onSubmitEditing={save}
          />
          {link(t(showPassword ? 'auth.reset.hidePassword' : 'auth.reset.showPassword'), () => setShowPassword((s) => !s))}
        </>
      )}

      {error !== null && (
        <Text style={styles.error} accessibilityLiveRegion="polite" accessibilityRole="alert">{error}</Text>
      )}

      <AuthProviderButton
        label={t(step === 'email' ? 'auth.reset.sendCode' : 'auth.reset.save')}
        onPress={step === 'email' ? () => send('send') : save}
        loading={busy === 'send' || busy === 'save'}
        anyLoading={locked}
        variant="primary"
      />

      {step === 'code' && !codeAccepted && (
        <View style={styles.links}>
          {link(
            wait.left > 0 ? t('auth.resendIn', { seconds: wait.left }) : t('auth.resendCode'),
            () => send('resend'),
            wait.left > 0,
          )}
          {link(t('auth.useDifferentEmail'), changeEmail)}
        </View>
      )}
      {link(t('auth.reset.back'), () => onBack(email.trim()))}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  form: { gap: spacing[2] },
  title: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['heading-md'],
    textAlign: 'center' as const,
  },
  hint: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    textAlign: 'center' as const,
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
  codeInput: {
    textAlign: 'center' as const,
    letterSpacing: 8,
    fontSize: t.typography.size['heading-md'],
  },
  error: {
    color: t.colors.status.error,
    fontSize: t.typography.size['body-sm'],
    textAlign: 'center' as const,
  },
  links: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, justifyContent: 'space-between' as const },
  link: {
    minHeight: 44,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingHorizontal: spacing[1],
  },
  linkText: {
    color: t.colors.text.link,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.medium,
  },
  dimmed: { opacity: 0.38 },
});
