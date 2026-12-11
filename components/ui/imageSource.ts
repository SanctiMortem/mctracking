/**
 * The source for a remote picture.
 *
 * Scryfall's image hosts refuse requests that carry an HTTP library's default User-Agent
 * (400 "generic_user_agent"). React Native on Android sends "okhttp/x" for pictures, so no card
 * or art loaded there. On Android a Scryfall picture is asked for with the app's own name; iOS
 * and web are left exactly as they were.
 */
import { Platform } from 'react-native';

export const IMAGE_USER_AGENT = 'MTGSliverTracker/1.0 (+mailto:support@aboutagency.com)';

const NEEDS_NAME = /^https:\/\/[a-z0-9-]+\.scryfall\.(io|com)\//;

export function imageSource(uri: string, os: string = Platform.OS): { uri: string; headers?: Record<string, string> } {
  if (os !== 'android' || !NEEDS_NAME.test(uri)) return { uri };
  return { uri, headers: { 'User-Agent': IMAGE_USER_AGENT } };
}
