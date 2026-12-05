import type { Language, ScenarioData, ShelterInfo, LiveWeather, ChatActionPill, ChatFollowUp } from '../types';
import {
  buildHumaneSafetyReply,
  VERIFIED_EMERGENCY_HOTLINES
} from '../data/triageProtocols';
import { getShelterMetrics, type ResolvedShelterRoute } from '../data/geo';

const DEV_GEMINI_KEY = (import.meta.env.DEV ? (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) : undefined)?.trim();
const DEV_GROQ_KEY = (import.meta.env.DEV ? (import.meta.env.VITE_GROQ_API_KEY as string | undefined) : undefined)?.trim();

export const hasGeminiKey = () => Boolean(DEV_GEMINI_KEY || DEV_GROQ_KEY);

export interface SafetyAiReply {
  title: string;
  humaneText: string;
  authority: string;
  actionPills: ChatActionPill[];
  followUps: ChatFollowUp[];
  source: 'live' | 'gemini' | 'offline';
  aiProvider?: 'gemini' | 'groq' | 'offline';
  verificationSummary?: string;
  sourcesChecked?: string[];
  steps: string[];
  suggestions: string[];
  hotlines?: { name: string; number: string; purposeEn: string; purposeBm: string }[];
  canRetry?: boolean;
  retryPrompt?: string;
}

export interface SafetyAiContext {
  language: Language;
  scenario: ScenarioData;
  selectedShelter: ShelterInfo;
  resolvedRoute?: ResolvedShelterRoute | null;
  weather: LiveWeather | null;
  userLocation?: { lat: number; lon: number } | null;
}

/**
 * Prefetch hook retained for compatibility with AppContext lifecycle.
 */
export function prefetchTriageCache(_lang: Language, _scenario: ScenarioData, _selectedShelter: ShelterInfo) {
  // No-op: responses dynamically reflect latest unified shelter route & live telemetry
}

/**
 * Detects if the user query was phrased in Bahasa Melayu or English.
 */
export function detectQueryLanguage(text: string, fallback: Language): Language {
  const lower = text.toLowerCase();
  const bmWords =
    /\b(hai|helo|salam|assalamualaikum|apa|khabar|terima\s+kasih|baik|faham|ada|adakah|banjir|ke|di|dekat|kat|macam|mana|boleh|tak|tidak|perlu|patut|saya|kami|rumah|air|naik|masuk|jalan|kereta|mogok|selamat|sekarang|hari|ini|tolong|bantuan|sungai|hujan|cuaca|jerebu|kemas|suis|tutup|lantai|basah|fius|renjat|siapa|awak|anda|terkandas|terperangkap|lemas|keluarga)\b/;
  const enWords =
    /\b(hi|hello|hey|morning|evening|thanks|thank|test|testing|is|are|there|flood|flooded|flooding|rn|in|at|near|what|how|can|should|my|house|home|room|water|rising|safe|now|today|help|shelter|drive|driving|stalled|pack|power|breaker|floor|wet|fuse|shock|weather|rain|haze|who|you|stuck|stranded|trapped|drown|drowning|family)\b/;
  const bmMatch = bmWords.test(lower);
  const enMatch = enWords.test(lower);
  if (bmMatch && !enMatch) return 'bm';
  if (enMatch && !bmMatch) return 'en';
  return fallback;
}

/**
 * Fallback emergency response using the smart intent-aware local engine with unified shelter metrics.
 */
export function buildLocalFallbackReply(
  userText: string,
  ctx: SafetyAiContext,
  isTimeout: boolean = false
): SafetyAiReply {
  const effectiveLang = detectQueryLanguage(userText, ctx.language);
  const humane = buildHumaneSafetyReply(
    userText,
    effectiveLang,
    ctx.scenario,
    ctx.selectedShelter,
    ctx.weather,
    ctx.resolvedRoute
  );

  return {
    title: humane.title,
    humaneText: humane.humaneText,
    authority: humane.authority,
    actionPills: humane.actionPills,
    followUps: humane.followUps,
    verificationSummary: humane.authority,
    canRetry: isTimeout,
    retryPrompt: isTimeout ? userText : undefined,
    hotlines: VERIFIED_EMERGENCY_HOTLINES,
    source: 'offline',
    aiProvider: 'offline',
    steps: [humane.humaneText],
    suggestions: humane.followUps.map(f => f.prompt)
  };
}

export interface StreamCallbacks {
  onChunk?: (chunk: string, fullText: string) => void;
  onFirstSentence?: (sentence: string) => void;
}

interface ServerActionHints {
  showShelterMap?: boolean;
  showSos?: boolean;
  showMers999?: boolean;
  showTnb?: boolean;
  showBomba?: boolean;
}

function buildActionPillsFromHints(
  hints: ServerActionHints | undefined,
  ctx: SafetyAiContext,
  isBm: boolean
): ChatActionPill[] {
  if (!hints) return [];
  const pills: ChatActionPill[] = [];
  const metrics = getShelterMetrics(ctx.selectedShelter, ctx.resolvedRoute);
  const shelterName = isBm && ctx.selectedShelter.nameBm ? ctx.selectedShelter.nameBm : ctx.selectedShelter.name;

  if (hints.showSos) {
    pills.push({
      label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS',
      type: 'sos'
    });
  }
  if (hints.showMers999) {
    pills.push({
      label: isBm ? 'Hubungi MERS 999' : 'Call MERS 999',
      type: 'call',
      payload: '999'
    });
  }
  if (hints.showTnb && !hints.showMers999) {
    pills.push({
      label: isBm ? 'Hubungi TNB Careline (15454)' : 'Call TNB Careline (15454)',
      type: 'call',
      payload: '15454'
    });
  }
  if (hints.showBomba && !hints.showMers999) {
    pills.push({
      label: isBm ? 'Hubungi Bomba (994)' : 'Call Bomba (994)',
      type: 'call',
      payload: '994'
    });
  }
  if (hints.showShelterMap) {
    pills.push({
      label: isBm
        ? `Navigasi ke ${shelterName} (${metrics.distanceKm} km)`
        : `Navigate to ${shelterName} (${metrics.distanceKm} km)`,
      type: 'map',
      payload: ctx.selectedShelter.id
    });
  }
  return pills.slice(0, 3);
}

/**
 * Calls POST /api/chat (Vercel Serverless Function in production, Vite dev middleware locally).
 * Logs structured diagnostics to console.error on any non-200 or non-JSON response.
 */
async function callServerChatApi(
  userText: string,
  ctx: SafetyAiContext,
  history: { sender: 'user' | 'assistant'; text: string }[],
  effectiveLang: Language
): Promise<SafetyAiReply | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    console.error('[TerraGuard AI]', 'offline', 'Browser is offline (navigator.onLine === false).');
    return null;
  }

  const isBm = effectiveLang === 'bm';
  const metrics = getShelterMetrics(ctx.selectedShelter, ctx.resolvedRoute);
  const shelterName = isBm && ctx.selectedShelter.nameBm ? ctx.selectedShelter.nameBm : ctx.selectedShelter.name;

  const recentMessages = [
    ...history
      .filter(h => h.text && h.text.trim().length > 0)
      .slice(-9)
      .map(h => ({
        role: (h.sender === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: h.text.trim()
      })),
    { role: 'user' as const, content: userText }
  ];

  const payload = {
    language: effectiveLang,
    messages: recentMessages,
    context: {
      location: ctx.scenario.locationName,
      locationArea: ctx.scenario.locationArea,
      alertLevel: ctx.scenario.riskLevel,
      weather: ctx.weather?.description || (ctx.scenario.riskLevel === 'safe' ? 'Partly cloudy' : 'Heavy rain'),
      rainfallMm: ctx.weather?.rain24hMm ?? (ctx.scenario.riskLevel === 'safe' ? 0 : 44),
      temperatureC: ctx.weather?.tempC ?? 29,
      ipu: ctx.weather?.ipuIndex ?? 55,
      ipuCategory: ctx.weather?.ipuCategory ?? 'moderate',
      nearestShelter: {
        name: shelterName,
        distanceKm: metrics.distanceKm,
        walkMinutes: metrics.walkMinutes,
        driveMinutes: metrics.driveMinutes,
        capacityCurrent: ctx.selectedShelter.capacityCurrent,
        capacityTotal: ctx.selectedShelter.capacityTotal,
        available: metrics.availableSpots,
        address: ctx.selectedShelter.address,
        phone: ctx.selectedShelter.phone
      }
    }
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 14000);

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify(payload)
    });
    clearTimeout(timeoutId);

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const preview = await res.text().catch(() => '');
      console.error(
        '[TerraGuard AI]',
        res.status,
        `Expected JSON from /api/chat but got "${contentType || 'unknown'}". Endpoint may be missing (404) or rewritten to index.html. Preview: ${preview.slice(0, 120)}`
      );
      return null;
    }

    const data = (await res.json()) as {
      configured?: boolean;
      reason?: string;
      checkedEnvVars?: string[];
      provider?: 'gemini' | 'groq';
      model?: string;
      reply?: string;
      actionHints?: ServerActionHints;
      error?: string;
    };

    if (!res.ok || !data.reply) {
      console.error(
        '[TerraGuard AI]',
        res.status,
        data.error || data.reason || 'Empty reply from /api/chat',
        data.checkedEnvVars ? `(checked env vars: ${data.checkedEnvVars.join(', ')})` : ''
      );
      return null;
    }

    console.info(`[TerraGuard AI] 200 OK via /api/chat (${data.provider || 'gemini'} / ${data.model || 'flash'})`);

    const localMeta = buildHumaneSafetyReply(
      userText,
      effectiveLang,
      ctx.scenario,
      ctx.selectedShelter,
      ctx.weather,
      ctx.resolvedRoute
    );
    const cleanReply = data.reply.trim().replace(/::+/g, ':');
    const actionPills = buildActionPillsFromHints(data.actionHints, ctx, isBm);

    return {
      title: localMeta.title,
      humaneText: cleanReply,
      authority:
        isBm
          ? 'Garis Panduan Sah NADMA & Telemetri Langsung'
          : 'Verified NADMA & Live Perak Telemetry',
      actionPills,
      followUps: localMeta.followUps,
      source: 'live',
      aiProvider: data.provider || 'gemini',
      steps: [cleanReply],
      suggestions: localMeta.followUps.map(f => f.prompt),
      hotlines: VERIFIED_EMERGENCY_HOTLINES
    };
  } catch (err) {
    clearTimeout(timeoutId);
    console.error('[TerraGuard AI]', 'network_error', err instanceof Error ? err.message : String(err));
    return null;
  }
}

/**
 * Primary Safety AI orchestrator:
 * 1. Calls POST /api/chat (Vercel Serverless Function in production, Vite dev middleware locally).
 * 2. In local DEV only, optionally falls back to direct client VITE_GEMINI_API_KEY / VITE_GROQ_API_KEY if /api/chat failed.
 * 3. Falls back smoothly to the emergency-first offline conversational engine with unified shelter metrics.
 */
export async function askSafetyAiStreaming(
  userText: string,
  ctx: SafetyAiContext,
  history: { sender: 'user' | 'assistant'; text: string }[] = [],
  callbacks?: StreamCallbacks
): Promise<SafetyAiReply> {
  const effectiveLang = detectQueryLanguage(userText, ctx.language);

  // 1. Always try /api/chat first (works in both Vercel production & local Vite dev)
  const serverReply = await callServerChatApi(userText, ctx, history, effectiveLang);
  if (serverReply) {
    if (callbacks?.onFirstSentence) {
      callbacks.onFirstSentence(serverReply.humaneText.split('\n')[0]);
    }
    return serverReply;
  }

  // 2. Production strictly routes through /api/chat; fall back to emergency-first offline engine if unavailable
  if (!import.meta.env.DEV || (!DEV_GEMINI_KEY && !DEV_GROQ_KEY) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    const fallback = buildLocalFallbackReply(userText, ctx, false);
    if (callbacks?.onFirstSentence) {
      callbacks.onFirstSentence(fallback.humaneText.split('\n')[0]);
    }
    return fallback;
  }

  // 3. Dev-only direct fallback if VITE_GEMINI_API_KEY or VITE_GROQ_API_KEY is present
  const isBm = effectiveLang === 'bm';
  const metrics = getShelterMetrics(ctx.selectedShelter, ctx.resolvedRoute);
  const shelterName = isBm && ctx.selectedShelter.nameBm ? ctx.selectedShelter.nameBm : ctx.selectedShelter.name;
  const systemInstruction = `You are Terra Guard AI, a warm, calm Malaysian civic safety companion for Perak.
Language: Reply naturally in the user's language (EN, BM, or Manglish).
CRITICAL SAFETY OVERRIDE: If the user reports active danger (water entering house, flooding, trapped, electrical hazard, injury), IMMEDIATELY prioritize physical safety with urgent step-by-step rescue actions (move high, dry-floor breaker check or TNB 15454, call MERS 999 / Bomba 994) — EVEN IF district sensors say Safe Condition. Never dismiss their report or say it is safe.
Live Context: ${ctx.scenario.locationName} (${ctx.scenario.riskLevel.toUpperCase()}), Weather: ${ctx.weather?.description || 'Partly cloudy'}, Temp: ${Math.round(ctx.weather?.tempC ?? 29)}°C, IPU: ${ctx.weather?.ipuIndex ?? 55}, Nearest Shelter: ${shelterName} (${metrics.distanceKm} km, ~${metrics.walkMinutes} min walk).
Never output double colons (::) and keep replies concise under 180 words.`;

  const recentHistory = history.filter(h => h.text?.trim()).slice(-9);
  const humaneMeta = buildHumaneSafetyReply(
    userText,
    effectiveLang,
    ctx.scenario,
    ctx.selectedShelter,
    ctx.weather,
    ctx.resolvedRoute
  );

  if (DEV_GEMINI_KEY) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(DEV_GEMINI_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [
              ...recentHistory.map(h => ({
                role: h.sender === 'user' ? 'user' : 'model',
                parts: [{ text: h.text }]
              })),
              { role: 'user', parts: [{ text: userText }] }
            ],
            generationConfig: { temperature: 0.45, maxOutputTokens: 480 }
          })
        }
      );
      if (res.ok) {
        const data = await res.json();
        const text = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim().replace(/::+/g, ':');
        if (text) {
          return {
            title: humaneMeta.title,
            humaneText: text,
            authority: isBm ? 'Garis Panduan Sah NADMA & Telemetri Langsung' : 'Verified NADMA & Live Perak Telemetry',
            actionPills: humaneMeta.actionPills,
            followUps: humaneMeta.followUps,
            source: 'live',
            aiProvider: 'gemini',
            steps: [text],
            suggestions: humaneMeta.followUps.map(f => f.prompt),
            hotlines: VERIFIED_EMERGENCY_HOTLINES
          };
        }
      } else {
        console.error('[TerraGuard AI]', res.status, 'Dev direct Gemini fallback failed.');
      }
    } catch (err) {
      console.error('[TerraGuard AI]', 'dev_gemini_error', err instanceof Error ? err.message : String(err));
    }
  }

  if (DEV_GROQ_KEY) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${DEV_GROQ_KEY}`
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          temperature: 0.45,
          max_tokens: 480,
          messages: [
            { role: 'system', content: systemInstruction },
            ...recentHistory.map(h => ({ role: h.sender === 'user' ? 'user' : 'assistant', content: h.text })),
            { role: 'user', content: userText }
          ]
        })
      });
      if (res.ok) {
        const data = await res.json();
        const text = (data?.choices?.[0]?.message?.content || '').trim().replace(/::+/g, ':');
        if (text) {
          return {
            title: humaneMeta.title,
            humaneText: text,
            authority: isBm ? 'Garis Panduan Sah NADMA & Telemetri Langsung' : 'Verified NADMA & Live Perak Telemetry',
            actionPills: humaneMeta.actionPills,
            followUps: humaneMeta.followUps,
            source: 'live',
            aiProvider: 'groq',
            steps: [text],
            suggestions: humaneMeta.followUps.map(f => f.prompt),
            hotlines: VERIFIED_EMERGENCY_HOTLINES
          };
        }
      } else {
        console.error('[TerraGuard AI]', res.status, 'Dev direct Groq fallback failed.');
      }
    } catch (err) {
      console.error('[TerraGuard AI]', 'dev_groq_error', err instanceof Error ? err.message : String(err));
    }
  }

  return buildLocalFallbackReply(userText, ctx, false);
}

export async function askSafetyAi(userText: string, ctx: SafetyAiContext): Promise<SafetyAiReply> {
  return askSafetyAiStreaming(userText, ctx);
}
