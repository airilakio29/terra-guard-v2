import type { Language, ScenarioData, ShelterInfo, LiveWeather, ChatActionPill, ChatFollowUp } from '../types';
import { 
  buildHumaneSafetyReply,
  detectDetailedIntent, 
  VERIFIED_EMERGENCY_HOTLINES 
} from '../data/triageProtocols';

const GEMINI_KEY = import.meta.env.VITE_GEMINI_API_KEY as string | undefined;
const GROQ_KEY = import.meta.env.VITE_GROQ_API_KEY as string | undefined;

export const hasGeminiKey = () => Boolean(GEMINI_KEY || GROQ_KEY);

export interface SafetyAiReply {
  title: string;
  humaneText: string;
  authority: string;
  actionPills: ChatActionPill[];
  followUps: ChatFollowUp[];
  source: 'gemini' | 'offline';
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
  weather: LiveWeather | null;
  userLocation?: { lat: number; lon: number } | null;
}

/**
 * In-memory LRU-style cache for fast repeated and prefetched queries.
 */
const replyCache = new Map<string, SafetyAiReply>();

export function getCacheKey(text: string, lang: Language, scenarioId: string): string {
  const norm = text.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${scenarioId}:${lang}:${norm}`;
}

/**
 * Prefetches and caches verified triage answers for the current language and scenario.
 */
export function prefetchTriageCache(_lang: Language, scenario: ScenarioData, selectedShelter: ShelterInfo) {
  const keys: Array<'pack' | 'drive' | 'power' | 'trapped'> = ['pack', 'drive', 'power', 'trapped'];
  for (const k of keys) {
    const enHumane = buildHumaneSafetyReply(k, 'en', scenario, selectedShelter, null);
    const bmHumane = buildHumaneSafetyReply(k, 'bm', scenario, selectedShelter, null);

    const enReply: SafetyAiReply = {
      title: enHumane.title,
      humaneText: enHumane.humaneText,
      authority: enHumane.authority,
      actionPills: enHumane.actionPills,
      followUps: enHumane.followUps,
      source: 'offline',
      steps: [enHumane.humaneText],
      suggestions: enHumane.followUps.map(f => f.prompt),
      hotlines: VERIFIED_EMERGENCY_HOTLINES
    };

    const bmReply: SafetyAiReply = {
      title: bmHumane.title,
      humaneText: bmHumane.humaneText,
      authority: bmHumane.authority,
      actionPills: bmHumane.actionPills,
      followUps: bmHumane.followUps,
      source: 'offline',
      steps: [bmHumane.humaneText],
      suggestions: bmHumane.followUps.map(f => f.prompt),
      hotlines: VERIFIED_EMERGENCY_HOTLINES
    };

    replyCache.set(getCacheKey(k, 'en', scenario.id), enReply);
    replyCache.set(getCacheKey(k, 'bm', scenario.id), bmReply);
  }
}

/**
 * Detects if the user query was phrased in Bahasa Melayu or English.
 */
export function detectQueryLanguage(text: string, fallback: Language): Language {
  const lower = text.toLowerCase();
  const bmWords = /\b(hai|helo|salam|assalamualaikum|apa|khabar|terima\s+kasih|baik|faham|ada|adakah|banjir|ke|di|dekat|kat|macam|mana|boleh|tak|tidak|perlu|patut|saya|kami|rumah|air|naik|jalan|kereta|selamat|sekarang|hari|ini|tolong|bantuan|sungai|hujan|cuaca|kemas|suis|tutup|lantai|basah|fius|siapa|awak|anda)\b/;
  const enWords = /\b(hi|hello|hey|morning|evening|thanks|thank|is|are|there|flood|flooding|in|at|near|what|how|can|should|my|house|water|rising|safe|now|today|help|shelter|drive|pack|power|breaker|floor|wet|fuse|weather|rain|who|you)\b/;
  const bmMatch = bmWords.test(lower);
  const enMatch = enWords.test(lower);
  if (bmMatch && !enMatch) return 'bm';
  if (enMatch && !bmMatch) return 'en';
  return fallback;
}

/**
 * Instant local responder with humane, empathetic context-aware replies.
 */
export function getInstantTriageReply(
  userText: string,
  ctx: SafetyAiContext
): SafetyAiReply | null {
  const effectiveLang = detectQueryLanguage(userText, ctx.language);
  const humane = buildHumaneSafetyReply(userText, effectiveLang, ctx.scenario, ctx.selectedShelter, ctx.weather);
  return {
    title: humane.title,
    humaneText: humane.humaneText,
    authority: humane.authority,
    actionPills: humane.actionPills,
    followUps: humane.followUps,
    source: 'offline',
    verificationSummary: humane.authority,
    steps: [humane.humaneText],
    suggestions: humane.followUps.map(f => f.prompt),
    hotlines: VERIFIED_EMERGENCY_HOTLINES
  };
}

/**
 * Fallback emergency response using the smart intent-aware local engine.
 */
export function buildLocalFallbackReply(
  userText: string,
  ctx: SafetyAiContext,
  isTimeout: boolean = false
): SafetyAiReply {
  const effectiveLang = detectQueryLanguage(userText, ctx.language);
  const humane = buildHumaneSafetyReply(userText, effectiveLang, ctx.scenario, ctx.selectedShelter, ctx.weather);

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
    steps: [humane.humaneText],
    suggestions: humane.followUps.map(f => f.prompt)
  };
}

export interface StreamCallbacks {
  onChunk?: (chunk: string, fullText: string) => void;
  onFirstSentence?: (sentence: string) => void;
}

/**
 * Builds the dynamic conversational system prompt containing live app telemetry.
 */
function buildDynamicSystemPrompt(ctx: SafetyAiContext, effectiveLang: Language): string {
  const isBm = effectiveLang === 'bm';
  const shelter = ctx.selectedShelter;
  const shelterName = isBm && shelter.nameBm ? shelter.nameBm : shelter.name;
  const riskLabel = ctx.scenario.riskLevel === 'danger'
    ? 'Critical Warning (Flash Flood Alert)'
    : ctx.scenario.riskLevel === 'advisory'
      ? 'Advisory Alert (Heavy Rain)'
      : 'Safe Condition';

  const rainMm = ctx.weather
    ? `${ctx.weather.rain24hMm.toFixed(1)} mm`
    : ctx.scenario.riskLevel === 'safe' ? '6 mm' : ctx.scenario.riskLevel === 'advisory' ? '44 mm' : '92 mm';
  const weatherCondition = ctx.weather?.description || (ctx.scenario.riskLevel === 'safe' ? 'Partly cloudy' : 'Heavy rain');
  const tempStr = ctx.weather ? `${Math.round(ctx.weather.tempC)}°C` : '28°C';
  const ipuStr = ctx.weather ? `${ctx.weather.ipuIndex} (${ctx.weather.ipuCategory})` : '52 (Moderate)';

  return `You are Terra Guard, a warm, calm, and intelligent Malaysian citizen disaster companion for Perak.
Language: Respond strictly in ${isBm ? 'natural Malaysian Bahasa Melayu (BM)' : 'natural, clear English (EN)'} matching the user's message.

LIVE TELEMETRY CONTEXT:
- Location: ${ctx.scenario.locationName} (${ctx.scenario.locationArea})
- Current Alert Level: ${riskLabel}
- Weather Condition: ${weatherCondition}, Temperature: ${tempStr}, 24h Rainfall Forecast: ${rainMm}
- Air Quality (DOE IPU): ${ipuStr}
- Nearest Verified Shelter (PPS): ${shelterName} (${shelter.distanceKm} km away, ~${shelter.walkMinutes} min walk, Capacity: ${shelter.capacityCurrent}/${shelter.capacityTotal}, Address: ${shelter.address}, Phone: ${shelter.phone})
- Emergency Hotlines: MERS 999, Bomba 994, TNB Careline 15454, JKM 15999.

CRITICAL INSTRUCTIONS:
1. Respond naturally, warmly, and concisely like a real human civil defence responder — NEVER dump a rigid SOP form unless the user asks a safety procedure question.
2. MATCH THE USER'S INTENT:
   - If the user says "hi", "hello", "hey", "salam", or a casual greeting: greet them warmly, briefly mention their current local status in ${ctx.scenario.locationName} (${riskLabel}, ${weatherCondition.toLowerCase()}), and ask how you can help. Do NOT dump evacuation steps or ask about indoor flood water levels during Safe Condition.
   - If the user says "thanks", "ok", or "terima kasih": reply warmly and briefly.
   - If the user asks a specific question (weather, shelter, breaker/electricity, driving, packing): answer their exact question using the live telemetry above.
3. FORMATTING:
   - Only use bullet points (• **Lead Title:** description) when giving multi-step safety instructions or structured facts.
   - NEVER output raw double colons (::).
   - Keep responses under 180 words.`;
}

/**
 * High-performance Safety AI Streamer:
 * Connects to Gemini (or Groq if configured) with full conversation memory and live telemetry,
 * and gracefully falls back to the smart intent-aware local engine when offline or unconfigured.
 */
export async function askSafetyAiStreaming(
  userText: string,
  ctx: SafetyAiContext,
  history: { sender: 'user' | 'assistant'; text: string }[] = [],
  callbacks?: StreamCallbacks
): Promise<SafetyAiReply> {
  const effectiveLang = detectQueryLanguage(userText, ctx.language);
  const isBm = effectiveLang === 'bm';

  // 1. If offline or no LLM API key configured, use the smart intent-aware local engine
  if ((!GEMINI_KEY && !GROQ_KEY) || !navigator.onLine) {
    const fallback = buildLocalFallbackReply(userText, ctx, false);
    if (callbacks?.onChunk) {
      callbacks.onChunk(fallback.humaneText, fallback.humaneText);
    }
    if (callbacks?.onFirstSentence) {
      callbacks.onFirstSentence(fallback.humaneText.split('\n')[0]);
    }
    return fallback;
  }

  const systemInstruction = buildDynamicSystemPrompt(ctx, effectiveLang);
  const humaneTemplate = buildHumaneSafetyReply(userText, effectiveLang, ctx.scenario, ctx.selectedShelter, ctx.weather);
  const detailedIntent = detectDetailedIntent(userText);

  // Filter recent conversation history (up to last 6 turns) for multi-turn context memory
  const recentHistory = history
    .filter(h => h.text && h.text.trim().length > 0)
    .slice(-6);

  // 2. If Groq API key is configured and Gemini key is not
  if (GROQ_KEY && !GEMINI_KEY) {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${GROQ_KEY}`
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          temperature: 0.3,
          max_tokens: 450,
          messages: [
            { role: 'system', content: systemInstruction },
            ...recentHistory.map(h => ({
              role: h.sender === 'user' ? 'user' : 'assistant',
              content: h.text
            })),
            { role: 'user', content: userText }
          ]
        })
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        console.error(`[SafetyAI] Groq API error (${response.status}):`, errBody);
      } else {
        const data = await response.json();
        const text = (data?.choices?.[0]?.message?.content || '').trim().replace(/::+/g, ':');
        if (text) {
          if (callbacks?.onChunk) callbacks.onChunk(text, text);
          return {
            title: humaneTemplate.title,
            humaneText: text,
            authority: humaneTemplate.authority,
            actionPills: humaneTemplate.actionPills,
            followUps: humaneTemplate.followUps,
            source: 'gemini',
            steps: [text],
            suggestions: humaneTemplate.followUps.map(f => f.prompt),
            hotlines: VERIFIED_EMERGENCY_HOTLINES
          };
        }
      }
    } catch (err) {
      console.error('[SafetyAI] Groq request failed, falling back to local engine:', err);
    }
  }

  // 3. Gemini Streaming API with Conversation Memory
  if (GEMINI_KEY) {
    const contents = [
      ...recentHistory.map(h => ({
        role: h.sender === 'user' ? 'user' : 'model',
        parts: [{ text: h.text }]
      })),
      { role: 'user', parts: [{ text: userText }] }
    ];

    const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];

    for (const model of models) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7500);

      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${GEMINI_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemInstruction }] },
              contents,
              generationConfig: {
                temperature: 0.3,
                maxOutputTokens: 480
              }
            })
          }
        );

        clearTimeout(timeoutId);

        if (!response.ok || !response.body) {
          const errText = await response.text().catch(() => '');
          console.error(`[SafetyAI] Gemini model ${model} returned HTTP ${response.status}:`, errText);
          continue;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let accumulatedText = '';
        let firstSentenceSpoken = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith('data: ')) {
              const jsonStr = trimmed.slice(6).trim();
              if (jsonStr === '[DONE]') continue;
              try {
                const data = JSON.parse(jsonStr);
                const partText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
                if (partText) {
                  accumulatedText += partText;
                  const cleanAcc = accumulatedText.replace(/::+/g, ':');
                  if (callbacks?.onChunk) {
                    callbacks.onChunk(partText, cleanAcc);
                  }

                  if (!firstSentenceSpoken && callbacks?.onFirstSentence) {
                    const match = cleanAcc.match(/^([^\n.!?]+[.!?\n])/);
                    if (match && match[1].trim().length > 10) {
                      firstSentenceSpoken = true;
                      callbacks.onFirstSentence(match[1].trim());
                    }
                  }
                }
              } catch {
                // Ignore partial SSE JSON frame
              }
            }
          }
        }

        if (accumulatedText.trim().length > 0) {
          const cleanFinal = accumulatedText.trim().replace(/::+/g, ':');
          return {
            title: detailedIntent === 'power' ? (isBm ? 'Keselamatan Elektrik' : 'Electrical Safety') : humaneTemplate.title,
            humaneText: cleanFinal,
            authority: humaneTemplate.authority,
            actionPills: humaneTemplate.actionPills,
            followUps: humaneTemplate.followUps,
            source: 'gemini',
            steps: [cleanFinal],
            suggestions: humaneTemplate.followUps.map(f => f.prompt),
            hotlines: VERIFIED_EMERGENCY_HOTLINES
          };
        }
      } catch (err: unknown) {
        clearTimeout(timeoutId);
        console.error(`[SafetyAI] Gemini model ${model} fetch failed:`, err);
        const isAbort = err instanceof Error && err.name === 'AbortError';
        if (isAbort) {
          return buildLocalFallbackReply(userText, ctx, true);
        }
      }
    }
  }

  return buildLocalFallbackReply(userText, ctx, false);
}

export async function askSafetyAi(userText: string, ctx: SafetyAiContext): Promise<SafetyAiReply> {
  return askSafetyAiStreaming(userText, ctx);
}
