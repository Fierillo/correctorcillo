import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createScheduler } from '../src/scheduler';

describe('createScheduler', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('no revisa mientras se tipea; revisa una vez tras la pausa', () => {
    const run = vi.fn();
    const s = createScheduler(300, run);
    for (let i = 0; i < 10; i++) { s.touch(); vi.advanceTimersByTime(100); }
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('si se tipea sin parar, igual revisa como mucho cada maxWait', () => {
    const run = vi.fn();
    const s = createScheduler(300, run, 1000);
    for (let i = 0; i < 25; i++) { s.touch(); vi.advanceTimersByTime(100); }
    expect(run.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(run.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it('cancel evita una revisión pendiente (al salir del campo o enviar)', () => {
    const run = vi.fn();
    const s = createScheduler(300, run);
    s.touch();
    s.cancel();
    vi.advanceTimersByTime(1000);
    expect(run).not.toHaveBeenCalled();
  });

  it('si la revisión tira error no rompe la página ni las siguientes revisiones', () => {
    const run = vi.fn().mockImplementationOnce(() => { throw new Error('boom'); });
    const s = createScheduler(300, run);
    s.touch();
    expect(() => vi.advanceTimersByTime(300)).not.toThrow();
    s.touch();
    vi.advanceTimersByTime(300);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
