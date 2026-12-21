export async function getJson(url, options = {}) {
  const max = 3;
  let lastError;
  for (let attempt = 0; attempt < max; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Number(process.env.SOURCE_TIMEOUT_MS || 12000));
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'user-agent': 'WebxyInternshipsAggregator/1.0 (internship search)',
          accept: 'application/json',
          ...(options.headers || {}),
        },
      });
      if (response.ok) return await response.json();
      const error = new Error(`HTTP ${response.status}`);
      if (response.status < 500 && response.status !== 429) throw error;
      lastError = error;
      const retryHeader = Number(response.headers.get('retry-after') || 0);
      const delay = retryHeader > 0 ? Math.min(retryHeader * 1000, 30000) : 500 * (2 ** attempt);
      if (attempt < max - 1) await new Promise((resolve) => setTimeout(resolve, delay));
    } catch (error) {
      lastError = error;
      if (attempt === max - 1 || (/^HTTP 4\d\d$/.test(error.message) && error.message !== 'HTTP 429')) break;
      await new Promise((resolve) => setTimeout(resolve, 500 * (2 ** attempt)));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error('Source request failed');
}

export async function postJson(url, body, options = {}) {
  return getJson(url, {
    ...options,
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
    body: JSON.stringify(body),
  });
}

const INDIA_LOCATION_RE = /\b(?:india|indian|in|bengaluru|bangalore|mumbai|delhi|new delhi|ncr|noida|gurugram|gurgaon|hyderabad|pune|chennai|kolkata|ahmedabad|jaipur|chandigarh|kochi|indore|surat|coimbatore|nagpur|lucknow|bhubaneswar|thiruvananthapuram|vadodara|mysuru|mysore|visakhapatnam|karnataka|maharashtra|tamil nadu|telangana|gujarat|kerala|uttar pradesh|rajasthan|west bengal|haryana|pan[- ]india|remote|worldwide|anywhere|work from home|wfh)\b/i;

export function isIndia(value = '') {
  return INDIA_LOCATION_RE.test(String(value || ''));
}

export function formatSalary(raw) {
  if (!raw) return '';
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw === 'object') {
    const currency = raw.currency || '';
    const min = raw.min ?? raw.posted?.min;
    const max = raw.max ?? raw.posted?.max;
    const period = raw.period ? `/${raw.period}` : '';
    if (min && max && min !== max) return `${currency} ${min.toLocaleString?.() || min} - ${max.toLocaleString?.() || max}${period}`.trim();
    if (min || max) return `${currency} ${(min || max).toLocaleString?.() || (min || max)}${period}`.trim();
  }
  return '';
}

export function stipendMin(value = '') {
  const match = String(value).replace(/,/g, '').match(/(?:₹|INR|Rs\.?\s*)(\d{3,7})/i);
  return match ? Number(match[1]) : null;
}

export function workMode(location = '', description = '') {
  const t = `${location} ${description}`;
  return /hybrid/i.test(t)
    ? 'Hybrid'
    : /remote|work from home|wfh/i.test(t)
    ? 'Remote'
    : /on[- ]site|onsite|office based/i.test(t)
    ? 'On-site'
    : 'Not specified';
}

export function categoryFor(text = '') {
  const t = text.toLowerCase();
  if (/pm internship|aicte|government internship|public sector/.test(t)) return 'Government';
  if (/pharm|clinical research|pharmacovigilance/.test(t)) return 'Pharmacy';
  if (/mechanical|civil engineer|electrical|electronics|core engineer/.test(t)) return 'Core Engineering';
  if (/marketing|seo|growth/.test(t)) return 'Digital Marketing';
  if (/finance|business|account/.test(t)) return 'Business & Finance';
  if (/human resources|\bhr\b|recruit/.test(t)) return 'HR';
  if (/java|software|web developer|frontend|backend|full stack|devops|cyber|cloud|data|machine learning|ai\s*[/-]?\s*ml|ui.?ux/.test(t)) {
    return 'Software Development';
  }
  return 'Other';
}

export function cleanJob(input = {}) {
  const {
    title,
    company,
    location,
    applyUrl,
    description = '',
    postedAt = null,
    companyLogo = '',
    salary = '',
    skills = [],
    category = '',
    work = '',
  } = input;
  const rawSalary = formatSalary(salary);
  return {
    title,
    company,
    location,
    applyUrl,
    sourceUrl: input.sourceUrl || applyUrl,
    description,
    postedAt,
    deadline: input.deadline || null,
    duration: input.duration || '',
    companyLogo,
    stipend: rawSalary || 'Not specified',
    stipendMin: stipendMin(rawSalary),
    skills: Array.isArray(skills) ? skills : [],
    category:
      (typeof category === 'string' ? category : Array.isArray(category) ? category.join(' ') : '') ||
      categoryFor(`${title} ${description}`),
    workMode: work || workMode(location, description),
  };
}

export function boardConfigs() {
  try {
    const parsed = JSON.parse(process.env.CAREER_BOARDS_JSON || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
