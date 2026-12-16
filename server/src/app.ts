import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { authRouter } from './routes/auth.js';
import { tablesRouter } from './routes/tables.js';
import { qrRouter } from './routes/qr.js';
import { menuRouter } from './routes/menu.js';
import { ordersRouter } from './routes/orders.js';
import { serviceRouter } from './routes/service.js';
import { billingRouter } from './routes/billing.js';
import { inventoryRouter } from './routes/inventory.js';
import { operationsRouter } from './routes/operations.js';
import { analyticsRouter } from './routes/analytics.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (
          !origin ||
          env.ALLOWED_ORIGINS.includes(origin) ||
          origin.endsWith('.vercel.app')
        ) {
          callback(null, true);
        } else {
          callback(new Error(`Origin ${origin} not allowed by CORS`));
        }
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: 600,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  app.get('/api/health', async (_req, res) => {
    let database = 'ok';
    let databaseError: string | null = null;
    try {
      await prisma.$queryRawUnsafe('SELECT 1');
    } catch (err: any) {
      database = 'error';
      databaseError = `${err?.code || err?.name || 'DB_ERROR'}: ${err?.message || 'Unknown error'}`.slice(0, 240);
    }

    res.status(database === 'ok' ? 200 : 503).json({
      status: database === 'ok' ? 'ok' : 'degraded',
      service: 'dineflow-api',
      database,
      databaseError,
      hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
      supabaseUrl: env.SUPABASE_URL,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/tables', tablesRouter);
  app.use('/api/qr', qrRouter);
  app.use('/api/menu', menuRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/service', serviceRouter);
  app.use('/api/billing', billingRouter);
  app.use('/api/inventory', inventoryRouter);
  app.use('/api/operations', operationsRouter);
  app.use('/api/analytics', analyticsRouter);

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
