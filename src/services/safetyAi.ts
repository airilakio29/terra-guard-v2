import type { Language, ScenarioData, ShelterInfo, LiveWeather, ChatActionPill, ChatFollowUp } from '../types';
import {
  buildHumaneSafetyReply,
  VERIFIED_EMERGENCY_HOTLINES
} from '../data/triageProtocols';
import { getShelterMetrics, type ResolvedShelterRoute } from '../data/geo';

const GEMINI_KEY = import.meta.env.VITE_GEMINI_API_KEY as string | undefined;
const GROQ_KEY = import.meta.env.VITE_GROQ_API_KEY as string | undefined;

export const hasGeminiKey = () => Boolean(GEMINI_KEY || GROQ_KEY);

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
    /\b(hai|helo|salam|assalamualaikum|apa|khabar|terima\s+kasih|baik|faham|ada|adakah|banjir|ke|di|dekat|kat|macam|mana|boleh|tak|tidak|perlu|patut|saya|kami|rumah|air|naik|jalan|kereta|selamat|sekarang|hari|ini|tolong|bantuan|sungai|hujan|cuaca|kemas|suis|tutup|lantai|basah|fius|siapa|awak|anda|terkandas|keluarga)\b/;
  const enWords =
    /\b(hi|hello|hey|morning|evening|thanks|thank|test|testing|is|are|there|flood|flooding|in|at|near|what|how|can|should|my|house|water|rising|safe|now|today|help|shelter|drive|pack|power|breaker|floor|wet|fuse|weather|rain|who|you|stuck|stranded|family)\b/;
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

function buildActionPillsFromHints(
  hints: { showShelterMap?: boolean; showSos?: boolean; showTnb?: boolean; showBomba?: boolean } | undefined,
  ctx: SafetyAiContext,
  isBm: boolean
): ChatActionPill[] {
  if (!hints) return [];
  const pills: ChatActionPill[] = [];
  const metrics = getShelterMetrics(ctx.selectedShelter, ctx.resolvedRoute);
  const shelterName = isBm && ctx.selectedShelter.nameBm ? ctx.selectedShelter.nameBm : ctx.selectedShelter.name;

  if (hints.showTnb) {
    pills.push({
      label: isBm ? 'Hubungi TNB Careline (15454)' : 'Call TNB Careline (15454)',
      type: 'call',
      payload: '15454'
    });
  }
  if (hints.showBomba) {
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
  if (hints.showSos) {
    pills.push({
      label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS',
      type: 'sos'
    });
  }
  return pills.slice(0, 3);
}

/**
 * Calls the secure Vercel Serverless Function POST /api/chat (Gemini -> Groq)
 * with the last 10 conversation turns and unified live Perak telemetry.
 */
async function callServerChatApi(
  userText: string,
  ctx: SafetyAiContext,
  history: { sender: 'user' | 'assistant'; text: string }[],
  effectiveLang: Language
): Promise<SafetyAiReply | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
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
      return null;
    }

    const data = (await res.json()) as {
      configured?: boolean;
      provider?: 'gemini' | 'groq';
      model?: string;
      reply?: string;
      actionHints?: { showShelterMap?: boolean; showSos?: boolean; showTnb?: boolean; showBomba?: boolean };
      error?: string;
    };

    if (!res.ok || !data.reply) {
      if (data.configured === false) {
        console.info('[SafetyAI] /api/chat not configured yet (set GEMINI_API_KEY or GROQ_API_KEY in Vercel); using offline companion.');
      } else {
        console.warn(`[SafetyAI] /api/chat returned HTTP ${res.status}:`, data.error);
      }
      return null;
    }

    console.info(`[SafetyAI] Live AI reply received via /api/chat (${data.provider || 'gemini'} / ${data.model || 'flash'})`);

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
    console.warn('[SafetyAI] /api/chat request unavailable, falling back:', err);
    return null;
  }
}

/**
 * Primary Safety AI orchestrator:
 * 1. Calls secure serverless POST /api/chat (supports GEMINI_API_KEY & GROQ_API_KEY on Vercel & Vite dev).
 * 2. Falls back cleanly to direct client key if configured locally.
 * 3. Falls back smoothly to our upgraded offline conversational engine with unified shelter metrics.
 */
export async function askSafetyAiStreaming(
  userText: string,
  ctx: SafetyAiContext,
  history: { sender: 'user' | 'assistant'; text: string }[] = [],
  callbacks?: StreamCallbacks
): Promise<SafetyAiReply> {
  const effectiveLang = detectQueryLanguage(userText, ctx.language);

  // 1. Try secure serverless /api/chat endpoint first
  const serverReply = await callServerChatApi(userText, ctx, history, effectiveLang);
  if (serverReply) {
    if (callbacks?.onFirstSentence) {
      callbacks.onFirstSentence(serverReply.humaneText.split('\n')[0]);
    }
    return serverReply;
  }

  // 2. If offline or no client fallback key, use upgraded local conversational engine
  if ((!GEMINI_KEY && !GROQ_KEY) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    const fallback = buildLocalFallbackReply(userText, ctx, false);
    if (callbacks?.onFirstSentence) {
      callbacks.onFirstSentence(fallback.humaneText.split('\n')[0]);
    }
    return fallback;
  }

  // 3. Direct client fallback if developer set VITE_GEMINI_API_KEY / VITE_GROQ_API_KEY without server proxy
  const isBm = effectiveLang === 'bm';
  const metrics = getShelterMetrics(ctx.selectedShelter, ctx.resolvedRoute);
  const shelterName = isBm && ctx.selectedShelter.nameBm ? ctx.selectedShelter.nameBm : ctx.selectedShelter.name;
  const systemInstruction = `You are Terra Guard AI, a warm, calm Malaysian civic safety companion for Perak.
Language: Reply naturally in the user's language (EN, BM, or Manglish).
Live Context: ${ctx.scenario.locationName} (${ctx.scenario.riskLevel.toUpperCase()}), Weather: ${ctx.weather?.description || 'Partly cloudy'}, Temp: ${Math.round(ctx.weather?.tempC ?? 29)}°C, IPU: ${ctx.weather?.ipuIndex ?? 55}, Nearest Shelter: ${shelterName} (${metrics.distanceKm} km, ~${metrics.walkMinutes} min walk).
Respond warmly to greetings/tests, use live telemetry for safety/shelter/weather questions, never output double colons (::), and keep replies concise under 180 words.`;

  const recentHistory = history.filter(h => h.text?.trim()).slice(-9);
  const humaneMeta = buildHumaneSafetyReply(
    userText,
    effectiveLang,
    ctx.scenario,
    ctx.selectedShelter,
    ctx.weather,
    ctx.resolvedRoute
  );

  if (GEMINI_KEY) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_KEY)}`,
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
      }
    } catch (err) {
      console.error('[SafetyAI] Direct Gemini fallback failed:', err);
    }
  }

  return buildLocalFallbackReply(userText, ctx, false);
}

export async function askSafetyAi(userText: string, ctx: SafetyAiContext): Promise<SafetyAiReply> {
  return askSafetyAiStreaming(userText, ctx);
}
