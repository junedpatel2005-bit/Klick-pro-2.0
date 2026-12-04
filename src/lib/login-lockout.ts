import "server-only";
import { db } from "./db";

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOGIN_LOCKOUT_MINUTES = 15;
const LOGIN_LOCKOUT_MS = LOGIN_LOCKOUT_MINUTES * 60 * 1000;

export const ACCOUNT_LOCKED_MESSAGE =
  "Too many failed sign-in attempts. Your account is temporarily locked for 15 minutes.";

export function isAccountLocked(user: { lockedUntil?: Date | null } | null | undefined): boolean {
  return Boolean(user?.lockedUntil && user.lockedUntil > new Date());
}

/**
 * Increments a user's consecutive failed-login counter atomically and applies a
 * 15-minute lockout after MAX_FAILED_LOGIN_ATTEMPTS failures.
 */
export async function recordFailedLoginAttempt(userId: number): Promise<boolean> {
  const now = new Date();
  const lockUntil = new Date(now.getTime() + LOGIN_LOCKOUT_MS);

  const updated = await db.$transaction(async (tx) => {
    const current = await tx.user.findUnique({
      where: { id: userId },
      select: { failedLoginAttempts: true, lockedUntil: true },
    });
    if (!current) return null;

    const baseAttempts =
      current.lockedUntil && current.lockedUntil <= now ? 0 : current.failedLoginAttempts;
    const nextAttempts = baseAttempts + 1;
    const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;

    return tx.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: shouldLock ? 0 : nextAttempts,
        lockedUntil: shouldLock ? lockUntil : null,
      },
      select: { lockedUntil: true },
    });
  });

  return Boolean(updated?.lockedUntil && updated.lockedUntil > now);
}

/** Clears failed-login counters and any active lockout after successful auth or password reset. */
export async function clearFailedLoginAttempts(userId: number): Promise<void> {
  await db.user
    .update({
      where: { id: userId },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    })
    .catch(() => {});
}
