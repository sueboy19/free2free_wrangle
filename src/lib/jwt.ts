import { SignJWT, jwtVerify } from 'jose';
import type { User, JWTPayload } from '../types';

const issuer = 'free2free';
const lifetimes = { access: 900, refresh: 604800 } as const;
type Purpose = keyof typeof lifetimes;
type SessionClaims = { user_id: number; sid: string; jti: string; exp: number; iat: number };
const uuid = (s: unknown): s is string => typeof s === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);

export class JWTManager {
  private readonly key: Uint8Array;
  constructor(secret: string) {
    if (!secret || secret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
    this.key = new TextEncoder().encode(secret);
  }

  private sign(user: User, purpose: Purpose, sid: string, jti: string) {
    const iat = Math.floor(Date.now() / 1000);
    return new SignJWT({
      user_id: user.id, purpose, sid,
      ...(purpose === 'access' ? { user_name: user.name, is_admin: !!user.is_admin } : {}),
    }).setProtectedHeader({ alg: 'HS256', typ: purpose + '+jwt' })
      .setIssuer(issuer).setAudience('free2free-' + purpose).setJti(jti)
      .setIssuedAt(iat).setExpirationTime(iat + lifetimes[purpose]).sign(this.key);
  }

  generateAccessToken(user: User, sid: string = crypto.randomUUID(), jti: string = crypto.randomUUID()) {
    return this.sign(user, 'access', sid, jti);
  }

  generateRefreshToken(user: User, sid: string = crypto.randomUUID()) {
    return this.sign(user, 'refresh', sid, crypto.randomUUID());
  }

  async generateTokens(user: User, sid: string = crypto.randomUUID(), jti: string = crypto.randomUUID()) {
    const [access, refresh] = await Promise.all([
      this.generateAccessToken(user, sid, jti), this.generateRefreshToken(user, sid),
    ]);
    return { access, refresh };
  }

  private async verify(token: string, purpose: Purpose) {
    const { payload } = await jwtVerify(token, this.key, {
      algorithms: ['HS256'], typ: purpose + '+jwt', issuer, audience: 'free2free-' + purpose,
      requiredClaims: ['exp', 'iat', 'jti', 'sid', 'user_id', 'purpose'],
      maxTokenAge: lifetimes[purpose],
    });
    const { user_id, sid, jti, exp, iat } = payload;
    if (payload.purpose !== purpose || payload.aud !== 'free2free-' + purpose ||
        !uuid(sid) || !uuid(jti) || typeof user_id !== 'number' || !Number.isSafeInteger(user_id) || user_id < 1 ||
        !Number.isSafeInteger(exp) || !Number.isSafeInteger(iat) || exp! <= iat! || exp! - iat! > lifetimes[purpose]) {
      throw new Error('Invalid token claims');
    }
    return { ...payload, sid, jti, user_id, exp: exp!, iat: iat! };
  }

  async verifyAccessToken(token: string): Promise<JWTPayload & SessionClaims> {
    try {
      const payload = await this.verify(token, 'access');
      const { user_name, is_admin } = payload as typeof payload & Record<string, unknown>;
      if (typeof user_name !== 'string' || typeof is_admin !== 'boolean') throw new Error();
      return { ...payload, user_name, is_admin };
    } catch {
      throw new Error('Invalid or expired access token');
    }
  }

  async verifyRefreshToken(token: string): Promise<SessionClaims> {
    try {
      return await this.verify(token, 'refresh');
    } catch {
      throw new Error('Invalid or expired refresh token');
    }
  }

  async getTokenPayload(token: string): Promise<JWTPayload | null> {
    return this.verifyAccessToken(token).catch(() => null);
  }
}

export function createJWTManager(secret: string) {
  return new JWTManager(secret);
}
export { lifetimes };
