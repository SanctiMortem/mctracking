import type { Table } from './table';

export interface Env {
  TABLE: DurableObjectNamespace<Table>;
  /** Shared with Vercel: only `POST /api/tables` may set a table up. */
  TABLE_SETUP_SECRET: string;
  /** Clerk Production secret key (verifies session tokens via Clerk's JWKS). */
  CLERK_SECRET_KEY?: string;
  /** Optional: Clerk's PEM public key, to verify tokens with no network call. */
  CLERK_JWT_KEY?: string;
  /** Neon prod. Unset = no copy to Neon (local runs). */
  DATABASE_URL?: string;
  /** 'true' only in .dev.vars: accept `dev:<userId>` tokens from localhost. */
  DEV_AUTH?: string;
  /** 'true': never send push notifications (tokens are still kept). */
  PUSH_OFF?: string;
  /** Another address for the Expo push API (a local fake in tests). Default: Expo's. */
  PUSH_URL?: string;
  /** How long (ms) a seat must be away before the host may act for it; default 60 s (rules/engine/actFor.ts). Short in .dev.vars for the smoke test. */
  ACT_FOR_WAIT_MS?: string;
  /** Only if "enhanced push security" is turned on for the Expo project. */
  EXPO_ACCESS_TOKEN?: string;
}
