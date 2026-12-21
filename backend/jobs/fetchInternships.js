import { deduplicate } from './deduplicateInternships.js';
import { normalizeJob } from './normalizeInternships.js';
import { getAdapters } from '../services/index.js';
import { isIndia } from '../services/shared.js';
import { getDb } from '../infra/firebase.js';
import { readLiveCache, writeLiveCache } from '../infra/liveCache.js';

const isIntern = (text) => /intern(ship)?|trainee|apprentice|student program/i.test(text || '');

export async function fetchInternships({ requestedBy = 'scheduler' } = {}) {
  const db = getDb();
  const priorCache = await readLiveCache();
  const priorStatusMap = new Map((priorCache.sources || []).map((s) => [s.id, s]));
  const nextSourceStatuses = [];
  const adapterList = await getAdapters();

  const results = await Promise.allSettled(
    adapterList.map(async (adapter) => {
      const startedAt = new Date();
      if (!adapter.enabled()) {
        const disabledStatus = {
          id: adapter.id,
          source: adapter.name,
          status: 'disabled',
          lastFetchedAt: startedAt.toISOString(),
          error: null,
        };
        nextSourceStatuses.push(disabledStatus);
        if (db) {
          await db.collection('source_status').doc(adapter.id).set(
            { source: adapter.name, status: 'disabled', lastFetchedAt: startedAt, error: null },
            { merge: true }
          ).catch(() => {});
        }
        return { source: adapter.name, jobs: [] };
      }

      let priorData = priorStatusMap.get(adapter.id) || null;
      if (db) {
        try {
          const priorSnap = await db.collection('source_status').doc(adapter.id).get();
          if (priorSnap.exists) priorData = priorSnap.data();
        } catch {
          // Firestore unavailable; continue with local cache interval tracking
        }
      }

      const lastRaw = priorData?.lastFetchedAt?.toDate ? priorData.lastFetchedAt.toDate() : priorData?.lastFetchedAt ? new Date(priorData.lastFetchedAt) : null;
      if (adapter.minIntervalMs && lastRaw && Date.now() - lastRaw.getTime() < adapter.minIntervalMs && priorCache.jobs.length > 0) {
        nextSourceStatuses.push({ id: adapter.id, ...priorData, source: adapter.name });
        return {
          source: adapter.name,
          jobs: priorCache.jobs.filter((j) => j.source === adapter.name),
        };
      }

      try {
        const raw = await adapter.fetch();
        const jobs = raw
          .filter((j) => isIntern(`${j.title} ${j.description || ''}`))
          .map((j) => normalizeJob(j, adapter.name))
          .filter((job) => job && isIndia(`${job.location} ${job.workMode} ${job.description}`));

        const okStatus = {
          id: adapter.id,
          source: adapter.name,
          status: 'ok',
          lastFetchedAt: startedAt.toISOString(),
          lastSuccessAt: new Date().toISOString(),
          received: raw.length,
          internships: jobs.length,
          requestsTotal: (priorData?.requestsTotal || 0) + 1,
          error: null,
        };
        nextSourceStatuses.push(okStatus);

        if (db) {
          await db.collection('source_status').doc(adapter.id).set(
            {
              source: adapter.name,
              status: 'ok',
              lastFetchedAt: startedAt,
              lastSuccessAt: new Date(),
              received: raw.length,
              internships: jobs.length,
              requestsTotal: (priorData?.requestsTotal || 0) + 1,
              error: null,
            },
            { merge: true }
          ).catch(() => {});
        }
        return { source: adapter.name, jobs };
      } catch (error) {
        const errStatus = {
          id: adapter.id,
          source: adapter.name,
          status: 'error',
          lastFetchedAt: startedAt.toISOString(),
          requestsTotal: (priorData?.requestsTotal || 0) + 1,
          error: error.message.slice(0, 400),
        };
        nextSourceStatuses.push(errStatus);

        if (db) {
          await db.collection('source_status').doc(adapter.id).set(
            {
              source: adapter.name,
              status: 'error',
              lastFetchedAt: startedAt,
              requestsTotal: (priorData?.requestsTotal || 0) + 1,
              error: error.message.slice(0, 400),
            },
            { merge: true }
          ).catch(() => {});
          await db.collection('source_errors').add({
            source: adapter.name,
            message: error.message.slice(0, 1000),
            occurredAt: new Date(),
          }).catch(() => {});
        }
        throw error;
      }
    })
  );

  const records = deduplicate(results.flatMap((r) => (r.status === 'fulfilled' ? r.value.jobs : [])));

  // Always persist real normalized listings to local live cache so search works even if Firestore API is disabled
  await writeLiveCache({ jobs: records, sources: nextSourceStatuses }).catch((err) => {
    console.warn('Could not write live cache:', err.message);
  });

  let firestoreSynced = false;
  let firestoreError = null;
  const now = new Date();

  if (db) {
    try {
      const snapshot = await db.collection('internships').where('status', '==', 'active').get();
      const existing = new Map(snapshot.docs.map((doc) => [doc.id, { ref: doc.ref, data: doc.data() }]));
      const operations = [];
      const ids = new Set(records.map((j) => j.id));

      for (const job of records) {
        const prev = existing.get(job.id)?.data || {};
        const sourceRefs = new Map(
          [...(prev.sourceRefs || []), ...job.sourceRefs].map((r) => [`${r.source}|${r.applyUrl}`, r])
        );
        operations.push({
          ref: db.collection('internships').doc(job.id),
          value: {
            ...job,
            sourceRefs: [...sourceRefs.values()],
            createdAt: prev.createdAt || job.createdAt,
            verificationStatus: prev.verificationStatus || 'unverified',
            verifiedAt: prev.verifiedAt || null,
            verifiedBy: prev.verifiedBy || null,
            updatedAt: now,
          },
        });
      }

      if (results.every((r) => r.status === 'fulfilled')) {
        for (const doc of snapshot.docs) {
          const data = doc.data();
          if (!ids.has(doc.id) && !['Admin', 'Company Submission'].includes(data.source)) {
            operations.push({
              ref: doc.ref,
              value: { status: 'inactive', lastCheckedAt: now, updatedAt: now },
            });
          }
        }
      }

      for (let start = 0; start < operations.length; start += 450) {
        const batch = db.batch();
        for (const op of operations.slice(start, start + 450)) {
          batch.set(op.ref, op.value, { merge: true });
        }
        await batch.commit();
      }

      const summary = {
        sources: results.length,
        sourceErrors: results.filter((r) => r.status === 'rejected').length,
        records: records.length,
        requestedBy,
        completedAt: now,
      };
      await db.collection('system').doc('last_refresh').set(summary);
      firestoreSynced = true;
    } catch (error) {
      firestoreError = error.message;
      console.warn('Firestore sync skipped/failed (live cache still updated):', error.message);
    }
  }

  return {
    sources: results.length,
    sourceErrors: results.filter((r) => r.status === 'rejected').length,
    records: records.length,
    requestedBy,
    firestoreSynced,
    firestoreError,
    completedAt: now,
  };
}
