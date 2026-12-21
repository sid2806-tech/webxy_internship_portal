import { asyncHandler } from '../middleware/asyncHandler.js';
import { Router } from 'express';
import { getDb } from '../infra/firebase.js';
import { findCachedInternship, readLiveCache } from '../infra/liveCache.js';
import { fetchInternships } from '../jobs/fetchInternships.js';
import { matchesFilters, isActive } from '../jobs/verifyInternships.js';
import { guardPostingText } from '../lib/postingGuard.js';
import { requireUser } from '../middleware/auth.js';

export const internshipRoutes = Router();

let warmFetchPromise = null;

function date(v) {
  const t = v?.toDate ? v.toDate().getTime() : new Date(v || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

function serialize(job) {
  const copy = { ...job };
  for (const k of ['createdAt', 'updatedAt', 'postedAt', 'deadline', 'lastCheckedAt', 'verifiedAt']) {
    if (copy[k]?.toDate) copy[k] = copy[k].toDate().toISOString();
  }
  if (copy.description) {
    const guarded = guardPostingText(copy.description);
    copy.cleanDescription = guarded.cleanText;
    copy.integrity = guarded.verdict;
  }
  return copy;
}

async function getFromLiveCache() {
  let cache = await readLiveCache();
  if (cache.jobs.length === 0) {
    if (!warmFetchPromise) {
      warmFetchPromise = fetchInternships({ requestedBy: 'initial-cache' }).finally(() => {
        warmFetchPromise = null;
      });
    }
    await warmFetchPromise;
    cache = await readLiveCache();
  }
  return cache;
}

internshipRoutes.get('/', asyncHandler(async (req, res) => {
  const filters = { ...req.query };
  const limit = Math.min(Math.max(Number(req.query.limit) || 40, 1), 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  const db = getDb();
  let firestoreError = null;

  if (db) {
    try {
      const snap = await db.collection('internships').where('status', '==', 'active').limit(1000).get();
      const matches = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((job) => isActive(job) && matchesFilters(job, filters))
        .sort((a, b) => date(b.postedAt || b.createdAt) - date(a.postedAt || a.createdAt));

      if (matches.length > 0 || (await db.collection('system').doc('last_refresh').get()).exists) {
        const total = matches.length;
        const jobs = matches.slice(offset, offset + limit).map(serialize);
        return res.json({
          jobs,
          total,
          source: 'Firestore',
          firestoreReady: true,
          hasMore: offset + jobs.length < total,
        });
      }
    } catch (error) {
      firestoreError = error.message;
      console.warn('Firestore search failed, falling back to live feed cache:', error.message);
    }
  }

  // Fallback to real enabled-source live cache when Firestore is unconfigured, disabled, or empty before first sync
  const cache = await getFromLiveCache();
  const matches = cache.jobs
    .filter((job) => isActive(job) && matchesFilters(job, filters))
    .sort((a, b) => date(b.postedAt || b.createdAt) - date(a.postedAt || a.createdAt));
  const total = matches.length;
  const jobs = matches.slice(offset, offset + limit).map(serialize);

  return res.json({
    jobs,
    total,
    source: 'Live Feed Cache',
    firestoreReady: false,
    firestoreNotice: firestoreError
      ? 'Cloud Firestore API is currently disabled on project webxyinternship. Showing real listings from enabled public feeds via local cache.'
      : 'Showing real listings from enabled public feeds.',
    cacheUpdatedAt: cache.updatedAt,
    hasMore: offset + jobs.length < total,
  });
}));

internshipRoutes.get('/saved', requireUser, asyncHandler(async (req, res) => {
  try {
    const docs = await req.db.collection('users').doc(req.user.uid).collection('saved').get();
    res.json({ saved: docs.docs.map((d) => d.id) });
  } catch {
    res.status(500).json({ error: 'Could not load saved internships.' });
  }
}));

internshipRoutes.put('/:id/saved', requireUser, asyncHandler(async (req, res) => {
  try {
    const ref = req.db.collection('users').doc(req.user.uid).collection('saved').doc(req.params.id);
    if (req.body?.saved) await ref.set({ savedAt: new Date() });
    else await ref.delete();
    res.json({ saved: Boolean(req.body?.saved) });
  } catch {
    res.status(500).json({ error: 'Could not update saved internships.' });
  }
}));

internshipRoutes.post('/:id/view', requireUser, asyncHandler(async (req, res) => {
  try {
    await req.db.collection('users').doc(req.user.uid).collection('recently_viewed').doc(req.params.id).set({ viewedAt: new Date() });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Could not record view.' });
  }
}));

internshipRoutes.get('/recent', requireUser, asyncHandler(async (req, res) => {
  try {
    const refs = await req.db.collection('users').doc(req.user.uid).collection('recently_viewed').orderBy('viewedAt', 'desc').limit(10).get();
    const jobs = await Promise.all(refs.docs.map((d) => req.db.collection('internships').doc(d.id).get()));
    res.json({
      jobs: jobs
        .filter((d) => d.exists && isActive(d.data()))
        .map((d) => ({ id: d.id, title: d.data().title, company: d.data().company, applyUrl: d.data().applyUrl })),
    });
  } catch {
    res.status(500).json({ error: 'Could not load recently viewed listings.' });
  }
}));

internshipRoutes.get('/:id', asyncHandler(async (req, res) => {
  const db = getDb();
  if (db) {
    try {
      const snap = await db.collection('internships').doc(req.params.id).get();
      if (snap.exists) return res.json({ job: serialize({ id: snap.id, ...snap.data() }) });
    } catch {
      // Fall back to live cache
    }
  }
  const cached = await findCachedInternship(req.params.id);
  if (!cached) return res.status(404).json({ error: 'Internship not found.' });
  res.json({ job: serialize(cached) });
}));
