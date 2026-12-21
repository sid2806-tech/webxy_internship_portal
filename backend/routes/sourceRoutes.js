import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { readLiveCache } from '../infra/liveCache.js';
import { fetchInternships } from '../jobs/fetchInternships.js';
import {
  addCustomPortal,
  fetchFromProviderEntry,
  getProviderCatalog,
  removeCustomPortal,
} from '../services/careerOpsBridge.js';

export const sourceRoutes = Router();

sourceRoutes.get('/catalog', asyncHandler(async (_req, res) => {
  const [catalog, cache] = await Promise.all([getProviderCatalog(), readLiveCache()]);
  res.json({
    ...catalog,
    liveStatuses: cache.sources || [],
    cacheUpdatedAt: cache.updatedAt,
    cachedJobs: cache.jobs?.length || 0,
  });
}));

sourceRoutes.post('/boards', asyncHandler(async (req, res) => {
  const { name = '', careers_url = '', provider = '', max_pages = 2 } = req.body || {};
  const added = await addCustomPortal({ name, careers_url, provider, max_pages: Number(max_pages) || 2 });

  // Preview fetch immediately so the user gets instant feedback on whether the board returned jobs
  let previewCount = 0;
  let previewError = null;
  try {
    const testRes = await fetchFromProviderEntry(added.entry);
    previewCount = testRes.jobs.length;
  } catch (err) {
    previewError = err.message;
  }

  // Trigger background refresh to fold new board into live cache/Firestore
  fetchInternships({ requestedBy: 'board-added' }).catch(() => {});

  res.status(201).json({
    board: added.entry,
    providerId: added.providerId,
    previewCount,
    previewError,
  });
}));

sourceRoutes.delete('/boards/:id', asyncHandler(async (req, res) => {
  const result = await removeCustomPortal(req.params.id);
  res.json(result);
}));

sourceRoutes.post('/refresh', asyncHandler(async (_req, res) => {
  const summary = await fetchInternships({ requestedBy: 'sources-ui' });
  res.json(summary);
}));
