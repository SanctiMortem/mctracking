/**
 * What a phone can bear, in milliseconds on the computer this is measured on (docs/ENGINE_STABILITY.md says how the
 * factor was found): a phone is taken to be four times slower. The engine's code run without its just-in-time compiler,
 * as a phone's Hermes runs it, takes 1 to 4 times as long here (`speed-bench.ts --jitless`).
 */
export const PHONE_FACTOR = 4;
/** The computer's opponent thinking: two seconds on a phone. */
export const DECISION_MS = 2000 / PHONE_FACTOR;
/** One step of the engine: two seconds on a phone, which is where a long pile of triggers stops by itself (BUDGET.pauseClock). */
export const ENGINE_MS = 2000 / PHONE_FACTOR;
