/**
 * Real rate-limit module behavior (the same module `loginAction` uses).
 * Imported directly so the in-memory lock window can be measured without
 * polluting the load-test accounts.
 */
import { checkLock, recordFailure, resetAttempts, cleanupAttempts } from "../../src/lib/rate-limit";

const key = "bench.ratecheck|127.0.0.1";
resetAttempts(key);

const timeline: Array<{ attempt: number; lockedSeconds: number }> = [];
for (let i = 1; i <= 7; i += 1) {
  const before = checkLock(key);
  timeline.push({ attempt: i, lockedSeconds: before });
  if (before === 0) recordFailure(key);
}

const lockedAfter5 = checkLock(key) > 0;
const lockSeconds = checkLock(key);

// A successful login calls resetAttempts (see loginAction) -> lock is released.
resetAttempts(key);
const afterReset = checkLock(key);

cleanupAttempts();

const report = {
  maxAttemptsEnv: process.env.LOGIN_MAX_ATTEMPTS ?? "5 (default)",
  lockMinutesEnv: process.env.LOGIN_LOCK_MINUTES ?? "15 (default)",
  timeline,
  lockedAfterFiveFailures: lockedAfter5,
  lockWindowSeconds: lockSeconds,
  unlockedBySuccessfulLoginReset: afterReset === 0,
  note: "In-memory limiter keyed by username|ip; per-process only (not shared across multiple server instances).",
};

console.log(JSON.stringify(report, null, 2));
const ok = lockedAfter5 && afterReset === 0;
process.exit(ok ? 0 : 1);
