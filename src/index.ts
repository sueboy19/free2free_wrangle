import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { limitRequests, securityHeaders } from './middleware/security';
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import userRoutes from './routes/user';
import organizerRoutes from './routes/organizer';
import reviewRoutes from './routes/review';
import moderationRoutes from './routes/moderation';
import farmRoutes from './routes/farm';

import { AppError, Errors } from './lib/errors';
import { scheduledPromotionSync } from './lib/promotions';
import { cleanupLogins } from './lib/authSessions';
import { monitor } from './middleware/monitor';
import securityRoutes from './routes/security';

const app = new Hono<{ Bindings: Cloudflare.Env }>();

app.use('*', securityHeaders);
app.use('*', monitor);
app.use('*', async (c, next) => {
  const start = Date.now();
  await next();
  console.log(`${c.res.status} ${c.req.method} ${c.req.path} ${Date.now() - start}ms`);
});
app.use('*', async (c, next) => {
  const corsOrigins = c.env.CORS_ORIGINS || 'http://localhost:3000';
  const corsConfig = cors({
    origin: corsOrigins.split(','),
    credentials: true,
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    exposeHeaders: ['Content-Length', 'Retry-After'],
    maxAge: 86400,
  });
  return corsConfig(c, next);
});

app.use('*', limitRequests);
app.use(
  '*',
  bodyLimit({
    maxSize: 64 * 1024,
    onError: (c) => c.json({ code: 'PAYLOAD_TOO_LARGE', error: '請求內容超過 64 KiB' }, 413),
  })
);

app.onError((err, c) => {
  const error = err instanceof AppError ? err : Errors.internal();
  if (error.statusCode === 429 || error.code === 'LIMIT_UNAVAILABLE') c.header('Retry-After', '60');
  if (!(err instanceof AppError)) console.error(err);
  return c.json({ ...error.details, error: error.message, code: error.code }, error.statusCode);
});

app.notFound((c) => {
  const error = Errors.notFound('Route');
  return c.json({ error: error.message, code: error.code }, error.statusCode);
});

app.get('/', (c) => {
  return c.json({
    status: 'ok',
    message: 'Free2Free API is running',
    timestamp: new Date().toISOString(),
  });
});

app.route('/', authRoutes);
app.route('/', securityRoutes);
app.route('/', adminRoutes);
app.route('/', userRoutes);
app.route('/', organizerRoutes);
app.route('/', reviewRoutes);
app.route('/', moderationRoutes);
app.route('/', farmRoutes);

export default Object.assign(app, {
  async scheduled(event: ScheduledController, env: Cloudflare.Env) {
    await Promise.all([
      scheduledPromotionSync(event, env),
      cleanupLogins(env.DB),
      env.DB.prepare('DELETE FROM security_events WHERE created_at < unixepoch()-2592000').run(),
    ]);
  },
});
