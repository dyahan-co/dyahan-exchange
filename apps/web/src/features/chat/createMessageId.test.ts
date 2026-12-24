import { afterEach, expect, it, vi } from 'vitest';
import { createMessageId } from './createMessageId';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('uses randomUUID when it is available', () => {
  const id = '123e4567-e89b-42d3-a456-426614174000';
  const randomUUID = vi.fn(() => id);

  vi.stubGlobal('crypto', { randomUUID });

  expect(createMessageId()).toBe(id);
  expect(randomUUID).toHaveBeenCalledOnce();
});

it('creates a UUID v4 when randomUUID is unavailable on HTTP', () => {
  const getRandomValues = vi.fn((bytes: Uint8Array) => {
    bytes.fill(255);
    return bytes;
  });

  vi.stubGlobal('crypto', {
    randomUUID: undefined,
    getRandomValues,
  });

  expect(createMessageId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');

  expect(getRandomValues).toHaveBeenCalledOnce();
});
