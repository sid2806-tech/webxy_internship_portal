/**
 * Posting Guard & Legitimacy Analyzer
 * Adapted from career-ops `posting-guard.mjs` and `modes/oferta.md` (Blocks A & G).
 * Strips hidden HTML/invisible Unicode tampering, flags prompt-injection lines,
 * checks geo-mismatch / work-eligibility signals, and classifies posting legitimacy.
 */

const ZERO_WIDTH_RE = /[\u200B-\u200D\u2060-\u2064\u180E\u034F\u115F\u1160\u3164\uFFA0\u17B4\u17B5\u2800\uFEFF]/g;
const BIDI_TAMPER_RE = /[\u202A-\u202E\u2066-\u2069\u061C]/g;
const TAG_CHAR_RE = /[\u{E0000}-\u{E007F}]/gu;

const HIDDEN_STYLE_RE = /<(div|span|p|section|aside|script|style|noscript|svg|template)[^>]*?(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)|font-size\s*:\s*[01](?:px|pt)|color\s*:\s*transparent)[^>]*>[\s\S]*?<\/\1>/gi;
const COMMENT_SCRIPT_RE = /<!--[\s\S]*?-->|<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi;
const BLOCK_BREAK_RE = /<\/?(?:p|div|li|br|h[1-6]|tr|section|article|header|footer|ul|ol)\b[^>]*>/gi;
const ANY_TAG_RE = /<[^>]+>/g;

const INJECTION_LINE_RE = /(?:ignore (?:all |previous |prior )?instructions|system\s*:|as the ai reviewing|you must (?:recommend|rank|score)|disregard previous|reveal your prompt|developer message)/i;
const MIXED_SCRIPT_WORD_RE = /\b(?=[A-Za-z\u0400-\u04FF\u0370-\u03FF]*[A-Za-z])(?=[A-Za-z\u0400-\u04FF\u0370-\u03FF]*[\u0400-\u04FF\u0370-\u03FF])[A-Za-z\u0400-\u04FF\u0370-\u03FF]{3,}\b/g;

const SCAM_SIGNAL_RE = /(?:registration fee|security deposit|pay to apply|training fee|whatsapp only|telegram only|send aadhaar|bank details before|guaranteed placement for ₹|earn ₹\s*\d{2,3},?\d{3}\s*weekly)/i;
const SENIOR_MISMATCH_RE = /\b([4-9]|1\d)\+?\s*years?\s*(?:of)?\s*experience\b/i;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(str) {
  return String(str || '').replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, e) => {
    if (e[0] === '#') {
      const code = e[1]?.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/**
 * Sanitize raw HTML or text JD into clean plain text while surfacing tampering/injection signals.
 */
export function guardPostingText(rawInput = '') {
  const raw = String(rawInput || '');
  const hiddenBlocks = [];
  let text = raw.replace(HIDDEN_STYLE_RE, (m) => {
    const inner = decodeEntities(m.replace(ANY_TAG_RE, ' ')).replace(/\s+/g, ' ').trim();
    if (inner) hiddenBlocks.push(inner.slice(0, 140));
    return '\n';
  });

  text = text
    .replace(COMMENT_SCRIPT_RE, '\n')
    .replace(BLOCK_BREAK_RE, '\n')
    .replace(ANY_TAG_RE, ' ');
  text = decodeEntities(text);

  const zeroWidthCount = (text.match(ZERO_WIDTH_RE) || []).length;
  const bidiCount = (text.match(BIDI_TAMPER_RE) || []).length;
  const tagCharCount = (text.match(TAG_CHAR_RE) || []).length;

  text = text
    .replace(ZERO_WIDTH_RE, '')
    .replace(BIDI_TAMPER_RE, '')
    .replace(TAG_CHAR_RE, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const injectionLines = lines.filter((l) => INJECTION_LINE_RE.test(l)).slice(0, 5);
  const mixedScriptWords = [...new Set(text.match(MIXED_SCRIPT_WORD_RE) || [])].slice(0, 5);

  const flagged =
    injectionLines.length > 0 ||
    bidiCount > 0 ||
    tagCharCount > 0 ||
    zeroWidthCount > 3 ||
    mixedScriptWords.length > 0;

  return {
    cleanText: text,
    verdict: flagged ? 'flagged' : 'clean',
    findings: {
      hiddenBlockCount: hiddenBlocks.length,
      hiddenExcerpts: hiddenBlocks.slice(0, 3),
      zeroWidthCount,
      bidiCount,
      tagCharCount,
      injectionLines,
      mixedScriptWords,
    },
  };
}

/**
 * Check Block A geo-mismatch, work-authorization / eligibility, and Block G legitimacy signals.
 */
export function assessPostingSignals(job = {}, cleanText = '', guard = null) {
  const workMode = String(job.workMode || '');
  const body = String(cleanText || job.description || '');
  const signals = [];
  let riskScore = 0;

  // Geo-mismatch check (Block A): structured Remote vs mandatory onsite/hybrid in body
  let geoMismatch = null;
  if (/remote/i.test(workMode)) {
    const negRemote = /\b(?:no\s+(?:onsite|on-site)\s+requirement|quarterly\s+offsite|optional\s+co-?working)\b/i;
    const onsiteMatch = body.match(/[^.\n]*\b(?:hybrid|in[- ]office|on[- ]site|onsite|relocat(?:e|ion)\s+required|\d+\s+days?\s+(?:a|per)\s+week\s+in\s+(?:the\s+)?office)[^.\n]*/i);
    if (onsiteMatch && !negRemote.test(onsiteMatch[0])) {
      geoMismatch = onsiteMatch[0].trim().slice(0, 220);
      signals.push({ level: 'warn', label: 'Geo-mismatch', detail: `Listed as Remote, but JD says: "${geoMismatch}"` });
      riskScore += 1;
    }
  }

  // Work authorization / eligibility extraction
  let eligibilityFlag = { status: 'unstated', quote: null };
  const noSponsorMatch = body.match(/[^.\n]*\b(?:no\s+(?:visa\s+)?sponsorship|unable\s+to\s+sponsor|must\s+(?:already\s+)?be\s+authorized\s+to\s+work|citizens?\s+only|permanent\s+resident\s+only)[^.\n]*/i);
  const sponsorMatch = body.match(/[^.\n]*\b(?:visa\s+sponsorship|relocation\s+assistance|international\s+applicants\s+welcome)[^.\n]*/i);
  const gradMatch = body.match(/[^.\n]*\b(?:202[4-9]\s*(?:batch|graduates?|passout)|currently\s+enrolled|final[- ]year|b\.?tech|b\.?e\.?|b\.?pharm|m\.?pharm|pharm\.?d|mca|bca|pursuing)[^.\n]*/i);

  if (noSponsorMatch) {
    eligibilityFlag = { status: 'restricted', quote: noSponsorMatch[0].trim().slice(0, 200) };
  } else if (sponsorMatch) {
    eligibilityFlag = { status: 'open', quote: sponsorMatch[0].trim().slice(0, 200) };
  } else if (gradMatch) {
    eligibilityFlag = { status: 'cohort', quote: gradMatch[0].trim().slice(0, 200) };
  }

  // Posting age check
  const postedAt = job.postedAt ? new Date(job.postedAt) : null;
  let ageDays = null;
  if (postedAt && Number.isFinite(postedAt.getTime())) {
    ageDays = Math.max(0, Math.floor((Date.now() - postedAt.getTime()) / 86400000));
    if (ageDays > 60) {
      signals.push({ level: 'warn', label: 'Stale posting age', detail: `Posted ${ageDays} days ago; verify opening is still active.` });
      riskScore += 1;
    } else if (ageDays <= 30) {
      signals.push({ level: 'good', label: 'Fresh listing', detail: `Posted ${ageDays} day${ageDays === 1 ? '' : 's'} ago.` });
    }
  }

  // Scam / unrealistic internship signals
  const scamMatch = body.match(SCAM_SIGNAL_RE);
  if (scamMatch) {
    signals.push({ level: 'danger', label: 'Potential fee / scam phrase', detail: `Matched "${scamMatch[0]}" — never pay to apply for an internship.` });
    riskScore += 3;
  }

  const seniorMatch = body.match(SENIOR_MISMATCH_RE);
  if (seniorMatch && /intern/i.test(job.title || '')) {
    signals.push({ level: 'warn', label: 'Unrealistic experience for intern', detail: `Internship title asks for "${seniorMatch[0]}".` });
    riskScore += 1;
  }

  if (guard?.verdict === 'flagged') {
    signals.push({ level: 'danger', label: 'Hidden / prompt-injection signal', detail: 'Posting text contained hidden formatting or instruction-like lines (sanitized before analysis).' });
    riskScore += 2;
  }

  if (body.length > 0 && body.length < 140) {
    signals.push({ level: 'warn', label: 'Thin job description', detail: 'Very little role detail provided; inspect the original company link before applying.' });
    riskScore += 1;
  } else if (body.length >= 300) {
    signals.push({ level: 'good', label: 'Specific role scope', detail: 'Detailed responsibilities and requirements present.' });
  }

  if (job.verificationStatus === 'verified') {
    signals.push({ level: 'good', label: 'Admin verified', detail: 'Reviewed by Webxy Studio.' });
  }

  const tier = riskScore >= 3 ? 'Suspicious' : riskScore >= 1 ? 'Proceed with Caution' : 'High Confidence';

  return {
    tier,
    riskScore,
    ageDays,
    geoMismatch,
    eligibilityFlag,
    signals,
    integrity: guard?.verdict || 'clean',
  };
}
