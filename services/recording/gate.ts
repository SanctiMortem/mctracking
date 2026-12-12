/**
 * M2 — may this phone offer "Record" in this match? (R-O3, KEY-001, Gabo's decisions)
 *
 * All of these must hold: the phone can record at all (native 1.1.0 build, not web), the match is an
 * account match, "AI features" is on, the AI features consent was given (`ensureAiConsent`), and
 * both the Claude and the Deepgram keys are connected. The keys are tested again right before the
 * recording starts (app/match/[id]/record.tsx), so "connected" is checked, not assumed.
 */
import { hasAiConsent } from '@/services/aiConsent';
import { getAiKey, isLabsEnabled } from '@/services/labs/aiKeys';
import { recordingSupported } from '@/services/recording/native';

export type GateReason = 'unsupported' | 'not_account_match' | 'ai_off' | 'no_consent' | 'no_keys';

export interface GateInput {
  supported: boolean;
  accountMatch: boolean;
  aiEnabled: boolean;
  consent: boolean;
  anthropicKey: boolean;
  deepgramKey: boolean;
}

/** Pure. The first reason that blocks, in the order the user would fix them. */
export function recordingGate(i: GateInput): { ok: true } | { ok: false; reason: GateReason } {
  if (!i.supported) return { ok: false, reason: 'unsupported' };
  if (!i.accountMatch) return { ok: false, reason: 'not_account_match' };
  if (!i.aiEnabled) return { ok: false, reason: 'ai_off' };
  if (!i.consent) return { ok: false, reason: 'no_consent' };
  if (!i.anthropicKey || !i.deepgramKey) return { ok: false, reason: 'no_keys' };
  return { ok: true };
}

export async function readRecordingGate(accountMatch: boolean) {
  const [aiEnabled, consent, anthropic, deepgram] = await Promise.all([
    isLabsEnabled(),
    hasAiConsent(),
    getAiKey('anthropic'),
    getAiKey('deepgram'),
  ]);
  return recordingGate({
    supported: recordingSupported(),
    accountMatch,
    aiEnabled,
    consent,
    anthropicKey: !!anthropic,
    deepgramKey: !!deepgram,
  });
}
