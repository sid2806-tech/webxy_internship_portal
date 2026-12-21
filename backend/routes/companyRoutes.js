import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { Router } from 'express';
import { getDb } from '../infra/firebase.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const fallbackFile = path.resolve(root, '../data/submissions.json');

export const companyRoutes = Router();

async function saveSubmissionLocally(record) {
  let list = [];
  try {
    list = JSON.parse(await fs.readFile(fallbackFile, 'utf8'));
    if (!Array.isArray(list)) list = [];
  } catch {
    list = [];
  }
  const id = `local-${Date.now().toString(36)}`;
  list.unshift({ id, ...record, submittedAt: record.submittedAt.toISOString() });
  await fs.mkdir(path.dirname(fallbackFile), { recursive: true });
  await fs.writeFile(fallbackFile, JSON.stringify(list.slice(0, 200), null, 2), 'utf8');
  return id;
}

companyRoutes.post('/submissions', asyncHandler(async (req, res) => {
  const b = req.body || {};
  const required = ['title', 'company', 'category', 'location', 'workMode', 'applyUrl', 'contactEmail'];
  for (const key of required) {
    if (typeof b[key] !== 'string' || !b[key].trim()) {
      return res.status(400).json({ error: `Please provide ${key}.` });
    }
  }
  let apply;
  try {
    apply = new URL(b.applyUrl.trim());
  } catch {
    return res.status(400).json({ error: 'Enter a valid application link.' });
  }
  if (apply.protocol !== 'https:') return res.status(400).json({ error: 'Application links must use HTTPS.' });
  if (!/^\S+@\S+\.\S+$/.test(b.contactEmail.trim())) {
    return res.status(400).json({ error: 'Enter a valid contact email.' });
  }

  const record = {
    title: b.title.trim().slice(0, 240),
    company: b.company.trim().slice(0, 180),
    category: b.category.trim().slice(0, 80),
    location: b.location.trim().slice(0, 240),
    workMode: ['Remote', 'Hybrid', 'On-site'].includes(b.workMode) ? b.workMode : 'Not specified',
    stipend: String(b.stipend || 'Not specified').slice(0, 120),
    duration: String(b.duration || 'Not specified').slice(0, 100),
    eligibility: String(b.eligibility || 'Not specified').slice(0, 500),
    skills: Array.isArray(b.skills) ? b.skills.slice(0, 30).map((x) => String(x).slice(0, 60)) : [],
    description: String(b.description || '').slice(0, 5000),
    applyUrl: apply.toString(),
    deadline: b.deadline ? new Date(b.deadline) : null,
    source: 'Company Submission',
    contactEmail: b.contactEmail.trim().slice(0, 180),
    status: 'pending',
    verificationStatus: 'unverified',
    submittedAt: new Date(),
  };

  const db = getDb();
  if (db) {
    try {
      const doc = await db.collection('company_submissions').add(record);
      return res.status(201).json({
        id: doc.id,
        status: 'pending',
        message: 'Submission received. It will appear after admin review.',
      });
    } catch (err) {
      console.warn('Firestore submission write failed, saving to local pending queue:', err.message);
    }
  }

  const id = await saveSubmissionLocally(record);
  res.status(201).json({
    id,
    status: 'pending',
    message: 'Submission received and queued locally for review.',
  });
}));
