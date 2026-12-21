const PROFILE_KEY = 'webxy-student-profile-v1';
const LOCAL_TRACKER_KEY = 'webxy-local-tracker-v1';
const LOCAL_SAVED_KEY = 'webxy-local-saved-v1';

const DEFAULT_PROFILE = {
  name: '',
  email: '',
  phone: '',
  location: '',
  linkedin: '',
  github: '',
  degree: '',
  targetRole: '',
  summary: '',
  skills: [],
  targetRoles: [],
  cvText: '',
  projects: '',
  experienceText: '',
  educationText: '',
  achievementsText: '',
  minStipend: '',
  preferredMode: 'all',
};

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

export function loadLocalProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    return { ...DEFAULT_PROFILE, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveLocalProfile(profile) {
  const next = { ...DEFAULT_PROFILE, ...profile };
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function loadLocalSaved() {
  try {
    const raw = localStorage.getItem(LOCAL_SAVED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toggleLocalSaved(jobId) {
  const cur = loadLocalSaved();
  const exists = cur.includes(jobId);
  const next = exists ? cur.filter((id) => id !== jobId) : [...cur, jobId];
  try {
    localStorage.setItem(LOCAL_SAVED_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return { saved: next, isNowSaved: !exists };
}

export function loadLocalTracker() {
  try {
    const raw = localStorage.getItem(LOCAL_TRACKER_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

export function saveLocalTrackerStatus(jobId, status) {
  const tracker = loadLocalTracker();
  tracker[jobId] = { status, updatedAt: new Date().toISOString() };
  try {
    localStorage.setItem(LOCAL_TRACKER_KEY, JSON.stringify(tracker));
  } catch {
    // ignore
  }
  return tracker;
}

/**
 * Lightweight client-side fit indicator for listing cards before full backend evaluation.
 */
export function computeQuickCardFit(job, profile) {
  const skills = Array.isArray(profile?.skills) ? profile.skills.filter(Boolean) : [];
  const cvLower = `${profile?.cvText || ''} ${profile?.projects || ''}`.toLowerCase();
  const hasProfile = skills.length > 0 || cvLower.trim().length > 15;
  if (!hasProfile) return null;

  const jobSkills = Array.isArray(job?.skills) ? job.skills.filter(Boolean) : [];
  const haystack = `${job?.title || ''} ${job?.category || ''} ${job?.cleanDescription || job?.description || ''} ${jobSkills.join(' ')}`.toLowerCase();

  let matched = 0;
  for (const s of skills) {
    if (haystack.includes(String(s).toLowerCase())) matched += 1;
  }

  let jobSkillHits = 0;
  for (const js of jobSkills) {
    const l = String(js).toLowerCase();
    if (skills.some((s) => s.toLowerCase() === l) || cvLower.includes(l)) {
      jobSkillHits += 1;
    }
  }

  const denom = Math.max(1, jobSkills.length || Math.min(skills.length, 4));
  const ratio = Math.min(1, (jobSkills.length ? jobSkillHits : matched) / denom);
  let score = 2.6 + ratio * 2.1;

  if (profile?.preferredMode && profile.preferredMode !== 'all') {
    if (String(job?.workMode || '').toLowerCase() === profile.preferredMode.toLowerCase()) score += 0.2;
  }
  if (profile?.minStipend && Number(job?.stipendMin || 0) > 0) {
    if (Number(job.stipendMin) < Number(profile.minStipend)) score -= 0.5;
    else score += 0.1;
  }

  score = Number(Math.min(5, Math.max(1, score)).toFixed(1));
  const band = score >= 4.5 ? 'Strong apply' : score >= 4.0 ? 'Apply' : score >= 3.0 ? 'Consider' : 'Low fit';
  return { score, band, matchedCount: jobSkills.length ? jobSkillHits : matched };
}
