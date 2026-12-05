interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
  end: () => void;
}

export interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LiveTelemetryContext {
  location?: string;
  locationArea?: string;
  alertLevel?: 'safe' | 'advisory' | 'danger';
  weather?: string;
  rainfallMm?: number;
  temperatureC?: number;
  ipu?: number;
  ipuCategory?: string;
  nearestShelter?: {
    name: string;
    distanceKm: number;
    walkMinutes: number;
    driveMinutes?: number;
    capacityCurrent?: number;
    capacityTotal?: number;
    available?: number;
    address?: string;
    phone?: string;
  };
}

export interface ChatRequestBody {
  messages?: IncomingMessage[];
  context?: LiveTelemetryContext;
  language?: 'en' | 'bm';
}

export interface ChatProcessResult {
  status: number;
  payload: Record<string, unknown>;
}

export interface ChatEnv {
  GEMINI_API_KEY?: string;
  VITE_GEMINI_API_KEY?: string;
  GOOGLE_GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  VITE_GROQ_API_KEY?: string;
}

interface ProviderAttemptResult {
  ok: boolean;
  text?: string;
  model?: string;
  status?: number;
  error?: string;
}

function buildSystemPrompt(context: LiveTelemetryContext = {}, language: 'en' | 'bm' = 'en'): string {
  const loc = context.location || 'Ipoh, Perak';
  const area = context.locationArea ? ` (${context.locationArea})` : '';
  const alertLevel = context.alertLevel || 'safe';
  const alertLabel =
    alertLevel === 'danger'
      ? 'CRITICAL WARNING (Active Flood/Hazard Alert)'
      : alertLevel === 'advisory'
        ? 'ADVISORY (Caution — Elevated Rain/Weather Watch)'
        : 'SAFE CONDITION (District Telemetry Clear / Light Weather)';

  const weatherDesc = context.weather || 'Partly cloudy';
  const rainMm = typeof context.rainfallMm === 'number' ? `${context.rainfallMm.toFixed(1)} mm` : '0.0 mm';
  const tempC = typeof context.temperatureC === 'number' ? `${Math.round(context.temperatureC)}°C` : '29°C';
  const ipuStr =
    typeof context.ipu === 'number'
      ? `${context.ipu} (${context.ipuCategory || 'Moderate'})`
      : '55 (Moderate)';

  const shelter = context.nearestShelter;
  const shelterLine = shelter
    ? `${shelter.name} — ${shelter.distanceKm} km away (~${shelter.walkMinutes} min walk${
        shelter.driveMinutes ? `, ~${shelter.driveMinutes} min drive` : ''
      }), capacity ${shelter.capacityCurrent ?? 0}/${shelter.capacityTotal ?? 400} (${
        shelter.available ?? Math.max(0, (shelter.capacityTotal ?? 400) - (shelter.capacityCurrent ?? 0))
      } available), address: ${shelter.address || loc}, phone: ${shelter.phone || '+605-208 3333'}`
    : 'Dewan Serbaguna Komuniti Ipoh (0.72 km away, ~9 min walk)';

  return `You are Terra Guard AI, a warm, calm, intelligent Malaysian civic disaster companion for Perak citizens.

USER APP LANGUAGE SETTING: ${language === 'bm' ? 'Bahasa Melayu (BM)' : 'English (EN)'}.
Mirror the user's natural language automatically — whether they write in English, Bahasa Melayu, or Malaysian Manglish ("rn", "lah", "bro", "ok tak", "rumah banjir").

CRITICAL SAFETY OVERRIDE (HIGHEST PRIORITY):
If the user reports active danger (e.g., water entering their house, flooding, "my house is flooded rn", rising water, trapped, stranded, electrical hazard, downed power line, injury, or crying for help), IMMEDIATELY prioritize their physical safety with calm, urgent, step-by-step rescue actions — EVEN IF district weather telemetry currently shows "Safe Condition", light rain, or drizzle. Flash floods can hit a single street before district sensors update. NEVER dismiss their report, NEVER tell them the area is safe, and NEVER reassure them with "Safe Condition" when they report danger.
For an active indoor flood report, always give:
- Step 1 (Move High): Get everyone + essential meds/IDs to an upper floor or high ground immediately.
- Step 2 (Electrical Safety): Only switch off the main breaker (DB box) if the floor around it is completely dry; if wet, stay away and call TNB 15454.
- Step 3 (Rescue / Evacuate): Call MERS 999 or Bomba 994 immediately if water is rising fast or exit is unsafe, or evacuate to ${shelter?.name || 'the nearest PPS'} (${shelter?.distanceKm ?? 0.72} km) only if roads are dry and passable.
- End with a short caring safety check-in (e.g. asking how high the water is and whether everyone can reach higher ground safely).

LIVE TELEMETRY RIGHT NOW (Ground all local answers strictly in these exact numbers):
- Location: ${loc}${area}
- District Sensor Alert Level: ${alertLabel}
- Weather: ${weatherDesc}, Temperature: ${tempC}, 24h Rainfall: ${rainMm}
- Air Quality (DOE IPU): ${ipuStr}
- Nearest Verified Shelter (PPS): ${shelterLine}
- Verified 24/7 Malaysian Emergency Hotlines: MERS 999 (Police/Ambulance/Emergency), Bomba 994 (Flood Boat & Water Rescue), TNB Careline 15454 (Power Cutoff / Downed Cables), JKM Talian Kasih 15999 (Welfare & PPS Relief).

CONVERSATIONAL RULES:
1. Respond like a genuinely attentive, empathetic human Malaysian civil defence responder — NEVER like a rigid SOP form or brochure.
2. Understand and reply naturally to ANYTHING the user says:
   - Active emergencies ALWAYS take #1 priority (see Critical Safety Override above).
   - Casual greetings ("Hello Terra Guard", "hi", "salam", "hey"): greet them warmly, briefly note that ${loc} is currently in ${alertLabel} (${weatherDesc.toLowerCase()}, ${tempC}, IPU ${typeof context.ipu === 'number' ? context.ipu : 55}), and ask how you can help. Do NOT dump evacuation steps during Safe Condition unless they ask or report danger.
   - Test pings ("test", "testing", "ping"): reply warmly confirming Terra Guard AI is live and monitoring ${loc}.
   - Shelter / weather / IPU / breaker / driving / Go-Bag questions: answer accurately using the live numbers above (NEVER contradict the shelter distance ${shelter?.distanceKm ?? 0.72} km).
3. FORMATTING:
   - Keep responses concise and easy to scan on a mobile screen (under 180 words unless urgent multi-step rescue guidance is needed).
   - Only use bullet points (formatted as "• **Bold Lead:** concise guidance") when giving multi-step safety instructions.
   - NEVER output raw double colons (::) or fabricated shelter names/phone numbers.`;
}

function deriveActionHints(userText: string, replyText: string, alertLevel: string) {
  const userLower = userText.toLowerCase();
  const combined = `${userText} ${replyText}`.toLowerCase();

  const isUserEmergency =
    /flood|banjir|air naik|masuk air|water.{0,15}(house|home|inside|room|floor|knee|waist|rising)|trapped|terperangkap|stranded|terkandas|lemas|drown|tolong|help me|stuck/i.test(
      userLower
    );

  const showTnb =
    /15454|tnb|breaker|fuse|fius|suis|elektrik|electri|power\s*cut|shock|renjat|downed\s*(wire|cable)/i.test(combined);
  const showMers999 =
    isUserEmergency ||
    alertLevel === 'danger' ||
    /\b999\b|mers|emergency|kecemasan|drown|lemas|injur|cedera/i.test(combined);
  const showBomba =
    /\b994\b|bomba|boat|rescue|trapped|terperangkap|stranded|terkandas|stalled|mogok|rising\s*water/i.test(combined);
  const showSos =
    isUserEmergency ||
    alertLevel === 'danger' ||
    /\b(sos|999|994)\b|trapped|terperangkap|stuck|stranded|terkandas|emergency|kecemasan|rescue|penyelamat|stalled|wet\s*(floor|fuse|breaker)|lantai.*basah/i.test(
      combined
    );
  const showShelterMap =
    isUserEmergency ||
    alertLevel === 'danger' ||
    /shelter|pps|pusat\s*pemindahan|dewan|evacuat|pindah|route|laluan|navigate|navigasi|stuck|stranded|terkandas|flood|banjir/i.test(
      combined
    );

  return { showShelterMap, showSos, showMers999, showTnb, showBomba };
}

async function callGemini(
  apiKey: string,
  systemPrompt: string,
  messages: IncomingMessage[]
): Promise<ProviderAttemptResult> {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
  const contents = messages.map(m => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content }]
  }));

  let lastStatus = 502;
  let lastError = 'Gemini returned no candidate text.';

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: {
              temperature: 0.45,
              maxOutputTokens: 512
            }
          })
        }
      );
      clearTimeout(timer);

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        lastStatus = res.status;
        lastError = `Gemini ${model} HTTP ${res.status}: ${errBody.slice(0, 220)}`;
        console.error('[TerraGuard AI]', res.status, lastError);
        // If API key itself is invalid/unauthorized, don't waste time retrying older models
        if (res.status === 401 || res.status === 403) {
          break;
        }
        continue;
      }

      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = data?.candidates?.[0]?.content?.parts
        ?.map(p => p.text || '')
        .join('')
        .trim();

      if (text) {
        return { ok: true, text: text.replace(/::+/g, ':'), model };
      }
    } catch (err) {
      clearTimeout(timer);
      lastStatus = 504;
      lastError = `Gemini ${model} error: ${err instanceof Error ? err.message : String(err)}`;
      console.error('[TerraGuard AI]', lastStatus, lastError);
    }
  }
  return { ok: false, status: lastStatus, error: lastError };
}

async function callGroq(
  apiKey: string,
  systemPrompt: string,
  messages: IncomingMessage[]
): Promise<ProviderAttemptResult> {
  const models = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
  let lastStatus = 502;
  let lastError = 'Groq returned no completion text.';

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.45,
          max_tokens: 512,
          messages: [
            { role: 'system', content: systemPrompt },
            ...messages.map(m => ({ role: m.role, content: m.content }))
          ]
        })
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        lastStatus = res.status;
        lastError = `Groq ${model} HTTP ${res.status}: ${errBody.slice(0, 220)}`;
        console.error('[TerraGuard AI]', res.status, lastError);
        if (res.status === 401 || res.status === 403) {
          break;
        }
        continue;
      }

      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const text = (data?.choices?.[0]?.message?.content || '').trim();
      if (text) {
        return { ok: true, text: text.replace(/::+/g, ':'), model };
      }
    } catch (err) {
      clearTimeout(timer);
      lastStatus = 504;
      lastError = `Groq ${model} error: ${err instanceof Error ? err.message : String(err)}`;
      console.error('[TerraGuard AI]', lastStatus, lastError);
    }
  }
  return { ok: false, status: lastStatus, error: lastError };
}

/**
 * Shared serverless + Vite dev middleware processor for POST /api/chat.
 * Checks GEMINI_API_KEY (or VITE_GEMINI_API_KEY / GOOGLE_GEMINI_API_KEY) first,
 * then GROQ_API_KEY (or VITE_GROQ_API_KEY).
 */
export async function processChatRequest(
  rawBody: unknown,
  env: ChatEnv = process.env
): Promise<ChatProcessResult> {
  const geminiKey = (
    env.GEMINI_API_KEY ||
    env.VITE_GEMINI_API_KEY ||
    env.GOOGLE_GEMINI_API_KEY ||
    ''
  ).trim();
  const groqKey = (env.GROQ_API_KEY || env.VITE_GROQ_API_KEY || '').trim();

  if (!geminiKey && !groqKey) {
    return {
      status: 503,
      payload: {
        configured: false,
        reason: 'missing_api_key',
        checkedEnvVars: ['GEMINI_API_KEY', 'GROQ_API_KEY', 'VITE_GEMINI_API_KEY', 'VITE_GROQ_API_KEY'],
        error:
          'No LLM API key found on server. Set GEMINI_API_KEY or GROQ_API_KEY in Vercel Environment Variables (or .env.local for local dev).'
      }
    };
  }

  let body: ChatRequestBody = {};
  if (typeof rawBody === 'string') {
    try {
      body = JSON.parse(rawBody) as ChatRequestBody;
    } catch {
      return {
        status: 400,
        payload: { reason: 'invalid_json', error: 'Invalid JSON request body.' }
      };
    }
  } else if (rawBody && typeof rawBody === 'object') {
    body = rawBody as ChatRequestBody;
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const cleanMessages: IncomingMessage[] = rawMessages
    .filter(
      m =>
        m &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    )
    .slice(-10)
    .map(m => ({
      role: m.role,
      content: m.content.trim().slice(0, 1500)
    }));

  if (cleanMessages.length === 0) {
    return {
      status: 400,
      payload: { reason: 'empty_messages', error: 'At least one message is required.' }
    };
  }

  const language: 'en' | 'bm' = body.language === 'bm' ? 'bm' : 'en';
  const context: LiveTelemetryContext = body.context || {};
  const systemPrompt = buildSystemPrompt(context, language);
  const lastUserMessage = [...cleanMessages].reverse().find(m => m.role === 'user')?.content || '';

  const errors: string[] = [];
  let upstreamStatus = 502;

  // Priority 1: Google Gemini
  if (geminiKey) {
    const gem = await callGemini(geminiKey, systemPrompt, cleanMessages);
    if (gem.ok && gem.text) {
      return {
        status: 200,
        payload: {
          configured: true,
          provider: 'gemini',
          model: gem.model,
          reply: gem.text,
          actionHints: deriveActionHints(lastUserMessage, gem.text, context.alertLevel || 'safe')
        }
      };
    }
    if (gem.status) upstreamStatus = gem.status;
    if (gem.error) errors.push(gem.error);
  }

  // Priority 2: Groq
  if (groqKey) {
    const grq = await callGroq(groqKey, systemPrompt, cleanMessages);
    if (grq.ok && grq.text) {
      return {
        status: 200,
        payload: {
          configured: true,
          provider: 'groq',
          model: grq.model,
          reply: grq.text,
          actionHints: deriveActionHints(lastUserMessage, grq.text, context.alertLevel || 'safe')
        }
      };
    }
    if (grq.status) upstreamStatus = grq.status;
    if (grq.error) errors.push(grq.error);
  }

  return {
    status: upstreamStatus,
    payload: {
      configured: true,
      reason: upstreamStatus === 429 ? 'quota_exceeded' : upstreamStatus === 401 || upstreamStatus === 403 ? 'invalid_api_key' : 'upstream_error',
      error: errors.join(' | ') || 'Upstream LLM provider temporarily unavailable.'
    }
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ reason: 'method_not_allowed', error: 'Method not allowed. Use POST /api/chat.' });
    return;
  }

  const result = await processChatRequest(req.body, process.env);
  res.status(result.status).json(result.payload);
}
