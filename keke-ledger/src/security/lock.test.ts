import { describe, expect, it } from 'vitest';
import { clearLock, hasPin, isValidPin, lockSettings, MAX_ATTEMPTS, setPin, verifyPin } from './lock';

describe('app lock PIN', () => {
  it('refuses easy PINs', () => {
    expect(isValidPin('111111')).toBe(false);
    expect(isValidPin('123456')).toBe(false);
    expect(isValidPin('654321')).toBe(false);
    expect(isValidPin('12345')).toBe(false);
    expect(isValidPin('482915')).toBe(true);
  });

  it('stores only a hash and checks the PIN', async () => {
    clearLock();
    await setPin('482915');
    expect(hasPin()).toBe(true);
    expect(JSON.stringify(lockSettings())).not.toContain('482915');
    expect((await verifyPin('482915')).result).toBe('ok');
    expect(await verifyPin('000001')).toEqual({ result: 'wrong', attemptsLeft: MAX_ATTEMPTS - 1 });
  });

  it('makes you wait after 5 wrong tries and resets after 10', async () => {
    clearLock();
    await setPin('482915');
    let now = 1_000_000;
    for (let i = 1; i <= 4; i++) expect((await verifyPin('000001', now)).result).toBe('wrong');
    expect(await verifyPin('000001', now)).toEqual({ result: 'blocked', waitSec: 60 });
    // Still blocked, even with the right PIN, until the minute is up.
    expect((await verifyPin('482915', now + 1000)).result).toBe('blocked');
    now += 61_000;
    for (let i = 6; i <= 9; i++) expect((await verifyPin('000001', now)).result).toBe('wrong');
    expect((await verifyPin('000001', now)).result).toBe('reset');
  });
});
