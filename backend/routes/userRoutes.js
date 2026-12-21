import { asyncHandler } from '../middleware/asyncHandler.js';
import { Router } from 'express';
import { requireUser } from '../middleware/auth.js';

export const userRoutes = Router();
userRoutes.use(requireUser);

userRoutes.get('/session', asyncHandler(async (req, res) => {
  const [admin, profile] = await Promise.all([
    req.db.collection('admins').doc(req.user.uid).get(),
    req.db.collection('users').doc(req.user.uid).get(),
  ]);
  const p = profile.data() || {};
  res.json({
    uid: req.user.uid,
    email: req.user.email || '',
    name: p.name || req.user.name || '',
    degree: p.degree || '',
    skills: p.skills || [],
    categories: p.categories || [],
    targetRoles: p.targetRoles || [],
    cvText: p.cvText || '',
    projects: p.projects || '',
    minStipend: p.minStipend || '',
    preferredMode: p.preferredMode || 'all',
    role: admin.exists && admin.data()?.active !== false ? 'admin' : 'student',
  });
}));

userRoutes.get('/profile', asyncHandler(async (req, res) => {
  const doc = await req.db.collection('users').doc(req.user.uid).get();
  res.json({
    profile: doc.exists
      ? doc.data()
      : {
          email: req.user.email || '',
          name: req.user.name || '',
          degree: '',
          skills: [],
          categories: [],
          targetRoles: [],
          cvText: '',
          projects: '',
          minStipend: '',
          preferredMode: 'all',
        },
  });
}));

userRoutes.put('/profile', asyncHandler(async (req, res) => {
  const b = req.body || {};
  const profile = {
    name: String(b.name || '').slice(0, 120),
    degree: String(b.degree || '').slice(0, 120),
    skills: Array.isArray(b.skills) ? b.skills.slice(0, 40).map((x) => String(x).slice(0, 60)) : [],
    categories: Array.isArray(b.categories) ? b.categories.slice(0, 12).map((x) => String(x).slice(0, 80)) : [],
    targetRoles: Array.isArray(b.targetRoles) ? b.targetRoles.slice(0, 12).map((x) => String(x).slice(0, 80)) : [],
    cvText: String(b.cvText || '').slice(0, 12000),
    projects: String(b.projects || '').slice(0, 3000),
    minStipend: String(b.minStipend || '').slice(0, 20),
    preferredMode: ['all', 'Remote', 'Hybrid', 'On-site'].includes(b.preferredMode) ? b.preferredMode : 'all',
    updatedAt: new Date(),
  };
  await req.db.collection('users').doc(req.user.uid).set(profile, { merge: true });
  res.json({ profile });
}));

userRoutes.post('/applications/:id', asyncHandler(async (req, res) => {
  const status = ['interested', 'applied', 'interviewing', 'offer', 'closed'].includes(req.body?.status)
    ? req.body.status
    : 'applied';
  await req.db
    .collection('users')
    .doc(req.user.uid)
    .collection('applications')
    .doc(req.params.id)
    .set({ status, updatedAt: new Date() }, { merge: true });
  res.json({ status });
}));

userRoutes.get('/applications', asyncHandler(async (req, res) => {
  const docs = await req.db.collection('users').doc(req.user.uid).collection('applications').get();
  res.json({ applications: docs.docs.map((d) => ({ id: d.id, ...d.data() })) });
}));
