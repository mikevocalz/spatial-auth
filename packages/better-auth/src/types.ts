/** A provider subject is trustworthy only after the backend has verified a platform credential. */
export interface VerifiedXRIdentity {
  /** Immutable, platform-assigned subject from server-side validation, never from the client body. */
  subject: string;
  /** Display name from the platform's verified profile. */
  name?: string;
  /** HTTPS profile picture URL from the platform's verified profile. */
  image?: string | null;
  /** Scopes the platform granted; stored on the Better Auth account row. */
  scopes?: string[];
}

/**
 * How a verified platform profile updates an existing Better Auth user on
 * link or sign-in. New users always start with it.
 * - `if-empty` (default): set `name`/`image` only when the user has none.
 * - `always`: replace them with the platform's current values.
 * - `never`: leave the user record alone.
 */
export type ProfileSync = 'if-empty' | 'always' | 'never';

export type XRProof =
  | { provider: 'pico'; authCode: string }
  | { provider: 'meta-horizon'; userId: string; nonce: string }
  | { provider: 'snap-specs'; ticket: string };

export interface XRVerification {
  /** Profile update policy for existing users (default `if-empty`). */
  profileSync?: ProfileSync;
  /**
   * Inspect the host database's actual UNIQUE(providerId, accountId) constraint,
   * using its mapped table/column names. Return true only when it is enforced.
   * Called before each spatial identity request; absence or failure disables it.
   */
  verifyAccountBindingConstraints?: () => Promise<boolean>;
  /** Exchange and validate the PICO auth code with the official platform backend. */
  verifyPicoAuthCode?: (authCode: string) => Promise<VerifiedXRIdentity>;
  /** Verify Meta's one-use user-proof nonce server-to-server against the claimed user id. */
  /**
   * Verify a one-use, app-issued exchange ticket obtained from a trusted
   * Snap Cloud backend. Snap OS keeps its OIDC token out of Lens JS.
   */
  verifySnapSpecsTicket?: (ticket: string) => Promise<VerifiedXRIdentity>;
  verifyMetaUserProof?: (proof: { userId: string; nonce: string }) => Promise<VerifiedXRIdentity>;
}
