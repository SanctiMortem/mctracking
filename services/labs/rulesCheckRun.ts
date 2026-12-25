/** Runs the rules check (services/labs/rulesCheck.ts) on this phone: the user's Claude key and our lookup route. */
import type { NarrationRulesDebate, RulesRuling } from '@/db/schema';
import { hasAiConsent } from '@/services/aiConsent';
import { apiFetch } from '@/services/api';
import { getAiKey } from '@/services/labs/aiKeys';
import { type CheckInput, checkDebates } from '@/services/labs/rulesCheck';
import { type AnthropicMessage, type ReportFailure, callClaude } from '@/services/labs/statsReport';
import type { ReportLanguage } from '@/services/labs/statsReportPrompt';
import type { LookupResult } from '@/services/rulesCheck/types';

export type RulesCheckFailure = ReportFailure | 'rules_unavailable';
export type RulesCheckOutcome = { ok: true; rulings: RulesRuling[] } | { ok: false; reason: RulesCheckFailure };

class Failure extends Error {
  constructor(readonly reason: RulesCheckFailure) {
    super(reason);
  }
}

export async function runRulesCheck(
  debates: NarrationRulesDebate[],
  context: Omit<CheckInput, 'debates' | 'language'>,
  language: ReportLanguage,
  getToken: () => Promise<string | null | undefined>,
): Promise<RulesCheckOutcome> {
  if (!(await hasAiConsent())) return { ok: false, reason: 'no_consent' };
  const key = await getAiKey('anthropic');
  if (!key) return { ok: false, reason: 'no_key' };
  try {
    const rulings = await checkDebates(
      { ...context, debates, language },
      {
        ask: async (req) => {
          const res = await callClaude(key, req);
          if (res.status === 401 || res.status === 403) throw new Failure('key_rejected');
          if (res.status === 429) throw new Failure('rate_limited');
          if (!res.ok) throw new Failure(res.status >= 500 ? 'network' : 'bad_answer');
          const m = (await res.json()) as AnthropicMessage;
          if (m.stop_reason === 'refusal') throw new Failure('declined');
          if (m.stop_reason === 'max_tokens') throw new Failure('bad_answer');
          return m.content?.find((b) => b.type === 'text')?.text ?? '';
        },
        lookup: async (items, table) => {
          try {
            const token = (await getToken()) ?? undefined;
            return (await apiFetch<{ data: LookupResult }>('/api/rules/lookup', 'POST', { items, ...table }, token)).data;
          } catch {
            throw new Failure('rules_unavailable');
          }
        },
      },
    );
    return rulings ? { ok: true, rulings } : { ok: false, reason: 'bad_answer' };
  } catch (e) {
    return { ok: false, reason: e instanceof Failure ? e.reason : 'network' };
  }
}
