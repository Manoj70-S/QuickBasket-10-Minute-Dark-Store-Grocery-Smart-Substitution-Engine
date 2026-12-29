import express, { type Express } from 'express';
import cors from 'cors';
import { openDatabase, type AppDatabase } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { SystemClock, type ClockProvider } from './domain/clock.js';
import { createAuthRouter } from './routes/auth.js';
import { createProductsRouter } from './routes/products.js';
import { createCartRouter } from './routes/cart.js';
import { createOrdersRouter } from './routes/orders.js';
import { createPickerRouter } from './routes/picker.js';
import { createAdminRouter } from './routes/admin.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { EventHub } from './realtime/eventHub.js';
import { sweepExpiredSubstitutions } from './services/substitutions.js';

export interface CreateAppOptions {
  dbPath?: string;
  clock?: ClockProvider;
  seed?: boolean;
  enableTimerSweep?: boolean;
}

export interface AppInstance {
  app: Express;
  db: AppDatabase;
  clock: ClockProvider;
  eventHub: EventHub;
  stopBackgroundJobs: () => void;
}

export function createApp(options: CreateAppOptions = {}): AppInstance {
  const clock = options.clock ?? new SystemClock();
  const db = openDatabase(options.dbPath ?? ':memory:');
  const eventHub = new EventHub();

  if (options.seed !== false) {
    seedDatabase(db, clock);
  }

  let sweepTimer: ReturnType<typeof setInterval> | null = null;
  if (options.enableTimerSweep) {
    sweepTimer = setInterval(() => {
      sweepExpiredSubstitutions(db, clock, eventHub);
    }, 2000);
    sweepTimer.unref();
  }

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'quickbasket-backend',
      sprint: 4,
      timestamp: clock.nowIso()
    });
  });

  // Real-time Server-Sent Events stream (strictly role/ownership filtered).
  const requireAuth = createAuthMiddleware(db, clock);
  app.get('/api/events', requireAuth, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ timestamp: clock.nowIso() })}\n\n`);

    const unsubscribe = eventHub.subscribe(req.user!.id, req.user!.role, res);
    req.on('close', () => {
      unsubscribe();
    });
  });

  app.use('/api/auth', createAuthRouter(db, clock));
  app.use('/api/products', createProductsRouter(db, clock));
  app.use('/api/cart', createCartRouter(db, clock));
  app.use('/api/orders', createOrdersRouter(db, clock, eventHub));
  app.use('/api/picker', createPickerRouter(db, clock, eventHub));
  app.use('/api/admin', createAdminRouter(db, clock));

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found'
      }
    });
  });

  app.use(errorHandler);

  return {
    app,
    db,
    clock,
    eventHub,
    stopBackgroundJobs: () => {
      if (sweepTimer) {
        clearInterval(sweepTimer);
        sweepTimer = null;
      }
    }
  };
}
