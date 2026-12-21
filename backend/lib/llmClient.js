/**
 * Multi-provider LLM client with automatic alternate failover and cooldown tracking.
 * Providers: OpenAI, DeepSeek, Kimi (Moonshot), OpenRouter, Gemini, Anthropic, OpenAI-compat backup.
 * If any provider fails or hits quota/rate limit, the next configured provider handles the exact
 * same system/user prompt and deterministic formatting so task & answer structure stay consistent.
 */

const DEFAULT_TIMEOUT_MS = 12000;
const COOLDOWN_MS = 5 * 60 * 1000;
const providerCooldowns = new Map();

export function getConfiguredAiProviders() {
  return {
    openai: Boolean(process.env.OPENAI_API_KEY),
    deepseek: Boolean(process.env.DEEPSEEK_API_KEY),
    kimi: Boolean(process.env.KIMI_API_KEY || process.env.MOONSHOT_API_KEY),
    openrouter: Boolean(process.env.OPENROUTER_API_KEY),
    gemini: Boolean(process.env.GEMINI_API_KEY),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
    openaiCompat: Boolean(process.env.OPENAI_COMPAT_API_KEY),
  };
}

function inCooldown(id) {
  const until = providerCooldowns.get(id) || 0;
  if (until > Date.now()) return true;
  providerCooldowns.delete(id);
  return false;
}

function markCooldown(id, statusOrErr) {
  const msg = String(statusOrErr || '');
  // Short cooldown on auth/quota/rate errors so subsequent requests hit working alternates immediately
  if (/\b(?:401|402|403|429|quota|limit|insufficient|balance|unauthorized)\b/i.test(msg)) {
    providerCooldowns.set(id, Date.now() + COOLDOWN_MS);
  }
}

async function fetchJsonWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(process.env.AI_TIMEOUT_MS || DEFAULT_TIMEOUT_MS));
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${data.error?.message || text.slice(0, 140)}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenAiEndpoint({ id, url, key, model, systemPrompt, userPrompt, maxTokens, extraHeaders = {} }) {
  if (!key) return null;
  const data = await fetchJsonWithTimeout(`${url.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${key}`,
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      temperature: 0.25,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  const text = data?.choices?.[0]?.message?.content?.trim();
  return text ? { provider: id, model: data.model || model, text } : null;
}

async function callOpenAi(systemPrompt, userPrompt, maxTokens) {
  return callOpenAiEndpoint({
    id: 'openai',
    url: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    key: process.env.OPENAI_API_KEY,
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    systemPrompt,
    userPrompt,
    maxTokens,
  });
}

async function callDeepSeek(systemPrompt, userPrompt, maxTokens) {
  return callOpenAiEndpoint({
    id: 'deepseek',
    url: 'https://api.deepseek.com',
    key: process.env.DEEPSEEK_API_KEY,
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
    systemPrompt,
    userPrompt,
    maxTokens,
  });
}

async function callKimi(systemPrompt, userPrompt, maxTokens) {
  const key = process.env.KIMI_API_KEY || process.env.MOONSHOT_API_KEY;
  if (!key) return null;
  return callOpenAiEndpoint({
    id: 'kimi',
    url: process.env.KIMI_BASE_URL || 'https://api.moonshot.ai/v1',
    key,
    model: process.env.KIMI_MODEL || 'kimi-k2.5',
    systemPrompt,
    userPrompt,
    maxTokens,
  });
}

async function callOpenRouter(systemPrompt, userPrompt, maxTokens) {
  return callOpenAiEndpoint({
    id: 'openrouter',
    url: 'https://openrouter.ai/api/v1',
    key: process.env.OPENROUTER_API_KEY,
    model: process.env.OPENROUTER_MODEL || 'openrouter/auto',
    systemPrompt,
    userPrompt,
    maxTokens,
    extraHeaders: {
      'HTTP-Referer': 'http://localhost:5174',
      'X-Title': 'Webxy Studio Internship Portal',
    },
  });
}

async function callOpenAiCompatBackup(systemPrompt, userPrompt, maxTokens) {
  return callOpenAiEndpoint({
    id: 'openai-compat',
    url: process.env.OPENAI_COMPAT_BASE_URL || 'https://api.openai.com/v1',
    key: process.env.OPENAI_COMPAT_API_KEY,
    model: process.env.OPENAI_COMPAT_MODEL || 'gpt-4o-mini',
    systemPrompt,
    userPrompt,
    maxTokens,
  });
}

async function callGemini(systemPrompt, userPrompt, maxTokens) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const data = await fetchJsonWithTimeout(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': key,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { maxOutputTokens: maxTokens, temperature: 0.25 },
    }),
  });
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
  return text ? { provider: 'gemini', model, text } : null;
}

async function callAnthropic(systemPrompt, userPrompt, maxTokens) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const model = process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest';
  const data = await fetchJsonWithTimeout('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      temperature: 0.25,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });
  const text = data?.content?.map((b) => b.text || '').join('').trim();
  return text ? { provider: 'anthropic', model, text } : null;
}

const PROVIDER_CHAIN = [
  { id: 'openai', run: callOpenAi },
  { id: 'deepseek', run: callDeepSeek },
  { id: 'kimi', run: callKimi },
  { id: 'openrouter', run: callOpenRouter },
  { id: 'gemini', run: callGemini },
  { id: 'anthropic', run: callAnthropic },
  { id: 'openai-compat', run: callOpenAiCompatBackup },
];

/**
 * Attempt AI generation across all configured providers with automatic failover.
 * If one provider fails or hits quota/rate limit, the next active alternate runs the same prompt.
 */
export async function generateAiText({ systemPrompt, userPrompt, maxTokens = 1600, validate }) {
  const attemptErrors = [];
  for (const p of PROVIDER_CHAIN) {
    if (inCooldown(p.id)) continue;
    try {
      const result = await p.run(systemPrompt, userPrompt, maxTokens);
      if (!result?.text) continue;
      if (typeof validate === 'function' && !validate(result.text)) {
        attemptErrors.push(`${p.id}: invalid format`);
        continue;
      }
      return { ...result, failovers: attemptErrors.length };
    } catch (err) {
      markCooldown(p.id, err.message);
      attemptErrors.push(`${p.id}: ${err.message}`);
    }
  }
  return null;
}
