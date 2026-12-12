/**
 * M2 — the native modules recording needs, loaded only where they exist.
 *
 * The same JS runs on web, on the 1.0.2 binary (no expo-audio, no expo-file-system) and on 1.1.0.
 * Importing expo-audio without its native side throws, so it is only required after checking the
 * native module is there; everywhere else recording is simply not offered.
 */
import { Platform } from 'react-native';

type AudioModule = typeof import('expo-audio');
type FileSystemModule = typeof import('expo-file-system/legacy');

function hasNative(name: string): boolean {
  try {
    const { requireOptionalNativeModule } = require('expo') as typeof import('expo');
    return !!requireOptionalNativeModule(name);
  } catch {
    return false;
  }
}

let audio: AudioModule | null | undefined;
let fs: FileSystemModule | null | undefined;

export function audioModule(): AudioModule | null {
  if (audio !== undefined) return audio;
  audio = null;
  if (Platform.OS === 'web' || !hasNative('ExpoAudio')) return audio;
  try {
    audio = require('expo-audio') as AudioModule;
  } catch {
    audio = null;
  }
  return audio;
}

export function fileSystemModule(): FileSystemModule | null {
  if (fs !== undefined) return fs;
  fs = null;
  if (Platform.OS === 'web' || !hasNative('ExponentFileSystem')) return fs;
  try {
    const mod = require('expo-file-system/legacy') as FileSystemModule;
    fs = mod.cacheDirectory ? mod : null;
  } catch {
    fs = null;
  }
  return fs;
}

/** The raw ExpoAudio native module, to create a recorder that outlives any screen. */
export function nativeAudio(): any {
  if (!audioModule()) return null;
  try {
    const { requireOptionalNativeModule } = require('expo') as typeof import('expo');
    return requireOptionalNativeModule('ExpoAudio');
  } catch {
    return null;
  }
}

/** Recording exists only on a 1.1.0+ phone build. */
export const recordingSupported = () => audioModule() !== null && fileSystemModule() !== null;
