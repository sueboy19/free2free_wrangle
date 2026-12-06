import { describe, it, expect, vi } from 'vitest';
import { FacebookOAuthProvider, OAuthProviderFactory } from '../../src/lib/oauth';

global.fetch = vi.fn();

describe('OAuthProvider', () => {
  const config = {
    clientId: 'test-id',
    clientSecret: 'test-secret',
    redirectUri: 'http://localhost:8787/auth/facebook/callback',
  };

  describe('FacebookOAuthProvider', () => {
    const provider = new FacebookOAuthProvider(config);

    it('should generate auth URL', () => {
      const url = provider.getAuthUrl('test-state');

      expect(url).toContain('facebook.com');
      expect(url).toContain('client_id=test-id');
      expect(url).toContain('redirect_uri');
    });

    it('should exchange code for token', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(Response.json({ access_token: 'test-access-token' }));

      const token = await provider.exchangeCodeForToken('test-code');

      expect(token).toBe('test-access-token');
    });

    it('should get user profile', async () => {
      vi.mocked(fetch).mockResolvedValueOnce({
        json: async () => ({
          id: '123',
          name: 'Test User',
          email: 'test@example.com',
          picture: { data: { url: 'http://example.com/avatar.jpg' } },
        }),
      } as Response);

      const profile = await provider.getUserProfile('test-access-token');

      expect(profile.id).toBe('123');
      expect(profile.name).toBe('Test User');
      expect(profile.email).toBe('test@example.com');
    });

    it('should throw error on OAuth failure', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }));

      await expect(provider.exchangeCodeForToken('invalid-code')).rejects.toThrow();
    });
  });

  it.each(['facebook', 'google', 'line'] as const)('creates the %s provider', (name) => {
    expect(OAuthProviderFactory.createProvider(name, config).name).toBe(name);
  });
});
