import type { Context, Next } from 'hono';
import { activeLogin } from '../lib/authSessions';
import { Errors } from '../lib/errors';
import { limitAccount } from './security';

async function authenticate(c: Context<{ Bindings: Env }>, required: boolean) {
  const header = c.req.header('Authorization');
  if (!header?.startsWith('Bearer ')) {
    if (required) throw Errors.unauthorized();
    return;
  }
  const session = await activeLogin(c.env, header.slice(7));
  if (!session) {
    if (required) throw Errors.invalidToken();
    return;
  }
  await limitAccount(c, session.user.id);
  c.set('user' as never, session.user);
  c.set('sid' as never, session.sid);
}

export const authMiddleware = async (c: Context<{ Bindings: Env }>, next: Next) => {
  await authenticate(c, true);
  await next();
};

export const adminAuthMiddleware = async (c: Context<{ Bindings: Env }>, next: Next) => {
  await authenticate(c, true);

  const user = c.get('user' as never);

  if (!user || !(user as any).is_admin) {
    throw Errors.forbidden('Admin access required');
  }

  await next();
};

export const organizerAuthMiddleware = async (c: Context<{ Bindings: Env }>, next: Next) => {
  await authenticate(c, true);
  await next();
};

export const reviewAuthMiddleware = async (c: Context<{ Bindings: Env }>, next: Next) => {
  await authenticate(c, true);
  await next();
};

export const optionalAuthMiddleware = async (c: Context<{ Bindings: Env }>, next: Next) => {
  await authenticate(c, false);
  await next();
};
