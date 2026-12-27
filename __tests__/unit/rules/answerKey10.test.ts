/**
 * The engine's answer key (docs/ENGINE_ANSWER_KEY.md): every interaction judged in the audit rounds, played on the engine as it is and held
 * against what the rules require of it. The other rounds: answerKey<N>.test.ts (files of their own, so that jest plays them side by side).
 */
import { holds } from './answerKeyRound';

describe('round 10', () => holds(10));
