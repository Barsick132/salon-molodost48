import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client.js';

describe('web/api/client \u2014 ApiError', () => {
  it('extends Error', () => {
    const e = new ApiError(500, 'boom', 'Server error');
    expect(e).toBeInstanceOf(Error);
    expect(e).toBeInstanceOf(ApiError);
  });

  it('exposes status, code, message via instance fields', () => {
    const e = new ApiError(404, 'not_found', 'Not here');
    expect(e.status).toBe(404);
    expect(e.code).toBe('not_found');
    expect(e.message).toBe('Not here');
  });

  it('exposes optional details', () => {
    const e = new ApiError(400, 'invalid', 'Bad input', { field: 'email' });
    expect(e.details).toEqual({ field: 'email' });
  });

  it('omits details when not provided', () => {
    const e = new ApiError(401, 'unauthorized', 'No auth');
    expect(e.details).toBeUndefined();
  });

  it('captures a stack trace', () => {
    const e = new ApiError(500, 'x', 'y');
    expect(e.stack).toBeDefined();
    expect(typeof e.stack).toBe('string');
  });
});
