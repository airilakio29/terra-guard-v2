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

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface LiveTelemetryContext {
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

interface ChatRequestBody {
  messages?: IncomingMessage[];
  context?: LiveTelemetryContext;
  language?: 'en' | 'bm';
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
        : 'SAFE CONDITION (All Clear)';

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
Mirror the user's natural language automatically — whether they write in English, Bahasa Melayu, or Malaysian Manglish ("lah", "bro", "ok tak", "banjir kat area ni ke").

LIVE TELEMETRY RIGHT NOW (Ground all local answers strictly in these exact numbers):
- Location: ${loc}${area}
- Alert Level: ${alertLabel}
- Weather: ${weatherDesc}, Temperature: ${tempC}, 24h Rainfall: ${rainMm}
- Air Quality (DOE IPU): ${ipuStr}
- Nearest Verified Shelter (PPS): ${shelterLine}
- Verified 24/7 Malaysian Emergency Hotlines: MERS 999 (Police/Ambulance/Emergency), Bomba 994 (Flood Boat & Water Rescue), TNB Careline 15454 (Power Cutoff / Downed Cables), JKM Talian Kasih 15999 (Welfare & PPS Relief).

CONVERSATIONAL RULES:
1. Respond like a genuinely attentive, empathetic human Malaysian civil defence responder — NEVER like a rigid SOP form or brochure.
2. Understand and reply naturally to ANYTHING the user says:
   - Casual greetings ("Hello Terra Guard", "hi", "salam", "hey"): greet them warmly, briefly note that ${loc} is currently in ${alertLabel} (${weatherDesc.toLowerCase()}, ${tempC}, IPU ${typeof context.ipu === 'number' ? context.ipu : 55}), and ask how you can help. Do NOT dump evacuation steps or ask about floodwater inside their house during Safe Condition.
   - Test pings ("test", "testing", "ping"): reply warmly and playfully/reassuringly confirming Terra Guard AI is live and monitoring ${loc} (${alertLabel}).
   - Distress, stranded, or location-specific questions (e.g. "I'm stuck near Seri Iskandar with my family, what should I do?"): stay calm and practical, give immediate high-ground/safety actions, cite the exact nearest shelter (${shelter?.name || 'nearest PPS'} at ${shelter?.distanceKm ?? 0.72} km / ~${shelter?.walkMinutes ?? 9} min walk) AND Bomba 994 / MERS 999 if trapped, and end with a brief caring check-in question.
   - Shelter / weather / IPU / breaker / driving / Go-Bag questions: answer accurately using the live numbers above (NEVER contradict the shelter distance ${shelter?.distanceKm ?? 0.72} km).
3. FORMATTING:
   - Keep responses concise and easy to scan on a mobile screen (under 180 words unless urgent multi-step rescue guidance is needed).
   - Only use bullet points (formatted as "• **Bold Lead:** concise guidance") when giving multi-step safety instructions.
   - NEVER output raw double colons (::) or fabricated shelter names/phone numbers.`;
}

function deriveActionHints(userText: string, replyText: string, alertLevel: string) {
  const combined = `${userText} ${replyText}`.toLowerCase();
  const showTnb = /\b(15454|tnb|breaker|fuse|fius|suis|elektrik|electric|power\s*cut|downed\s*(wire|cable))\b/.test(combined);
  const showBomba = /\b(994|bomba|boat|rescue|trapped|terperangkap|stuck|stranded|terkandas|stalled|rising\s*water)\b/.test(combined);
  const showSos =
    alertLevel === 'danger' ||
    /\b(sos|999|994|trapped|terperangkap|stuck|stranded|terkandas|emergency|kecemasan|rescue|penyelamat|stalled|wet\s*(floor|fuse|breaker)|lantai.*basah)\b/.test(
      combined
    );
  const showShelterMap =
    alertLevel === 'danger' ||
    /\b(shelter|pps|pusat\s*pemindahan|dewan|evacuat|pindah|route|laluan|navigate|navigasi|stuck|stranded|terkandas|flood|banjir)\b/.test(
      combined
    );

  return { showShelterMap, showSos, showTnb, showBomba };
}

async function callGemini(
  apiKey: string,
  systemPrompt: string,
  messages: IncomingMessage[]
): Promise<{ text: string; model: string } | null> {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
  const contents = messages.map(m => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content }]
  }));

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
        console.error(`[api/chat] Gemini ${model} HTTP ${res.status}:`, errBody.slice(0, 300));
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
        return { text: text.replace(/::+/g, ':'), model };
      }
    } catch (err) {
      clearTimeout(timer);
      console.error(`[api/chat] Gemini ${model} error:`, err);
    }
  }
  return null;
}

async function callGroq(
  apiKey: string,
  systemPrompt: string,
  messages: IncomingMessage[]
): Promise<{ text: string; model: string } | null> {
  const model = 'llama-3.3-70b-versatile';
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
      console.error(`[api/chat] Groq HTTP ${res.status}:`, errBody.slice(0, 300));
      return null;
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = (data?.choices?.[0]?.message?.content || '').trim();
    if (text) {
      return { text: text.replace(/::+/g, ':'), model };
    }
  } catch (err) {
    clearTimeout(timer);
    console.error('[api/chat] Groq error:', err);
  }
  return null;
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
    return res.status(405).json({ error: 'Method not allowed. Use POST /api/chat.' });
  }

  const geminiKey = (process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim();
  const groqKey = (process.env.GROQ_API_KEY || process.env.VITE_GROQ_API_KEY || '').trim();

  if (!geminiKey && !groqKey) {
    return res.status(503).json({
      configured: false,
      error: 'No LLM API key configured on server. Add GEMINI_API_KEY or GROQ_API_KEY in Vercel Environment Variables.'
    });
  }

  let body: ChatRequestBody = {};
  if (typeof req.body === 'string') {
    try {
      body = JSON.parse(req.body) as ChatRequestBody;
    } catch {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
  } else if (req.body && typeof req.body === 'object') {
    body = req.body as ChatRequestBody;
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const cleanMessages: IncomingMessage[] = rawMessages
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim().length > 0)
    .slice(-10)
    .map(m => ({
      role: m.role,
      content: m.content.trim().slice(0, 1500)
    }));

  if (cleanMessages.length === 0) {
    return res.status(400).json({ error: 'At least one message is required.' });
  }

  const language: 'en' | 'bm' = body.language === 'bm' ? 'bm' : 'en';
  const context: LiveTelemetryContext = body.context || {};
  const systemPrompt = buildSystemPrompt(context, language);
  const lastUserMessage = [...cleanMessages].reverse().find(m => m.role === 'user')?.content || '';

  // Priority 1: Google Gemini
  if (geminiKey) {
    const gem = await callGemini(geminiKey, systemPrompt, cleanMessages);
    if (gem) {
      return res.status(200).json({
        configured: true,
        provider: 'gemini',
        model: gem.model,
        reply: gem.text,
        actionHints: deriveActionHints(lastUserMessage, gem.text, context.alertLevel || 'safe')
      });
    }
  }

  // Priority 2: Groq
  if (groqKey) {
    const grq = await callGroq(groqKey, systemPrompt, cleanMessages);
    if (grq) {
      return res.status(200).json({
        configured: true,
        provider: 'groq',
        model: grq.model,
        reply: grq.text,
        actionHints: deriveActionHints(lastUserMessage, grq.text, context.alertLevel || 'safe')
      });
    }
  }

  return res.status(502).json({
    configured: true,
    error: 'Upstream LLM provider temporarily unavailable.'
  });
}
