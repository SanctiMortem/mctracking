import { forgetAnswers, remembered } from '@/services/apiMemory';
import { briefly } from '@/services/briefly';
import { syncWait } from '@/services/syncPace';

const AGE = { maxAgeMs: 60_000 };
beforeEach(() => { jest.useFakeTimers(); forgetAnswers(); });
afterEach(() => jest.useRealTimers());

describe('remembered', () => {
  it('answers from memory while recent, per account and address', async () => {
    const ask = jest.fn(async () => 'numbers');
    await remembered('ana', '/stats', AGE, ask);
    expect(await remembered('ana', '/stats', AGE, ask)).toBe('numbers');
    expect(ask).toHaveBeenCalledTimes(1);
    await remembered('ben', '/stats', AGE, ask);
    await remembered('ana', '/other', AGE, ask);
    expect(ask).toHaveBeenCalledTimes(3);
    jest.advanceTimersByTime(60_001);
    await remembered('ana', '/stats', AGE, ask);
    expect(ask).toHaveBeenCalledTimes(4);
  });

  it('asks when told to, when forgotten, after a failure, and without an account', async () => {
    const ask = jest.fn(async () => 1);
    await remembered('ana', '/stats', AGE, ask);
    await remembered('ana', '/stats', { ...AGE, fresh: true }, ask);
    forgetAnswers();
    await remembered('ana', '/stats', AGE, ask);
    await remembered(null, '/stats', AGE, ask);
    await remembered(null, '/stats', AGE, ask);
    expect(ask).toHaveBeenCalledTimes(5);
    await expect(remembered('ana', '/bad', AGE, async () => { throw new Error('no signal'); })).rejects.toThrow('no signal');
    expect(await remembered('ana', '/bad', AGE, async () => 'back')).toBe('back');
  });

  it('does not keep an answer asked for before something changed', async () => {
    let answer!: (v: string) => void;
    const old = remembered('ana', '/stats', AGE, () => new Promise<string>((r) => { answer = r; }));
    forgetAnswers();
    answer('before the change');
    expect(await old).toBe('before the change');
    expect(await remembered('ana', '/stats', AGE, async () => 'after')).toBe('after');
  });
});

it('briefly shares one answer between repeats seconds apart, but not a failure', async () => {
  const ask = jest.fn(async () => 'page');
  await briefly('player me 1', ask);
  await briefly('player me 1', ask);
  await briefly('player you 1', ask);
  expect(ask).toHaveBeenCalledTimes(2);
  jest.advanceTimersByTime(5001);
  await briefly('player me 1', ask);
  expect(ask).toHaveBeenCalledTimes(3);
  await expect(briefly('bad', async () => { throw new Error('down'); })).rejects.toThrow('down');
  expect(await briefly('bad', async () => 'up')).toBe('up');
});

it('the sync slows down the longer nothing changes', () => {
  const min = 60_000;
  expect([0, 2 * min, 3 * min, 15 * min, 59 * min, 60 * min].map(syncWait)).toEqual([4000, 4000, 10_000, 30_000, 30_000, 600_000]);
});
