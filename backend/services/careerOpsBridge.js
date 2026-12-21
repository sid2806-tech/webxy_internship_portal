import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProviders, resolveProvider } from '../career_ops_providers/providers/_registry.mjs';
import { makeHttpCtx } from '../career_ops_providers/providers/_http.mjs';
import { cleanJob, boardConfigs } from './shared.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const providersDir = path.resolve(root, '../career_ops_providers/providers');
const portalsFile = path.resolve(root, '../data/portals.json');

let providersPromise = null;

export async function getCareerOpsProviders() {
  if (!providersPromise) {
    providersPromise = loadProviders(providersDir);
  }
  return providersPromise;
}

const BOARD_WIDE_IDS = new Set([
  '4dayweek', 'a16z-speedrun-talent', 'arbeitnow', 'builtin', 'careerviet', 'computrabajo',
  'cryptocurrencyjobs', 'echojobs', 'flowxtra', 'generalist-world', 'germantechjobs', 'getonbrd',
  'getro', 'glints', 'hackernews', 'higheredjobs', 'himalayas', 'instahyre', 'internshala',
  'itjobs', 'itviec', 'jobbankca', 'jobicy', 'jobindex', 'jobscz', 'jobspresso', 'jobstreet',
  'justjoin', 'kalibrr', 'kariyer', 'landingjobs', 'larajobs', 'manfred', 'mycareersfuture',
  'netempregos', 'nodesk', 'nofluffjobs', 'occ', 'platsbanken', 'pracecz', 'pythonorg',
  'remote-com', 'remoteok', 'remotive', 'remotli', 'schoolspring', 'senjob', 'solidjobs',
  'startup-jobs', 'techinasia', 'telegram-channel', 'thehub', 'themuse', 'vdab', 'wellfound',
  'weworkremotely', 'workingnomads', 'yourator',
]);

const DIRECT_COMPANY_IDS = new Set([
  'aldi-nord', 'alibaba', 'amazon', 'apple', 'atlassian', 'bwi', 'dassault', 'deel',
  'deutschebahn', 'epam', 'ethz', 'feishu-jobs', 'garena', 'goldman', 'google',
  'hecklerkoch', 'ibm', 'meituan', 'rheinmetall', 'tencent', 'tiktok', 'tkms',
]);

const RETIRED_IDS = new Set(['agentic-jobs', 'echojobs', 'themuse']);

const INDIA_HIGHLIGHT_IDS = new Set([
  'internshala', 'instahyre', 'darwinbox', 'keka', 'zoho-recruit', 'turbohire', 'ripplehire',
  'glints', 'techinasia', 'himalayas', 'jobicy', 'remoteok', 'greenhouse', 'lever', 'ashby',
  'workday', 'smartrecruiters', 'amazon', 'google', 'apple', 'atlassian',
]);

// Default zero-auth public job boards enabled automatically out of the box
export const DEFAULT_PUBLIC_BOARDS = [
  { id: 'remoteok', name: 'RemoteOK', provider: 'remoteok', minIntervalMs: 3600000 },
  { id: 'workingnomads', name: 'Working Nomads', provider: 'workingnomads', minIntervalMs: 3600000 },
  { id: '4dayweek', name: '4 Day Week', provider: '4dayweek', max_pages: 2, minIntervalMs: 3600000 },
  { id: 'weworkremotely', name: 'We Work Remotely', provider: 'weworkremotely', minIntervalMs: 3600000 },
  { id: 'nodesk', name: 'NoDesk', provider: 'nodesk', minIntervalMs: 3600000 },
  { id: 'hackernews', name: 'Hacker News Hiring', provider: 'hackernews', minIntervalMs: 3600000 },
  { id: 'getonbrd', name: 'Get on Board', provider: 'getonbrd', minIntervalMs: 3600000 },
  { id: 'techinasia', name: 'Tech in Asia', provider: 'techinasia', max_pages: 1, minIntervalMs: 3600000 },
  { id: 'internshala', name: 'Internshala', provider: 'internshala', searchKeywords: 'intern', max_pages: 2, minIntervalMs: 3600000 },
  {
    id: 'wellfound',
    name: 'Wellfound (India)',
    provider: 'wellfound',
    wellfound: { locations: ['india'], max_companies: 6 },
    max_pages: 1,
    minIntervalMs: 3600000,
  },
];

function mapCareerOpsJob(raw, fallbackCompany = '') {
  if (!raw || typeof raw !== 'object') return null;
  const location =
    raw.location ||
    (Array.isArray(raw.locations) ? raw.locations.filter(Boolean).join(', ') : '') ||
    (raw.isRemote ? 'Remote' : '');
  const work = raw.isRemote
    ? 'Remote'
    : /remote/i.test(String(raw.workplaceType || ''))
    ? 'Remote'
    : /hybrid/i.test(String(raw.workplaceType || ''))
    ? 'Hybrid'
    : /onsite|on[- ]site/i.test(String(raw.workplaceType || ''))
    ? 'On-site'
    : '';

  return cleanJob({
    title: raw.title,
    company: raw.company || fallbackCompany || 'Company',
    location,
    applyUrl: raw.url,
    sourceUrl: raw.url,
    description: raw.description || '',
    postedAt: raw.postedAt || null,
    salary: raw.salary || '',
    skills: Array.isArray(raw.skills) ? raw.skills : [],
    category: raw.department || '',
    work,
  });
}

function normalizeBoardEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  // Support legacy CAREER_BOARDS_JSON shape: { type, company, token, logo }
  if (raw.type && raw.token && !raw.careers_url) {
    const t = String(raw.type).toLowerCase();
    const token = encodeURIComponent(String(raw.token));
    const urlByType = {
      greenhouse: `https://boards.greenhouse.io/${token}`,
      lever: `https://jobs.lever.co/${token}`,
      ashby: `https://jobs.ashbyhq.com/${token}`,
      workable: `https://apply.workable.com/${token}`,
      bamboohr: `https://${token}.bamboohr.com/careers`,
      breezy: `https://${token}.breezy.hr`,
      recruitee: `https://${token}.recruitee.com`,
      teamtailor: `https://${token}.teamtailor.com`,
      pinpoint: `https://${token}.pinpointhq.com`,
      dover: `https://app.dover.com/jobs/${token}`,
    };
    return {
      id: raw.id || `${t}-${raw.token}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      name: raw.company || raw.name || raw.token,
      provider: t,
      careers_url: urlByType[t] || '',
      logo: raw.logo || '',
    };
  }
  const id =
    raw.id ||
    `${raw.provider || 'board'}-${raw.name || raw.careers_url || 'custom'}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64);
  return {
    ...raw,
    id,
    name: raw.name || raw.company || raw.provider || 'Custom Board',
  };
}

export async function readCustomPortals() {
  try {
    const raw = await fs.readFile(portalsFile, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function writeCustomPortals(list) {
  await fs.mkdir(path.dirname(portalsFile), { recursive: true });
  await fs.writeFile(portalsFile, JSON.stringify(list, null, 2), 'utf8');
}

export async function addCustomPortal(rawEntry) {
  const providers = await getCareerOpsProviders();
  const entry = normalizeBoardEntry(rawEntry);
  if (!entry || (!entry.careers_url && !entry.provider && !entry.api)) {
    throw new Error('Provide a company careers URL or explicit provider id.');
  }
  const resolved = resolveProvider(entry, providers, { skipIds: ['local-parser'] });
  if (!resolved) {
    throw new Error('No matching Career-Ops provider matched that URL. Try selecting the provider explicitly.');
  }
  if (resolved.error) {
    throw new Error(resolved.error);
  }
  const savedEntry = {
    ...entry,
    provider: resolved.provider.id,
    addedAt: new Date().toISOString(),
  };
  const existing = await readCustomPortals();
  const next = [savedEntry, ...existing.filter((x) => x.id !== savedEntry.id)];
  await writeCustomPortals(next);
  return { entry: savedEntry, providerId: resolved.provider.id };
}

export async function removeCustomPortal(id) {
  const existing = await readCustomPortals();
  const next = existing.filter((x) => x.id !== id);
  await writeCustomPortals(next);
  return { removed: existing.length !== next.length };
}

export async function fetchFromProviderEntry(entry) {
  const providers = await getCareerOpsProviders();
  const resolved = resolveProvider(entry, providers, { skipIds: ['local-parser'] });
  if (!resolved || resolved.error) {
    throw new Error(resolved?.error || `No provider resolved for ${entry.name || entry.provider}`);
  }
  const ctx = {
    ...makeHttpCtx({ timeoutMs: Number(process.env.SOURCE_TIMEOUT_MS || 12000) }),
    maxPages: entry.max_pages || 2,
  };
  const rawJobs = await resolved.provider.fetch(entry, ctx);
  return {
    providerId: resolved.provider.id,
    jobs: (Array.isArray(rawJobs) ? rawJobs : [])
      .map((j) => mapCareerOpsJob(j, entry.name))
      .filter(Boolean),
  };
}

/**
 * Build adapters for built-in public boards + user/env configured ATS & company boards.
 * Skips greenhouse/lever/ashby when already covered by native services unless custom URLs are given,
 * and skips himalayas/jobicy/arbeitnow/remotive which already have dedicated services.
 */
export async function buildCareerOpsAdapters() {
  const providers = await getCareerOpsProviders();
  const customPortals = await readCustomPortals();
  const envBoards = boardConfigs()
    .map(normalizeBoardEntry)
    .filter((b) => b && !['greenhouse', 'lever', 'ashby'].includes(b.provider));

  const allEntries = [...DEFAULT_PUBLIC_BOARDS, ...envBoards, ...customPortals];
  const seenIds = new Set();
  const adapters = [];

  for (const entry of allEntries) {
    if (!entry?.id || seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    const resolved = resolveProvider(entry, providers, { skipIds: ['local-parser'] });
    if (!resolved || resolved.error) continue;

    adapters.push({
      id: `co_${entry.id}`,
      name: entry.name,
      minIntervalMs: entry.minIntervalMs || 3600000,
      enabled: () => entry.enabled !== false,
      async fetch() {
        const ctx = {
          ...makeHttpCtx({ timeoutMs: Number(process.env.SOURCE_TIMEOUT_MS || 12000) }),
          maxPages: entry.max_pages || 2,
        };
        const rawJobs = await resolved.provider.fetch(entry, ctx);
        return (Array.isArray(rawJobs) ? rawJobs : [])
          .map((j) => mapCareerOpsJob(j, entry.name))
          .filter(Boolean);
      },
    });
  }

  return adapters;
}

export async function getProviderCatalog() {
  const providers = await getCareerOpsProviders();
  const customPortals = await readCustomPortals();
  const defaultBoardSet = new Set(DEFAULT_PUBLIC_BOARDS.map((b) => b.provider));

  const list = [...providers.keys()].sort().map((id) => {
    const category = RETIRED_IDS.has(id)
      ? 'retired'
      : BOARD_WIDE_IDS.has(id)
      ? 'job_board'
      : DIRECT_COMPANY_IDS.has(id)
      ? 'company'
      : 'ats';
    return {
      id,
      category,
      indiaPopular: INDIA_HIGHLIGHT_IDS.has(id),
      enabledByDefault: defaultBoardSet.has(id) || id === 'himalayas' || id === 'jobicy',
    };
  });

  return {
    totalProviders: list.length,
    counts: {
      job_board: list.filter((p) => p.category === 'job_board').length,
      ats: list.filter((p) => p.category === 'ats').length,
      company: list.filter((p) => p.category === 'company').length,
      retired: list.filter((p) => p.category === 'retired').length,
    },
    providers: list,
    defaultBoards: DEFAULT_PUBLIC_BOARDS.map((b) => ({ id: b.id, name: b.name, provider: b.provider })),
    customBoards: customPortals,
  };
}
