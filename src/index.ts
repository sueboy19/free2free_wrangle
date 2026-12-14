import { Hono } from 'hono';
import { cors } from 'hono/cors';
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import userRoutes from './routes/user';
import organizerRoutes from './routes/organizer';
import reviewRoutes from './routes/review';
import moderationRoutes from './routes/moderation';

import { AppError, Errors } from './lib/errors';
import { scheduledPromotionSync } from './lib/promotions';

const app = new Hono<{ Bindings: Cloudflare.Env }>();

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
    exposeHeaders: ['Content-Length'],
    maxAge: 86400,
  });
  return corsConfig(c, next);
});

app.onError((err, c) => {
  const error = err instanceof AppError ? err : Errors.internal();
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
app.route('/', adminRoutes);
app.route('/', userRoutes);
app.route('/', organizerRoutes);
app.route('/', reviewRoutes);
app.route('/', moderationRoutes);

export default Object.assign(app, { scheduled: scheduledPromotionSync });
