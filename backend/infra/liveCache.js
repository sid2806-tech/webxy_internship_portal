import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const cacheDir = path.resolve(root, '../data');
const cacheFile = path.join(cacheDir, 'live-cache.json');

/**
 * Read persisted real-source internship cache used when Firestore is unconfigured or disabled.
 */
export async function readLiveCache() {
  try {
    const raw = await fs.readFile(cacheFile, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      updatedAt: parsed.updatedAt || null,
    };
  } catch {
    return { jobs: [], sources: [], updatedAt: null };
  }
}

/**
 * Persist normalized real-source internships and adapter statuses to disk.
 */
export async function writeLiveCache({ jobs = [], sources = [] }) {
  await fs.mkdir(cacheDir, { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    jobs: jobs.map(serializeDates),
    sources,
  };
  await fs.writeFile(cacheFile, JSON.stringify(payload, null, 2), 'utf8');
  return payload;
}

/**
 * Look up a single internship by ID from the local live cache.
 */
export async function findCachedInternship(id) {
  const { jobs } = await readLiveCache();
  return jobs.find((j) => j.id === id) || null;
}

function serializeDates(job) {
  const copy = { ...job };
  for (const key of ['createdAt', 'updatedAt', 'postedAt', 'deadline', 'lastCheckedAt', 'verifiedAt']) {
    const val = copy[key];
    if (val instanceof Date) copy[key] = val.toISOString();
    else if (val?.toDate) copy[key] = val.toDate().toISOString();
  }
  return copy;
}
