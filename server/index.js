const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const dotenv = require('dotenv');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');

dotenv.config({ path: path.join(__dirname, '.env') });

const { pool, query, checkConnection } = require('./config/db');
const { getConfiguredAdmins } = require('./config/admins');
const compression = require('./middleware/compression');
const { apiLimiter } = require('./middleware/rateLimiter');
const { getJwtSecret } = require('./services/otpService');
const { createColorGameEngine } = require('./services/colorGameEngine');
const { createLiveRoundEngine } = require('./services/liveRoundEngine');
const { loadGameSettingsFromDb, isGamePaused } = require('./services/gameSettings');
const { seedAndLoadGameConfigs } = require('./services/gameRegistryService');
const { getAppSetting, setAppSetting } = require('./services/appSettingsService');
const { backfillMissingReferralCodes } = require('./services/referralService');
const authRoutes = require('./routes/auth');
const walletRoutes = require('./routes/wallet');
const gameRoutes = require('./routes/games');
const colourRoutes = require('./routes/colour');
const liveTableRoutes = require('./routes/liveTables');
const arcadeGameRoutes = require('./routes/arcadeGames');
const userRoutes = require('./routes/user');
const adminRoutes = require('./routes/admin');
const paymentRoutes = require('./routes/payments');
const notificationsRoutes = require('./routes/notifications');
const supportRoutes = require('./routes/support');

const IS_PROD = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
const PORT = Number(process.env.PORT) || 5000;

// Guard critical environment variables in production
if (IS_PROD) {
  if (!process.env.DATABASE_URL) {
    console.error('[FATAL] DATABASE_URL must be set in production.');
    process.exit(1);
  }
  if (
    !process.env.JWT_SECRET ||
    process.env.JWT_SECRET.length < 16 ||
    process.env.JWT_SECRET.startsWith('dev_playzone_')
  ) {
    console.error('[FATAL] Replace JWT_SECRET with a strong random secret (>= 16 chars) in production.');
    process.exit(1);
  }
}

// Always allow the deployed Vercel frontend and local Vite dev origin,
// plus any comma-separated origins from FRONTEND_URL / CLIENT_ORIGIN.
// Supports exact domains and wildcard subdomains like https://*.vercel.app
const DEFAULT_ALLOWED_ORIGINS = [
  'https://playzone-xi-nine.vercel.app',
  'https://admin-panel-omega-cyan-89.vercel.app',
  'https://pz-desk.vercel.app',
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'http://localhost:5173',
  'http://localhost:5174',
];
const ENV_ALLOWED_ORIGINS = [
  process.env.FRONTEND_URL,
  process.env.ADMIN_FRONTEND_URL,
  process.env.CLIENT_ORIGIN,
]
  .filter(Boolean)
  .flatMap((value) => String(value).split(','))
  .map((origin) => origin.trim().replace(/^['"]|['"]$/g, '').replace(/\/$/, ''))
  .filter(Boolean);
const ALLOWED_ORIGINS = Array.from(
  new Set([...DEFAULT_ALLOWED_ORIGINS, ...ENV_ALLOWED_ORIGINS])
);

function isOriginAllowed(origin) {
  // Allow same-origin / non-browser requests (curl, health checks, server-to-server)
  if (!origin) return true;
  const cleanOrigin = origin.trim().replace(/\/$/, '');
  if (!IS_PROD) {
    // Allow any localhost / 127.0.0.1 / private LAN port in local development
    if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/i.test(cleanOrigin)) {
      return true;
    }
    if (ALLOWED_ORIGINS.length === 0) return true;
  }
  if (ALLOWED_ORIGINS.includes('*')) return false;

  return ALLOWED_ORIGINS.some((pattern) => {
    if (pattern === cleanOrigin) return true;
    if (pattern.includes('*.')) {
      const escaped = pattern
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\\\./g, '([a-zA-Z0-9-]+\\.)+');
      return new RegExp(`^${escaped}$`).test(cleanOrigin);
    }
    return false;
  });
}

function corsOriginValidator(origin, callback) {
  if (isOriginAllowed(origin)) {
    return callback(null, true);
  }
  return callback(new Error(`CORS blocked for origin: ${origin}`));
}

const corsOptions = {
  origin: corsOriginValidator,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
  optionsSuccessStatus: 204,
};

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: corsOptions,
});

const colorGameEngine = createColorGameEngine(io);
const liveRoundEngine = createLiveRoundEngine(io);
app.set('io', io);
app.set('colorGameEngine', colorGameEngine);
app.set('liveRoundEngine', liveRoundEngine);

// Baseline security & parsing middleware
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  })
);
app.use(compression({ threshold: 1024 }));
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '2mb' }));
app.use('/api', apiLimiter);

// Health check
app.get('/api/health', async (_req, res) => {
  let dbStatus = 'disconnected';
  let schemaReady = false;
  try {
    await checkConnection();
    dbStatus = 'connected';
    const schemaCheck = await query(`SELECT to_regclass('public.users') IS NOT NULL AS ready`);
    schemaReady = Boolean(schemaCheck.rows[0]?.ready);
  } catch {
    dbStatus = 'disconnected';
  }
  return res.json({
    status: 'ok',
    service: 'PlayZone API',
    database: dbStatus,
    schemaReady,
    env: process.env.NODE_ENV || 'development',
    demoTopupEnabled: process.env.ENABLE_DEMO_TOPUP === 'true',
    timestamp: new Date().toISOString(),
  });
});

// Public read-only App Download / APK & Customer Support config (read live from PostgreSQL `app_settings`)
app.get('/api/app-config', async (_req, res) => {
  const DEFAULT_SUPPORT = {
    email: 'king0921y@gmail.com',
    phone: '7372980921',
    timings: '10:00 AM – 10:00 PM IST',
  };
  try {
    const [cfg, sup] = await Promise.all([
      getAppSetting('app_download_config', {}),
      getAppSetting('support_config', {}),
    ]);
    const safeUrl =
      typeof cfg?.apk_download_url === 'string' &&
      /^https?:\/\/\S+$/i.test(cfg.apk_download_url.trim())
        ? cfg.apk_download_url.trim()
        : '';
    const rawEmail = typeof sup?.email === 'string' ? sup.email.trim() : '';
    const rawPhoneDigits = String(sup?.phone || '').replace(/\D/g, '').slice(-10);
    const rawTimings = typeof sup?.timings === 'string' ? sup.timings.trim() : '';

    return res.json({
      apk_download_enabled: Boolean(cfg?.apk_download_enabled && safeUrl),
      apk_download_url: safeUrl,
      app_version: String(cfg?.app_version || 'v1.0.0').slice(0, 24),
      support: {
        email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : DEFAULT_SUPPORT.email,
        phone: rawPhoneDigits.length === 10 ? rawPhoneDigits : DEFAULT_SUPPORT.phone,
        timings: rawTimings ? rawTimings.slice(0, 60) : DEFAULT_SUPPORT.timings,
      },
    });
  } catch {
    return res.json({
      apk_download_enabled: false,
      apk_download_url: '',
      app_version: 'v1.0.0',
      support: DEFAULT_SUPPORT,
    });
  }
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/colour', colourRoutes);
app.use('/api/live', liveTableRoutes);
app.use('/api/play', arcadeGameRoutes);
app.use('/api/user', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/games', gameRoutes);

// 404 handler for unknown API routes
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Centralized error handler
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) {
    console.error('[API Error]', err);
  }
  const payload = {
    error:
      status >= 500 && process.env.NODE_ENV === 'production' && !err.expose
        ? 'Internal server error.'
        : err.message || 'Request failed.',
  };
  if (typeof err.attemptsRemaining === 'number') {
    payload.attemptsRemaining = err.attemptsRemaining;
  }
  res.status(status).json(payload);
});

// Socket.io optional JWT auth (public lobby ticks work; user-specific wallet room requires valid JWT)
io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    return next();
  }
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    const userRes = await query(
      `SELECT id, role, username, is_banned FROM users WHERE id = $1`,
      [decoded.sub]
    );
    const user = userRes.rows[0];
    if (!user || user.is_banned) {
      socket.user = null;
      return next();
    }
    socket.user = { id: user.id, role: user.role, username: user.username };
  } catch {
    // Reject invalid auth silently by not joining user/admin rooms
    socket.user = null;
  }
  return next();
});

io.on('connection', (socket) => {
  const snapshot = colorGameEngine.getPublicSnapshot();
  socket.emit('roundId', {
    roundId: snapshot.roundId,
    roundCode: snapshot.roundCode,
    status: snapshot.status,
    secondsLeft: snapshot.secondsLeft,
    locked: snapshot.locked,
    dbConnected: snapshot.dbConnected,
  });
  socket.emit('timer', {
    secondsLeft: snapshot.secondsLeft,
    roundId: snapshot.roundId,
    roundCode: snapshot.roundCode,
    status: snapshot.status,
    locked: snapshot.locked,
    onlinePlayers: snapshot.onlinePlayers,
  });
  socket.emit('color:state', snapshot);

  if (socket.user?.id) {
    socket.join(`user:${socket.user.id}`);
    if (socket.user.role === 'admin') {
      socket.join('admin');
      colorGameEngine
        .getAdminSnapshot()
        .then((adminSnap) => socket.emit('admin:colour_update', adminSnap))
        .catch(() => {});
      socket.emit('admin:live_tables_init', liveRoundEngine.getAllAdminSnapshots());
    }
  }

  socket.on('live:join', (gameKey) => {
    const clean = String(gameKey || '').trim().toLowerCase();
    if (!liveRoundEngine.GAME_KEYS.includes(clean)) return;
    socket.join(`live:${clean}`);
    const snap = liveRoundEngine.getPublicSnapshot(clean);
    if (snap) socket.emit('live_table:state', snap);
  });

  socket.on('live:leave', (gameKey) => {
    const clean = String(gameKey || '').trim().toLowerCase();
    if (!liveRoundEngine.GAME_KEYS.includes(clean)) return;
    socket.leave(`live:${clean}`);
  });

  socket.on('disconnect', () => {
    // Automatic room cleanup handled by Socket.io
  });
});

async function ensureDatabaseSchema() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
  console.log('[DB] Schema verified/initialized from schema.sql');
}

async function ensureConfiguredAdmins() {
  const { phones, emails } = getConfiguredAdmins();
  const res = await query(
    `UPDATE users
        SET role = 'admin'
      WHERE role <> 'admin'
        AND (
          (phone IS NOT NULL AND RIGHT(REGEXP_REPLACE(phone, '\\D', '', 'g'), 10) = ANY($1::text[]))
          OR (email IS NOT NULL AND LOWER(email) = ANY($2::text[]))
        )
      RETURNING username`,
    [phones, emails]
  );
  if (res.rowCount > 0) {
    console.log(
      '[DB] Promoted configured admin account(s):',
      res.rows.map((r) => r.username).join(', ')
    );
  }
}

async function bootstrap() {
  try {
    const dbInfo = await checkConnection();
    console.log(`[DB] Connected to PostgreSQL (${dbInfo.server_time.toISOString()})`);
    await ensureDatabaseSchema();
    await ensureConfiguredAdmins();
    // One-time heal: restore legacy payout_scale values (< 0.90, e.g. 0.57) that slashed gross payouts
    const scaleResetDone = await getAppSetting('payout_scale_reset_v1', false);
    if (!scaleResetDone) {
      const resetRes = await query(
        `UPDATE game_settings SET payout_scale = 1.00, updated_at = NOW() WHERE payout_scale < 0.90`
      );
      await setAppSetting('payout_scale_reset_v1', {
        done: true,
        resetRows: resetRes.rowCount || 0,
        at: new Date().toISOString(),
      });
      if (resetRes.rowCount > 0) {
        console.log(`[DB] Restored ${resetRes.rowCount} game_settings.payout_scale row(s) to 1.00`);
      }
    }
    await loadGameSettingsFromDb();
    await seedAndLoadGameConfigs();
    await backfillMissingReferralCodes();
  } catch (err) {
    console.warn(
      `[DB] PostgreSQL connection/schema initialization failed (${err.message}). Make sure Postgres is running and schema.sql is valid.`
    );
  }

  await colorGameEngine.start();
  await liveRoundEngine.start();
  if (isGamePaused('colour_prediction') && !colorGameEngine.getPublicSnapshot().paused) {
    colorGameEngine.updateSettings({ paused: true }).catch(() => {});
  }

  server.listen(PORT, () => {
    console.log(`PlayZone server running on http://localhost:${PORT} [${process.env.NODE_ENV || 'development'}]`);
  });
}

function shutdown(signal) {
  console.log(`\nReceived ${signal}. Shutting down gracefully...`);
  colorGameEngine.stop();
  liveRoundEngine.stop();
  server.close(async () => {
    try {
      await pool.end();
    } catch {
      // ignore close errors
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

bootstrap();
