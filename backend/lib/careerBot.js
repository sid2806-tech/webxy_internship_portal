import { assessPostingSignals, guardPostingText } from './postingGuard.js';

/**
 * Career Bot Skills & Requirement Engine
 * Adapted from career-ops (`modes/oferta.md`, `modes/_shared.md`, `web/src/lib/machine-summary.mjs`)
 * and ai-job-search (`04-job-evaluation.md`, `10-echo-traps.md`).
 *
 * Source-of-truth rule: never fabricate skills, metrics, or project claims not present
 * in the student's profile, CV text, or declared projects.
 */

const SKILL_PATTERNS = [
  'JavaScript', 'TypeScript', 'React', 'Next.js', 'Node.js', 'Express', 'Python', 'Java',
  'Spring Boot', 'C++', 'C#', 'Go', 'Rust', 'SQL', 'PostgreSQL', 'MySQL', 'MongoDB',
  'Firebase', 'Firestore', 'AWS', 'GCP', 'Azure', 'Docker', 'Kubernetes', 'Git',
  'REST API', 'GraphQL', 'HTML', 'CSS', 'Tailwind', 'Redux', 'Machine Learning',
  'Deep Learning', 'PyTorch', 'TensorFlow', 'NLP', 'LLM', 'RAG', 'LangChain',
  'Pandas', 'NumPy', 'Power BI', 'Tableau', 'Excel', 'Figma', 'UI/UX', 'Cybersecurity',
  'Linux', 'CI/CD', 'Playwright', 'Testing', 'Pharmacovigilance', 'Clinical Research',
  'Regulatory Affairs', 'Quality Assurance', 'HPLC', 'Medical Writing', 'SEO',
  'Content Marketing', 'Google Analytics', 'Financial Modeling', 'Accounting', 'AutoCAD',
  'SolidWorks', 'MATLAB', 'Embedded Systems', 'VLSI', 'Communication', 'Problem Solving',
];

const CRITICAL_CUE_RE = /\b(?:must[- ]have|required|mandatory|essential|minimum|strong\s+knowledge\s+of|proficiency\s+in|hands-on\s+experience\s+(?:with|in))\b/i;
const PREFERRED_CUE_RE = /\b(?:nice\s+to\s+have|preferred|bonus|plus|good\s+to\s+have|optional|exposure\s+to|familiarity\s+with)\b/i;
const REQUIREMENT_SECTION_RE = /(?:requirements|qualifications|what\s+you\s+bring|skills\s+required|eligibility|who\s+you\s+are|must\s+have)/i;
const PREFERRED_SECTION_RE = /(?:nice\s+to\s+have|preferred|bonus|good\s+to\s+have)/i;

const ECHO_VOICE_WORDS = [
  'messy', 'synergy', 'leverage', 'ninja', 'rockstar', 'wizard', 'guru',
  'hit the ground running', 'wear many hats', 'fast-paced environment',
  'move fast', 'delight customers', 'passionate about', 'self-starter',
  'dynamic team', 'cutting-edge', 'game-changer', 'disruptive',
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'will', 'your', 'you',
  'are', 'have', 'has', 'our', 'work', 'team', 'role', 'intern', 'internship',
  'looking', 'join', 'using', 'into', 'about', 'experience', 'knowledge',
  'skills', 'ability', 'strong', 'good', 'basic', 'understanding', 'including',
  'such', 'within', 'across', 'support', 'help', 'build', 'develop', 'create',
  'based', 'remote', 'india', 'hybrid', 'onsite', 'stipend', 'month', 'months',
  'per', 'year', 'years', 'degree', 'student', 'students', 'candidate',
]);

export const BOT_SKILLS_CATALOG = [
  {
    id: 'evaluate',
    command: '/evaluate',
    alias: 'oferta',
    name: 'Requirement & Fit Matrix',
    summary: 'Extracts critical/high/preferred JD requirements, scores 5 fit dimensions (1-5), and runs legitimacy + geo-mismatch checks.',
  },
  {
    id: 'research',
    command: '/research',
    alias: 'deep',
    name: 'Deep Job & Company Research',
    summary: 'Uses DeepSeek AI (with Career-Ops fallback) to analyze role reality, tech stack, positioning strategy, and diligence checks.',
  },
  {
    id: 'ats',
    command: '/ats',
    alias: 'ats',
    name: 'ATS Keywords & Echo Guard',
    summary: 'Checks hard keyword coverage against your profile/CV and detects copied JD phrases or AI clichés (echo traps).',
  },
  {
    id: 'cover',
    command: '/cover',
    alias: 'cover',
    name: 'Tailored Cover Note',
    summary: 'Drafts a concise, grounded application note using only your real skills and CV facts.',
  },
  {
    id: 'email',
    command: '/email',
    alias: 'email',
    name: 'Formal Application Email',
    summary: 'Generates a structured application email with subject line and bulleted proof points from your profile.',
  },
  {
    id: 'outreach',
    command: '/outreach',
    alias: 'contacto',
    name: 'Recruiter / Hiring Manager DM',
    summary: 'Writes a short, direct LinkedIn or email outreach message under 100 words.',
  },
  {
    id: 'interview',
    command: '/interview',
    alias: 'interview-prep',
    name: 'Interview Prep & Red-Flag Pack',
    summary: 'Generates screening questions weighted by requirement importance (prove-it, show-depth, gap-plan) plus interviewer red-flag questions.',
  },
  {
    id: 'upskill',
    command: '/upskill',
    alias: 'upskill',
    name: 'Skill Gap Radar',
    summary: 'Scans active listings to rank the highest-leverage missing skills holding back your fit scores.',
  },
  {
    id: 'compare',
    command: '/compare',
    alias: 'ofertas',
    name: 'Compare Shortlisted Roles',
    summary: 'Ranks multiple internships side by side on fit score, stipend, work mode, and missing critical requirements.',
  },
];

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeSkillTerm(term) {
  return String(term || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function extractSkillMentions(text = '') {
  const found = [];
  for (const skill of SKILL_PATTERNS) {
    const pattern = skill.length <= 3 || /[^a-z0-9]/i.test(skill)
      ? new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(skill)}(?:$|[^a-z0-9])`, 'i')
      : new RegExp(`\\b${escapeRegExp(skill)}\\b`, 'i');
    if (pattern.test(text)) found.push(skill);
  }
  return found;
}

function buildStudentCorpus(profile = {}) {
  const skills = Array.isArray(profile.skills) ? profile.skills.filter(Boolean) : [];
  const targetRoles = Array.isArray(profile.targetRoles) ? profile.targetRoles.filter(Boolean) : [];
  const parts = [
    profile.name || '',
    profile.degree || '',
    skills.join(', '),
    targetRoles.join(', '),
    profile.cvText || '',
    profile.projects || '',
  ];
  return {
    skills,
    skillsLower: skills.map(normalizeSkillTerm),
    targetRoles,
    corpus: parts.join('\n').toLowerCase(),
    hasProfileData: skills.length > 0 || Boolean((profile.cvText || '').trim()) || Boolean((profile.projects || '').trim()),
  };
}

function matchRequirementAgainstStudent(reqText, keywords, student) {
  if (!student.hasProfileData) {
    return {
      match: 'partial',
      evidence: 'Add your skills or CV text in Profile to verify this requirement.',
    };
  }

  const reqLower = reqText.toLowerCase();
  const termsToCheck = keywords.length > 0 ? keywords : extractSignificantTokens(reqLower);
  const matchedTerms = [];
  const missingTerms = [];

  for (const term of termsToCheck) {
    const t = normalizeSkillTerm(term);
    if (!t) continue;
    const inSkills = student.skillsLower.some((s) => s === t || s.includes(t) || t.includes(s));
    const inCorpus = student.corpus.includes(t);
    if (inSkills || inCorpus) matchedTerms.push(term);
    else missingTerms.push(term);
  }

  // Fallback check on whole requirement keywords if none of SKILL_PATTERNS hit
  if (termsToCheck.length === 0) {
    const tokens = extractSignificantTokens(reqLower).slice(0, 4);
    const hits = tokens.filter((tk) => student.corpus.includes(tk));
    if (hits.length >= Math.max(1, Math.ceil(tokens.length * 0.6))) {
      return { match: 'strong', evidence: `Profile mentions: ${hits.join(', ')}` };
    }
    if (hits.length > 0) {
      return { match: 'partial', evidence: `Partial overlap (${hits.join(', ')}); clarify concrete proof.` };
    }
    return { match: 'missing', evidence: 'Not found in your saved skills or CV text.' };
  }

  if (matchedTerms.length === termsToCheck.length) {
    return { match: 'strong', evidence: `Backed by profile: ${matchedTerms.join(', ')}` };
  }
  if (matchedTerms.length > 0) {
    return {
      match: 'partial',
      evidence: `Have ${matchedTerms.join(', ')}; missing ${missingTerms.join(', ')}`,
    };
  }
  return {
    match: 'missing',
    evidence: `Missing ${missingTerms.join(', ')} in saved profile/CV`,
  };
}

function extractSignificantTokens(text = '') {
  return [...new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9+#./-]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w))
  )];
}

/**
 * Two-pass JD requirement extractor (Block B from career-ops `modes/oferta.md`).
 * Pass 1: Extract requirements, importance band, and evidence tier from JD alone.
 * Pass 2: Match against student profile without changing JD importance.
 */
export function extractRequirements(job = {}, cleanText = '', profile = {}) {
  const student = buildStudentCorpus(profile);
  const rawLines = String(cleanText || job.description || '')
    .split(/\n+/)
    .flatMap((line) => {
      const trimmed = line.replace(/^[\s•\-–—*\d.)]+/, '').trim();
      if (!trimmed) return [];
      const sentences = trimmed.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
      return sentences.length > 1 ? sentences : [trimmed];
    });

  let inPreferredSection = false;
  let inRequirementSection = false;
  const rows = [];
  const seen = new Set();

  // Seed with explicit structured job.skills first (JD metadata)
  const listedSkills = Array.isArray(job.skills) ? job.skills.filter(Boolean) : [];
  for (const sk of listedSkills.slice(0, 8)) {
    const key = normalizeSkillTerm(sk);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const matched = matchRequirementAgainstStudent(sk, [sk], student);
    rows.push({
      requirement: sk,
      keywords: [sk],
      importance: 'high',
      tier: 'structural',
      jdSignal: 'Listed in job skills metadata',
      ...matched,
    });
  }

  for (const line of rawLines) {
    if (line.length < 14) continue;
    const lineSkills = extractSkillMentions(line);
    if (lineSkills.length === 0 && /\b(?:days?\s+(?:a|per)\s+week\s+in\s+(?:the\s+)?office|in[- ]office\s+required|onsite\s+required)\b/i.test(line)) {
      continue;
    }
    const looksLikeHeader = lineSkills.length === 0 && line.length < 48 && (line.endsWith(':') || !/[.!?]$/.test(line));
    if (looksLikeHeader && PREFERRED_SECTION_RE.test(line)) {
      inPreferredSection = true;
      inRequirementSection = false;
      continue;
    }
    if (looksLikeHeader && REQUIREMENT_SECTION_RE.test(line)) {
      inRequirementSection = true;
      inPreferredSection = false;
      continue;
    }
    const looksLikeReq =
      CRITICAL_CUE_RE.test(line) ||
      PREFERRED_CUE_RE.test(line) ||
      inRequirementSection ||
      inPreferredSection ||
      lineSkills.length > 0 ||
      /\b(?:b\.?tech|b\.?e|b\.?pharm|m\.?pharm|pharm\.?d|degree|cgpa|duration|months?|stipend|knowledge|familiar|build|develop|analyze|design|clinical|research)\b/i.test(line);

    if (!looksLikeReq) continue;

    // Pass 1: determine importance & evidence tier from JD text alone
    let importance = 'meaningful';
    let tier = 'structural';
    let jdSignal = inRequirementSection ? 'Requirements section' : 'Role description';

    if (CRITICAL_CUE_RE.test(line)) {
      importance = 'critical';
      tier = 'stated';
      jdSignal = line.slice(0, 140);
    } else if (PREFERRED_CUE_RE.test(line) || inPreferredSection) {
      importance = 'preferred';
      tier = PREFERRED_CUE_RE.test(line) ? 'stated' : 'structural';
      jdSignal = PREFERRED_CUE_RE.test(line) ? line.slice(0, 140) : 'Preferred section';
    } else if (inRequirementSection || lineSkills.length >= 2) {
      importance = 'high';
      tier = 'structural';
      jdSignal = inRequirementSection ? 'Listed under Requirements' : 'Core technical stack in JD';
    } else if (lineSkills.length === 1) {
      importance = 'meaningful';
      tier = 'structural';
    } else {
      importance = 'meaningful';
      tier = 'inferred';
      jdSignal = '—';
    }

    // Gate from oferta.md: inferred can never be critical or high
    if (tier === 'inferred' && (importance === 'critical' || importance === 'high')) {
      importance = 'meaningful';
    }

    const summaryLabel = line.length > 110 ? `${line.slice(0, 107).trim()}...` : line;
    const dedupKey = normalizeSkillTerm(summaryLabel.slice(0, 48));
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    // Pass 2: match against student profile
    const matched = matchRequirementAgainstStudent(line, lineSkills, student);
    rows.push({
      requirement: summaryLabel,
      keywords: lineSkills,
      importance,
      tier,
      jdSignal,
      ...matched,
    });
  }

  // Ensure every extracted skill from text is represented if description had dense prose
  for (const sk of extractSkillMentions(cleanText)) {
    const key = normalizeSkillTerm(sk);
    if (seen.has(key) || rows.some((r) => r.keywords.some((k) => normalizeSkillTerm(k) === key))) continue;
    seen.add(key);
    const matched = matchRequirementAgainstStudent(sk, [sk], student);
    rows.push({
      requirement: sk,
      keywords: [sk],
      importance: 'meaningful',
      tier: 'structural',
      jdSignal: 'Mentioned in role text',
      ...matched,
    });
  }

  const rankImportance = { critical: 0, high: 1, meaningful: 2, preferred: 3, low_signal: 4 };
  const rankMatch = { missing: 0, partial: 1, strong: 2 };

  // Sort: importance descending, then unmet before met within a band (career-ops rule)
  rows.sort((a, b) => {
    const impDiff = rankImportance[a.importance] - rankImportance[b.importance];
    if (impDiff !== 0) return impDiff;
    return (rankMatch[a.match] ?? 1) - (rankMatch[b.match] ?? 1);
  });

  const criticalAndHigh = rows.filter((r) => r.importance === 'critical' || r.importance === 'high');
  const capped = criticalAndHigh.length >= 12 ? criticalAndHigh : rows.slice(0, 12);
  const droppedCount = Math.max(0, rows.length - capped.length);

  const gaps = capped
    .filter((r) => r.match === 'missing' || r.match === 'partial')
    .slice(0, 6)
    .map((r) => ({
      requirement: r.requirement,
      keywords: r.keywords || [],
      importance: r.importance,
      match: r.match,
      hardBlocker: r.importance === 'critical' && r.match === 'missing',
      interviewRisk:
        r.importance === 'critical' || r.importance === 'high'
          ? `High likelihood of screening questions on "${r.keywords.join(', ') || r.requirement.slice(0, 45)}".`
          : 'Secondary requirement; unlikely to disqualify alone.',
      mitigation:
        r.match === 'partial'
          ? `Highlight adjacent coursework/projects using ${r.keywords[0] || 'this area'} and review core concepts before applying.`
          : `Build a small proof-of-work demo or document hands-on fundamentals in ${r.keywords[0] || 'this topic'} before the interview.`,
    }));

  return { rows: capped, totalExtracted: rows.length, droppedCount, gaps };
}

/**
 * Full Career-Ops A-H Job Evaluation for an internship or pasted JD.
 */
export function evaluateInternship(job = {}, profile = {}) {
  const guard = guardPostingText(job.description || '');
  const cleanText = guard.cleanText;
  const postingSignals = assessPostingSignals(job, cleanText, guard);
  const reqAnalysis = extractRequirements(job, cleanText, profile);
  const student = buildStudentCorpus(profile);

  // Dimension 1: CV / Skills Match (1-5)
  const reqs = reqAnalysis.rows;
  let cvScore = 3.0;
  if (!student.hasProfileData) {
    cvScore = 3.0;
  } else if (reqs.length > 0) {
    const weights = { critical: 3, high: 2, meaningful: 1.2, preferred: 0.7 };
    let totalW = 0;
    let earnedW = 0;
    for (const r of reqs) {
      const w = weights[r.importance] || 1;
      totalW += w;
      if (r.match === 'strong') earnedW += w;
      else if (r.match === 'partial') earnedW += w * 0.5;
    }
    const ratio = totalW > 0 ? earnedW / totalW : 0.5;
    cvScore = Number((1 + ratio * 4).toFixed(1));
  }

  // Dimension 2: North Star / Target Role Alignment (1-5)
  let roleScore = 3.5;
  const titleAndCat = `${job.title || ''} ${job.category || ''} ${cleanText.slice(0, 400)}`.toLowerCase();
  if (student.targetRoles.length > 0) {
    const hit = student.targetRoles.some((tr) => titleAndCat.includes(tr.toLowerCase()));
    roleScore = hit ? 4.8 : 2.6;
  } else if (student.skillsLower.length > 0) {
    const skillHit = student.skillsLower.some((s) => titleAndCat.includes(s));
    roleScore = skillHit ? 4.3 : 3.1;
  }

  // Dimension 3: Compensation & Value (1-5)
  let compScore = 3.2;
  const stipendVal = Number(job.stipendMin || 0);
  const minWanted = Number(profile.minStipend || 0);
  if (/unpaid/i.test(String(job.stipend || '') + ' ' + cleanText)) {
    compScore = 2.0;
  } else if (stipendVal > 0) {
    if (minWanted > 0 && stipendVal < minWanted) compScore = 2.2;
    else if (stipendVal >= 25000) compScore = 4.8;
    else if (stipendVal >= 12000) compScore = 4.2;
    else compScore = 3.5;
  }

  // Dimension 4: Culture / Work-mode Logistics (1-5)
  let cultureScore = 3.6;
  if (postingSignals.geoMismatch) {
    cultureScore = 2.0;
  } else if (profile.preferredMode && profile.preferredMode !== 'all') {
    const modeMatch = String(job.workMode || '').toLowerCase() === String(profile.preferredMode).toLowerCase();
    cultureScore = modeMatch ? 4.7 : String(job.workMode) === 'Not specified' ? 3.2 : 2.3;
  } else if (/remote/i.test(String(job.workMode || ''))) {
    cultureScore = 4.3;
  }

  // Dimension 5: Legitimacy / Red Flags (1-5)
  const legitimacyScore =
    postingSignals.tier === 'Suspicious' ? 1.5 : postingSignals.tier === 'Proceed with Caution' ? 3.2 : 4.7;

  // Global Score (1.0 - 5.0) & Score Band from career-ops `lib/score-action.mjs`
  let globalScore = Number(
    (
      cvScore * 0.42 +
      roleScore * 0.22 +
      compScore * 0.14 +
      cultureScore * 0.12 +
      legitimacyScore * 0.10
    ).toFixed(1)
  );
  globalScore = Math.min(5, Math.max(1, globalScore));

  let decision = 'Consider';
  let bandLabel = 'Maybe';
  if (postingSignals.tier === 'Suspicious' || postingSignals.eligibilityFlag.status === 'restricted') {
    decision = postingSignals.tier === 'Suspicious' ? 'Research first' : 'Skip';
    bandLabel = decision;
  } else if (globalScore >= 4.5) {
    decision = 'Apply';
    bandLabel = 'Strong apply';
  } else if (globalScore >= 4.0) {
    decision = 'Apply';
    bandLabel = 'Apply';
  } else if (globalScore < 3.0) {
    decision = 'Skip';
    bandLabel = 'Skip';
  }

  // Evidence confidence (High / Medium / Low)
  const confidenceGaps = [];
  if (!student.hasProfileData) confidenceGaps.push('Add your skills or CV text to verify technical fit.');
  if (!stipendVal && !/unpaid/i.test(String(job.stipend || ''))) confidenceGaps.push('Stipend is not specified in the listing.');
  if (cleanText.length < 180) confidenceGaps.push('Short description — review the original posting link.');
  if (postingSignals.eligibilityFlag.status === 'unstated') confidenceGaps.push('Eligibility / graduation year requirements are not explicitly stated.');

  const confidence =
    !student.hasProfileData || cleanText.length < 140
      ? 'Low'
      : confidenceGaps.length > 0
      ? 'Medium'
      : 'High';

  const strengths = reqs
    .filter((r) => r.match === 'strong')
    .slice(0, 4)
    .map((r) => r.keywords[0] || r.requirement);

  const hardStops = [];
  if (postingSignals.tier === 'Suspicious') hardStops.push('Multiple posting legitimacy warnings detected.');
  if (postingSignals.geoMismatch) hardStops.push(`Geo-mismatch: ${postingSignals.geoMismatch}`);
  if (minWanted > 0 && stipendVal > 0 && stipendVal < minWanted) {
    hardStops.push(`Stipend ₹${stipendVal} is below your ₹${minWanted} preference.`);
  }

  const softGaps = reqs
    .filter((r) => (r.importance === 'critical' || r.importance === 'high') && r.match !== 'strong')
    .slice(0, 4)
    .map((r) => `${r.requirement} (${r.match})`);

  const ats = analyzeAtsAndEcho(cleanText, profile.cvText || student.skills.join(', '), '', job);

  return {
    job: {
      id: job.id || 'custom',
      title: job.title || 'Custom Internship Posting',
      company: job.company || 'Target Company',
      location: job.location || 'Not specified',
      workMode: job.workMode || 'Not specified',
      stipend: job.stipend || 'Not specified',
      duration: job.duration || 'Not specified',
      category: job.category || 'Internship',
      applyUrl: job.applyUrl || '',
      source: job.source || 'Custom JD',
      cleanDescription: cleanText,
    },
    score: {
      global: globalScore,
      band: bandLabel,
      decision,
      confidence,
      dimensions: {
        cvMatch: cvScore,
        roleAlignment: roleScore,
        compensation: compScore,
        culture: cultureScore,
        legitimacy: legitimacyScore,
      },
    },
    levers: {
      strengths,
      holding: hardStops,
      close: softGaps,
      verify: confidenceGaps.slice(0, 3),
    },
    postingSignals,
    requirements: reqAnalysis,
    ats,
  };
}

/**
 * ATS Keyword Coverage & Echo-Trap Checker (from career-ops `keyword-coverage` & ai-job-search `10-echo-traps.md`).
 */
export function analyzeAtsAndEcho(jdText = '', cvOrSkillsText = '', draftText = '', job = {}) {
  const guard = guardPostingText(jdText);
  const cleanJd = guard.cleanText;
  const hardKeywords = [
    ...new Set([
      ...(Array.isArray(job.skills) ? job.skills.filter(Boolean) : []),
      ...extractSkillMentions(cleanJd),
    ]),
  ].slice(0, 24);

  const cvLower = String(cvOrSkillsText || '').toLowerCase();
  const present = [];
  const missing = [];
  for (const kw of hardKeywords) {
    if (cvLower && cvLower.includes(kw.toLowerCase())) present.push(kw);
    else missing.push(kw);
  }

  const coveragePct = hardKeywords.length > 0 ? Math.round((present.length / hardKeywords.length) * 100) : null;

  // Echo-trap scan on draftText (5+ word verbatim lifts from JD + voice/cliché words)
  const echoTraps = [];
  const draft = String(draftText || '').trim();
  if (draft) {
    const draftLower = draft.toLowerCase();
    for (const voice of ECHO_VOICE_WORDS) {
      if (draftLower.includes(voice)) {
        echoTraps.push({
          type: 'Voice / AI cliché',
          phrase: voice,
          advice: `Replace "${voice}" with concrete evidence of what you built or achieved.`,
        });
      }
    }

    // 5-word n-gram phrase lift check against JD
    const jdWords = cleanJd.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    const jdGrams = new Set();
    for (let i = 0; i <= jdWords.length - 5; i++) {
      jdGrams.add(jdWords.slice(i, i + 5).join(' '));
    }
    const draftWords = draftLower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    const foundLifts = new Set();
    for (let i = 0; i <= draftWords.length - 5; i++) {
      const gram = draftWords.slice(i, i + 5).join(' ');
      if (jdGrams.has(gram) && !foundLifts.has(gram)) {
        foundLifts.add(gram);
        echoTraps.push({
          type: '5+ word JD lift',
          phrase: gram,
          advice: 'Rewrite in your own voice describing your specific project or coursework instead of copying JD phrasing.',
        });
      }
    }
  }

  return {
    totalKeywords: hardKeywords.length,
    presentCount: present.length,
    coveragePct,
    present,
    missing,
    echoTraps: echoTraps.slice(0, 10),
    note: 'Diagnostic only — reformulate skills you genuinely have; never add unverified keywords.',
  };
}

/**
 * Grounded Cover Note, Application Email, and Recruiter Outreach generator.
 * Uses only facts present in profile + extracted JD matches.
 */
export function generateGroundedDrafts(job = {}, profile = {}, evaluation = null) {
  const evalData = evaluation || evaluateInternship(job, profile);
  const studentName = (profile.name || '').trim() || '[Your Name]';
  const degree = (profile.degree || '').trim();
  const company = evalData.job.company || 'your team';
  const title = evalData.job.title || 'the internship role';
  const matched = evalData.levers.strengths;
  const studentSkills = Array.isArray(profile.skills) ? profile.skills.filter(Boolean) : [];
  const proofSkills = matched.length > 0 ? matched : studentSkills.slice(0, 4);
  const projectSnippet = (profile.projects || '').trim().split('\n')[0] || '';

  const skillLine =
    proofSkills.length > 0
      ? `My hands-on background covers ${proofSkills.join(', ')}`
      : 'I am actively building practical experience in this domain';

  const projectLine = projectSnippet
    ? ` In particular, ${projectSnippet.replace(/\.$/, '')}.`
    : '';

  const degreeLine = degree ? ` as a ${degree} student` : '';

  const coverNote = [
    `Dear ${company} Hiring Team,`,
    '',
    `I am writing to apply for the ${title} position${degreeLine}. ${skillLine}, which aligns directly with the core requirements of this role.${projectLine}`,
    '',
    evalData.requirements.gaps.length > 0
      ? `Where the role touches areas I am still deepening (${evalData.requirements.gaps[0].keywords?.[0] || evalData.requirements.gaps[0].requirement.slice(0, 40)}), I bring strong fundamentals and learn quickly through real deliverables.`
      : `I would welcome the opportunity to contribute to ${company}'s engineering/product goals and learn alongside your team.`,
    '',
    `Thank you for your time and consideration.`,
    `${studentName}`,
  ].join('\n');

  const emailDraft = [
    `Subject: Application for ${title} — ${studentName}`,
    '',
    `Hello ${company} Recruiting Team,`,
    '',
    `I recently came across the ${title} opening and would love to be considered${degreeLine}.`,
    '',
    `Relevant profile highlights:`,
    ...((proofSkills.length > 0 ? proofSkills : ['Strong academic foundation', 'Fast learner']).slice(0, 4).map((s) => `- ${s}`)),
    ...(projectSnippet ? [`- Recent work: ${projectSnippet}`] : []),
    '',
    `I have attached my resume and would be glad to share project links or complete any technical screening.`,
    '',
    `Best regards,`,
    `${studentName}`,
  ].join('\n');

  const outreachDm = `Hi [Hiring Manager / Recruiter], I saw the ${title} opening at ${company}. ${skillLine}${projectSnippet ? ` (${projectSnippet.slice(0, 90)})` : ''}. I just submitted my application and would love to know what your team is prioritizing most for this intern cohort.`;

  return { coverNote, emailDraft, outreachDm };
}

/**
 * Prioritized Interview Prep & Red-Flag Questions (from career-ops `prep-pack.tsx` & `modes/interview-redflag.md`).
 */
export function generateInterviewPack(job = {}, profile = {}, evaluation = null) {
  const evalData = evaluation || evaluateInternship(job, profile);
  const rows = evalData.requirements.rows || [];

  const questions = rows
    .filter((r) => ['critical', 'high', 'meaningful'].includes(r.importance))
    .slice(0, 6)
    .map((r) => {
      const topic = r.keywords.length > 0 ? r.keywords.join(' / ') : r.requirement;
      if (r.match === 'strong') {
        return {
          requirement: r.requirement,
          importance: r.importance,
          match: 'strong',
          badge: 'Prove it',
          question: `Walk me through a real project where you applied ${topic}. What tradeoffs did you make and what was the outcome?`,
          tip: 'Use STAR (Situation, Task, Action, Result) with concrete technical details from your actual work.',
        };
      }
      if (r.match === 'partial') {
        return {
          requirement: r.requirement,
          importance: r.importance,
          match: 'partial',
          badge: 'Show depth',
          question: `How deeply have you used ${topic}, and how would you debug or scale a real task using it here?`,
          tip: 'Be honest about your current level, show what you have built so far, and explain how you bridge into production.',
        };
      }
      return {
        requirement: r.requirement,
        importance: r.importance,
        match: 'missing',
        badge: 'Gap plan',
        question: `This role expects ${topic}. What adjacent experience do you have, and how would you ramp up in your first 2 weeks?`,
        tip: 'Anchor on transferable fundamentals and mention a concrete mini-project or docs plan.',
      };
    });

  const redFlagQuestions = [
    'What does a successful first 30–60 days look like for an intern on this team, and who will mentor me day to day?',
    'Is there a structured review or pre-placement offer (PPO) conversion path at the end of the internship?',
    ...(evalData.postingSignals.geoMismatch
      ? ['The listing mentioned remote work alongside office attendance — what is the exact weekly in-office expectation?']
      : []),
    ...(evalData.postingSignals.tier !== 'High Confidence'
      ? ['Could you clarify the team size, current project roadmap, and interview timeline?']
      : []),
  ];

  return { questions, redFlagQuestions };
}

/**
 * Cross-Listing Skill Gap Radar (`/upskill` from career-ops `skill-gaps.tsx`).
 */
export function buildUpskillRadar(jobs = [], profile = {}) {
  const student = buildStudentCorpus(profile);
  const counts = new Map();
  let evaluatedCount = 0;

  for (const job of jobs.slice(0, 40)) {
    evaluatedCount++;
    const guard = guardPostingText(job.description || '');
    const skills = [
      ...new Set([
        ...(Array.isArray(job.skills) ? job.skills : []),
        ...extractSkillMentions(guard.cleanText),
      ]),
    ];

    for (const sk of skills) {
      const norm = normalizeSkillTerm(sk);
      if (!norm) continue;
      const hasSkill = student.hasProfileData && (
        student.skillsLower.some((s) => s === norm || s.includes(norm) || norm.includes(s)) ||
        student.corpus.includes(norm)
      );
      if (hasSkill) continue;

      const cur = counts.get(norm) || { skill: sk, count: 0, sampleRoles: [] };
      cur.count += 1;
      if (cur.sampleRoles.length < 3 && job.title) cur.sampleRoles.push(job.title);
      counts.set(norm, cur);
    }
  }

  const gaps = [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)
    .map((g) => ({
      ...g,
      tier: g.count >= Math.max(3, Math.ceil(evaluatedCount * 0.25)) ? 'High' : g.count >= 2 ? 'Medium' : 'Low',
    }));

  return {
    evaluatedCount,
    hasProfileData: student.hasProfileData,
    gaps,
  };
}

/**
 * Compare 2+ internships side by side (`/compare`).
 */
export function compareInternships(jobs = [], profile = {}) {
  return jobs
    .slice(0, 6)
    .map((j) => {
      const ev = evaluateInternship(j, profile);
      return {
        id: ev.job.id,
        title: ev.job.title,
        company: ev.job.company,
        location: ev.job.location,
        workMode: ev.job.workMode,
        stipend: ev.job.stipend,
        applyUrl: ev.job.applyUrl,
        globalScore: ev.score.global,
        band: ev.score.band,
        decision: ev.score.decision,
        legitimacy: ev.postingSignals.tier,
        atsCoverage: ev.ats.coveragePct,
        strengths: ev.levers.strengths,
        criticalGaps: ev.requirements.gaps.filter((g) => g.importance === 'critical' || g.importance === 'high').map((g) => g.keywords[0] || g.requirement),
      };
    })
    .sort((a, b) => b.globalScore - a.globalScore);
}

/**
 * Deterministic fallback Job Research brief when external LLM calls are unavailable.
 */
export function buildDeterministicResearch(job = {}, profile = {}, evaluation = null) {
  const ev = evaluation || evaluateInternship(job, profile);
  const reqs = ev.requirements.rows || [];
  const critical = reqs.filter((r) => r.importance === 'critical' || r.importance === 'high').map((r) => r.requirement);
  const signals = ev.postingSignals.signals.map((s) => `- ${s.label}: ${s.detail}`).join('\n');

  return [
    `### Role & Company Snapshot`,
    `- **Role:** ${ev.job.title} at ${ev.job.company}`,
    `- **Mode / Location:** ${ev.job.workMode} · ${ev.job.location}`,
    `- **Stipend / Compensation:** ${ev.job.stipend}`,
    `- **Fit Verdict:** ${ev.score.global.toFixed(1)}/5 (${ev.score.band} · Confidence: ${ev.score.confidence})`,
    '',
    `### Core Requirements & Positioning`,
    critical.length
      ? critical.slice(0, 5).map((r) => `- ${r}`).join('\n')
      : '- Review the original posting link for complete day-to-day responsibilities.',
    '',
    `### Strengths vs. Gaps to Address`,
    `- **Your matched strengths:** ${ev.levers.strengths.length ? ev.levers.strengths.join(', ') : 'Add skills/CV in Profile & CV to map exact strengths.'}`,
    `- **Key gaps to prepare:** ${ev.levers.close.length ? ev.levers.close.join('; ') : 'No major gaps flagged.'}`,
    '',
    `### Legitimacy & Diligence Signals (Block G)`,
    signals || '- No suspicious signals detected.',
  ].join('\n');
}

/**
 * Natural-language & slash-command Career Bot router.
 */
export function runBotCommand({ message = '', skill = '', job = null, jobs = [], profile = {}, draftText = '' }) {
  const rawMsg = String(message || '').trim();
  const cmdMatch = rawMsg.match(/^\/([a-z-]+)(?:\s+([\s\S]*))?$/i);
  const chosenSkill = (skill || cmdMatch?.[1] || '').toLowerCase();
  const body = String((cmdMatch ? cmdMatch[2] : rawMsg) || '').trim();

  if (chosenSkill === 'help' || chosenSkill === 'menu') {
    return {
      skill: 'help',
      title: 'Career Bot Skills Catalog',
      markdown: BOT_SKILLS_CATALOG.map((s) => `- **${s.command}** (${s.name}): ${s.summary}`).join('\n'),
      skills: BOT_SKILLS_CATALOG,
    };
  }

  if (chosenSkill === 'upskill') {
    const radar = buildUpskillRadar(jobs, profile);
    return {
      skill: 'upskill',
      title: 'Skill Gap Radar across Live Listings',
      radar,
    };
  }

  if (chosenSkill === 'compare' || chosenSkill === 'ofertas') {
    const comparison = compareInternships(jobs, profile);
    return {
      skill: 'compare',
      title: 'Shortlist Comparison & Ranking',
      comparison,
    };
  }

  // If user pasted a long JD in chat (auto-pipeline detection from SKILL.md)
  const looksLikeJd = body.length > 120 && /(?:requirements|responsibilities|qualifications|skills|intern|stipend|apply|experience)/i.test(body);
  const targetJob = job || (looksLikeJd ? { title: 'Pasted Internship Posting', company: 'Target Company', description: body } : null);

  if (!targetJob) {
    return {
      skill: 'help',
      title: 'Select a listing or paste a Job Description',
      markdown:
        'Paste any internship JD text or select a listing card first, then run `/evaluate`, `/ats`, `/cover`, `/email`, `/outreach`, `/interview`, `/upskill`, or `/compare`.',
      skills: BOT_SKILLS_CATALOG,
    };
  }

  const evaluation = evaluateInternship(targetJob, profile);

  if (chosenSkill === 'ats') {
    const ats = analyzeAtsAndEcho(
      targetJob.description || body,
      profile.cvText || (profile.skills || []).join(', '),
      draftText || '',
      targetJob
    );
    return { skill: 'ats', title: `ATS & Echo Check · ${evaluation.job.title}`, ats, evaluation };
  }

  if (chosenSkill === 'cover' || chosenSkill === 'email' || chosenSkill === 'outreach' || chosenSkill === 'contacto') {
    const drafts = generateGroundedDrafts(targetJob, profile, evaluation);
    return { skill: chosenSkill, title: `Grounded Drafts · ${evaluation.job.title}`, drafts, evaluation };
  }

  if (chosenSkill === 'interview' || chosenSkill === 'interview-prep') {
    const prep = generateInterviewPack(targetJob, profile, evaluation);
    return { skill: 'interview', title: `Interview Prep Pack · ${evaluation.job.title}`, prep, evaluation };
  }

  return {
    skill: 'evaluate',
    title: `Career-Ops Evaluation · ${evaluation.job.title}`,
    evaluation,
    drafts: generateGroundedDrafts(targetJob, profile, evaluation),
    prep: generateInterviewPack(targetJob, profile, evaluation),
  };
}
