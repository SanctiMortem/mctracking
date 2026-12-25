/**
 * LABS — one Claude call from this phone with the user's own key: consent, key, every way it can
 * fail in one place. Returns the model's JSON text, still to be parsed by the caller.
 */
import { hasAiConsent } from '@/services/aiConsent';
import { getAiKey } from '@/services/labs/aiKeys';
import { type AnthropicMessage, type ClaudeRequest, type ReportFailure, callClaude } from '@/services/labs/statsReport';

export type AskOutcome = { ok: true; text: string } | { ok: false; reason: ReportFailure };

export async function askClaude(req: ClaudeRequest): Promise<AskOutcome> {
  if (!(await hasAiConsent())) return { ok: false, reason: 'no_consent' };
  const key = await getAiKey('anthropic');
  if (!key) return { ok: false, reason: 'no_key' };
  let res: Response;
  try {
    res = await callClaude(key, req);
  } catch {
    return { ok: false, reason: 'network' };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, reason: 'key_rejected' };
  if (res.status === 429) return { ok: false, reason: 'rate_limited' };
  if (!res.ok) return { ok: false, reason: res.status >= 500 ? 'network' : 'bad_answer' };
  let message: AnthropicMessage;
  try {
    message = (await res.json()) as AnthropicMessage;
  } catch {
    return { ok: false, reason: 'bad_answer' };
  }
  if (message.stop_reason === 'refusal') return { ok: false, reason: 'declined' };
  if (message.stop_reason === 'max_tokens') return { ok: false, reason: 'cut_off' };
  const text = message.content?.find((b) => b.type === 'text')?.text;
  return text ? { ok: true, text } : { ok: false, reason: 'bad_answer' };
}
