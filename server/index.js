import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import { getDb } from '../backend/infra/firebase.js';
import { readLiveCache } from '../backend/infra/liveCache.js';
import { internshipRoutes } from '../backend/routes/internshipRoutes.js';
import { adminRoutes } from '../backend/routes/adminRoutes.js';
import { companyRoutes } from '../backend/routes/companyRoutes.js';
import { userRoutes } from '../backend/routes/userRoutes.js';
import { botRoutes } from '../backend/routes/botRoutes.js';
import { sourceRoutes } from '../backend/routes/sourceRoutes.js';
import { resumeRoutes } from '../backend/routes/resumeRoutes.js';
import { getCareerOpsProviders } from '../backend/services/careerOpsBridge.js';
import { BOT_SKILLS_CATALOG } from '../backend/lib/careerBot.js';
import { getConfiguredAiProviders } from '../backend/lib/llmClient.js';
import { rateLimit } from '../backend/middleware/rateLimit.js';
import { scheduleRefresh } from '../backend/jobs/scheduler.js';

const app = express();
const port = process.env.PORT || 4000;
const root = path.dirname(fileURLToPath(import.meta.url));

app.set('trust proxy', 1);
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.get('origin');
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.disable('x-powered-by');
app.use('/api/resume', express.json({ limit: '8mb' }), resumeRoutes);
app.use(express.json({ limit: '512kb' }));
app.use('/api', rateLimit({ windowMs: 60000, max: 180 }));

app.get('/api/health', async (_req, res) => {
  const db = getDb();
  let firestoreWritable = false;
  let firestoreError = null;
  if (db) {
    try {
      await db.collection('system').doc('last_refresh').get();
      firestoreWritable = true;
    } catch (error) {
      firestoreError = error.message;
    }
  }
  const [cache, providers] = await Promise.all([readLiveCache(), getCareerOpsProviders().catch(() => new Map())]);
  res.json({
    ok: true,
    firestore: Boolean(db),
    firestoreWritable,
    firestoreError,
    liveCacheCount: cache.jobs.length,
    cacheUpdatedAt: cache.updatedAt,
    botReady: true,
    botSkillsCount: BOT_SKILLS_CATALOG.length,
    providersCount: providers.size,
    aiProviders: getConfiguredAiProviders(),
    apis: {
      jooble: Boolean(process.env.JOOBLE_API_KEY),
      adzuna: Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY),
      jsearch: Boolean(process.env.RAPIDAPI_KEY),
      himalayas: true,
      jobicy: true,
    },
  });
});

app.use('/api/internships', internshipRoutes);
app.use('/api/admin', adminRoutes);
app.use(
  '/api/companies',
  rateLimit({ windowMs: 3600000, max: 8, message: 'Submission limit reached. Try again later.' }),
  companyRoutes
);
app.use('/api/bot', botRoutes);
app.use('/api/sources', sourceRoutes);
app.use('/api', userRoutes);

app.use((err, _req, res, _next) => {
  console.error('Request error:', err.message);
  res.status(err.status || 500).json({ error: 'The request could not be completed. Check the backend terminal for details.' });
});

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.resolve(root, '../dist')));
  app.get('*', (_req, res) => res.sendFile(path.resolve(root, '../dist/index.html')));
}

app.listen(port, () => {
  console.log(`Webxy backend listening on ${port}`);
  scheduleRefresh();
  if (!getDb()) {
    console.warn('Firebase is not configured; using live feed cache for public search until credentials are added.');
  }
});
