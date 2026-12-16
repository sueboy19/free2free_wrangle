import schema from '../../migrations/0020_auth_security.sql?raw';
import security from '../../migrations/0021_security_notifications.sql?raw';
import { issueLogin } from '../../src/lib/authSessions';
import type { User } from '../../src/types';
import { env } from 'cloudflare:workers';

export async function installAuth(db: D1Database) {
  await db.batch((schema + '\n' + security).replace(/^--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean).map(s => db.prepare(s)));
}

export async function login(secret: string, user: User) {
  return (await issueLogin({ DB: env.DB, JWT_SECRET: secret }, user)).access;
}
