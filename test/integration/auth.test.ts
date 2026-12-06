import { describe, it, expect, beforeEach } from 'vitest';
import app from '../../src/index';
import type { Env } from '../../src/types';

describe('Authentication Integration', () => {
  let env: Env;

  beforeEach(async () => {
    env = {
      DB: {
        prepare: (query: string) => ({
          bind: (...args: any[]) => ({
            run: async () => ({ meta: { last_row_id: 1, changes: 1 } }),
            first: async () => ({
              id: 1,
              social_id: '123',
              social_provider: 'facebook',
              name: 'Test User',
              email: 'test@example.com',
              avatar_url: 'http://example.com/avatar.jpg',
              is_admin: 0,
            }),
          }),
        }),
      } as any,
      KV: {} as any,
      JWT_SECRET: 'test-secret-key-at-least-32-characters-long',
      SESSION_KEY: 'test-session-key-at-least-32-characters-long',
      FACEBOOK_KEY: 'test',
      FACEBOOK_SECRET: 'test',
      INSTAGRAM_KEY: 'test',
      INSTAGRAM_SECRET: 'test',
      BASE_URL: 'http://localhost',
      FRONTEND_URL: 'http://localhost:3000',
      CORS_ORIGINS: 'http://localhost:3000',
    };

  });

  it.each(['/auth/instagram', '/auth/instagram/callback?code=code&state=state'])(
    'rejects Instagram OAuth at %s',
    async (path) => {
      const response = await app.request(path, {}, env as never);
      expect(response.status).toBe(400);
      expect(response.headers.get('Location')).toBeNull();
      expect(await response.json()).toEqual({ error: 'Invalid OAuth provider', code: 'VALIDATION_ERROR' });
    }
  );

  it('should reject unauthenticated request', async () => {
    const response = await app.request('/profile', {}, env as never);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Authentication required', code: 'UNAUTHORIZED' });
  });
});
