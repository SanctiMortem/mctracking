/**
 * The four former Labs switches that Settings shows (build 1.1.0). Each one is the SAME device flag
 * as before (SecureStore key and reader in services/labs/aiKeys.ts), so the move changes nobody's
 * state: what was on stays on, what was off stays off, and every screen that reads the flag works
 * as before. Defaults for new installs are unchanged: all off.
 *
 * Server side nothing is gated on these flags: the routes (stats v2, narration, roast, sync with
 * `?killers=1`) are only called by devices with the switch on.
 */
import {
  isFrameExperimentEnabled,
  isKilledByEnabled,
  isLabsEnabled,
  isNewStatsEnabled,
  setFrameExperimentEnabled,
  setKilledByEnabled,
  setLabsEnabled,
  setNewStatsEnabled,
} from '@/services/labs/aiKeys';

export type FeatureId = 'frames' | 'new_stats' | 'killed_by' | 'ai';

export interface FeatureSwitch {
  id: FeatureId;
  /** i18n keys under `settings.` */
  label: string;
  hint: string;
  read: () => Promise<boolean>;
  write: (on: boolean) => Promise<void>;
}

export const FEATURE_SWITCHES: FeatureSwitch[] = [
  { id: 'frames', label: 'settings.featureFrames', hint: 'settings.featureFramesHint', read: isFrameExperimentEnabled, write: setFrameExperimentEnabled },
  { id: 'new_stats', label: 'settings.featureNewStats', hint: 'settings.featureNewStatsHint', read: isNewStatsEnabled, write: setNewStatsEnabled },
  { id: 'killed_by', label: 'settings.featureKilledBy', hint: 'settings.featureKilledByHint', read: isKilledByEnabled, write: setKilledByEnabled },
  // "AI features" was the Labs master switch (`labs_enabled`): narration, Analyze, roast.
  { id: 'ai', label: 'settings.featureAi', hint: 'settings.featureAiHint', read: isLabsEnabled, write: setLabsEnabled },
];
