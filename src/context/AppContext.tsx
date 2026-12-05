import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type { Language, RiskLevel, ShelterInfo, ScenarioData, ChatMessage, LiveWeather, ChatFollowUp } from '../types';
import { SCENARIOS } from '../data/scenarios';
import { TRANSLATIONS } from '../data/translations';
import { fetchLiveWeather, geocodeLocationQuery, hasWeatherKey, detectIpLocation } from '../services/weather';
import { buildLiveScenario, fetchNearbyRealShelters } from '../services/liveRiskEngine';
import { 
  askSafetyAiStreaming, 
  prefetchTriageCache, 
  buildLocalFallbackReply,
  hasGeminiKey,
  detectQueryLanguage
} from '../services/safetyAi';
import { buildHumaneSafetyReply, detectDetailedIntent, INITIAL_FOLLOW_UP_CHIPS } from '../data/triageProtocols';
import { type ResolvedShelterRoute, toLatLng } from '../data/geo';
import { fetchWalkRoute } from '../services/googleMaps';

import { useAuth } from './AuthContext';
import { DEFAULT_THEME_ID, getThemeById, applyTheme, THEME_REGISTRY } from '../data/themes';
import { DEFAULT_AVATAR_ID } from '../components/PresetAvatars';
import { saveUserAvatar, getCachedAvatar, type SaveAvatarResult } from '../services/avatarStorage';
import { doc, updateDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';

export type AppTab = 'status' | 'map' | 'assistant' | 'sos' | 'settings';

interface AppContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  scenario: RiskLevel;
  setScenario: (scenario: RiskLevel) => void;
  isLiveMode: boolean;
  setIsLiveMode: (live: boolean) => void;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  currentScenario: ScenarioData;
  selectedShelter: ShelterInfo;
  setSelectedShelter: (shelter: ShelterInfo) => void;
  isRefreshing: boolean;
  refreshFeeds: () => void;
  weather: LiveWeather | null;
  weatherError: string | null;
  userLocation: { lat: number; lon: number } | null;
  gpsAccuracyMeters: number | null;
  locationError: string | null;
  isGpsLocked: boolean;
  locating: boolean;
  locateMe: () => void;
  searchLocation: (query: string) => Promise<boolean>;
  clearMyLocation: () => void;
  checklist: Record<string, boolean>;
  toggleChecklistItem: (id: string) => void;
  soundEnabled: boolean;
  toggleSound: () => void;
  messages: ChatMessage[];
  isAiThinking: boolean;
  thinkingStatusText: string;
  skipStreaming: () => void;
  activeFollowUpChips: ChatFollowUp[];
  sendChatMessage: (text: string) => void;
  isSpeaking: boolean;
  speakText: (text: string) => void;
  stopSpeaking: () => void;
  t: typeof TRANSLATIONS.en;
  askAssistantDirectly: (promptKey: 'pack' | 'drive' | 'power' | 'trapped') => void;

  // Appearance & Theme Management
  themeId: string;
  setThemeId: (id: string) => void;
  reduceEffects: boolean;
  setReduceEffects: (val: boolean) => void;
  reduceMotion: boolean;
  setReduceMotion: (val: boolean) => void;

  // Unified Shelter Route Cache & Map Theme Layer Sync
  shelterRoutes: Record<string, ResolvedShelterRoute>;
  setShelterRoute: (route: ResolvedShelterRoute) => void;
  mapLayerOverride: 'auto' | 'roadmap' | 'dark' | 'terrain' | 'hybrid';
  setMapLayerOverride: (layer: 'auto' | 'roadmap' | 'dark' | 'terrain' | 'hybrid') => void;

  // Civilian Profile & Avatar Customization
  avatarUrl: string;
  updateAvatar: (newAvatar: string) => Promise<SaveAvatarResult>;
  displayName: string;
  updateDisplayName: (name: string) => Promise<void>;
  isSavingProfile: boolean;
}

const DEFAULT_MY_COORDS = { lat: 4.5975, lon: 101.0901 }; // Ipoh, Perak center

const DEFAULT_SEREMBAN_SHELTERS: ShelterInfo[] = [
  {
    id: 'shelter-ipoh-1',
    name: 'Dewan Serbaguna Komuniti Ipoh',
    nameBm: 'Dewan Serbaguna Komuniti Ipoh',
    area: 'Bandaraya Ipoh, Perak',
    distanceKm: 0.59,
    walkMinutes: 7,
    driveMinutes: 3,
    status: 'open',
    capacityCurrent: 0,
    capacityTotal: 400,
    address: 'Jalan Sultan Abdul Jalil, 30450 Ipoh, Perak',
    phone: '+605-208 3333',
    amenities: ['food', 'water', 'medical', 'bedding', 'power'],
    coords: { x: 75, y: 28 },
    lat: 4.5933,
    lon: 101.0869
  },
  {
    id: 'shelter-ipoh-2',
    name: 'SKIpoh (Pusat Pemindahan Sementara)',
    nameBm: 'SK Ipoh (Pusat Pemindahan Sementara)',
    area: 'Taman Canning, Ipoh',
    distanceKm: 1.45,
    walkMinutes: 18,
    driveMinutes: 5,
    status: 'open',
    capacityCurrent: 24,
    capacityTotal: 350,
    address: 'Lebuh Cecil Rae, Taman Canning, 31400 Ipoh, Perak',
    phone: '+605-545 1240',
    amenities: ['food', 'water', 'power', 'bedding'],
    coords: { x: 24, y: 74 },
    lat: 4.6026,
    lon: 101.0853
  },
  {
    id: 'shelter-ipoh-3',
    name: 'Kompleks Belia dan Sukan Ipoh',
    nameBm: 'Kompleks Belia dan Sukan Ipoh',
    area: 'Kampung Simee, Ipoh',
    distanceKm: 2.3,
    walkMinutes: 28,
    driveMinutes: 7,
    status: 'open',
    capacityCurrent: 68,
    capacityTotal: 500,
    address: 'Jalan Ghazali Jawi, 31400 Ipoh, Perak',
    phone: '+605-547 5631',
    amenities: ['food', 'water', 'medical', 'bedding', 'power'],
    coords: { x: 80, y: 58 },
    lat: 4.5920,
    lon: 101.0963
  }
];

export const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isGuest, userProfile } = useAuth();

  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('terra_guard_lang');
      return saved === 'bm' || saved === 'en' ? saved : 'en';
    } catch {
      return 'en';
    }
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('terra_guard_lang', lang);
    } catch {
      // ignore
    }
  };

  const [scenario, setScenario] = useState<RiskLevel>('safe');
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const tabParam = params.get('tab');
        if (tabParam === 'sos' || tabParam === 'map' || tabParam === 'assistant' || tabParam === 'settings' || tabParam === 'status') {
          return tabParam;
        }
      }
    } catch {
      // ignore
    }
    return 'status';
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isAiThinking, setIsAiThinking] = useState(false);

  // Live GPS & Location Coordinates
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(() => {
    try {
      const raw = localStorage.getItem('terra_guard_live_coords_v4');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.lat === 'number' && typeof parsed?.lon === 'number') {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_MY_COORDS;
  });
  const [isGpsLocked, setIsGpsLocked] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem('terra_guard_live_coords_v4'));
    } catch {
      return false;
    }
  });
  const [gpsAccuracyMeters, setGpsAccuracyMeters] = useState<number | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const hasRealGpsRef = useRef(false);
  const weatherReqSeqRef = useRef(0);

  // Live weather + Malaysian IPU + Live Shelters -> Dynamic Real-Life Scenario
  const [weather, setWeather] = useState<LiveWeather | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [liveShelters, setLiveShelters] = useState<ShelterInfo[]>(DEFAULT_SEREMBAN_SHELTERS);
  const [liveScenario, setLiveScenario] = useState<ScenarioData>(() => ({
    ...SCENARIOS.safe,
    id: 'safe',
    locationName: 'Ipoh',
    locationArea: 'Perak, Malaysia',
    lat: DEFAULT_MY_COORDS.lat,
    lon: DEFAULT_MY_COORDS.lon,
    nearestShelterId: DEFAULT_SEREMBAN_SHELTERS[0].id,
    shelters: DEFAULT_SEREMBAN_SHELTERS,
    hazards: [],
    isLive: true
  }));

  const [isLiveMode, setIsLiveModeState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('terra_guard_live_mode_v2');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const setIsLiveMode = (val: boolean) => {
    setIsLiveModeState(val);
    try {
      localStorage.setItem('terra_guard_live_mode_v2', String(val));
    } catch {
      // ignore
    }
  };

  const currentScenario = isLiveMode ? liveScenario : (SCENARIOS[scenario] || SCENARIOS.advisory);
  const [selectedShelter, setSelectedShelter] = useState<ShelterInfo>(currentScenario.shelters[0]);

  // Unified shelter walking route cache (shared between Status dashboard, Preview Map, and Live Map)
  const [shelterRoutes, setShelterRoutes] = useState<Record<string, ResolvedShelterRoute>>({});
  const setShelterRoute = useCallback((route: ResolvedShelterRoute) => {
    setShelterRoutes(prev => {
      const existing = prev[route.shelterId];
      if (
        existing &&
        existing.originKey === route.originKey &&
        existing.meters === route.meters &&
        existing.walkMinutes === route.walkMinutes &&
        existing.isRoadRoute === route.isRoadRoute
      ) {
        return prev;
      }
      return { ...prev, [route.shelterId]: route };
    });
  }, []);

  // Map tile layer preference: 'auto' follows active theme (Dark for Monsoon Slate, Map for Light themes)
  const [mapLayerOverride, setMapLayerOverride] = useState<'auto' | 'roadmap' | 'dark' | 'terrain' | 'hybrid'>('auto');

  useEffect(() => {
    if (currentScenario.shelters.length > 0) {
      setSelectedShelter(currentScenario.shelters[0]);
    }
  }, [currentScenario.nearestShelterId, currentScenario.lat, currentScenario.lon, isLiveMode, scenario]);

  // Pre-resolve walking route for active/nearest shelter so Status & Live Map always agree with zero flash
  useEffect(() => {
    const targetShelter = selectedShelter || currentScenario.shelters[0];
    if (!targetShelter) return;
    let cancelled = false;
    const origin =
      isGpsLocked && userLocation
        ? { lat: userLocation.lat, lng: userLocation.lon }
        : { lat: currentScenario.lat, lng: currentScenario.lon };
    const originKey = `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}`;
    const dest = toLatLng(currentScenario, targetShelter.coords.x, targetShelter.coords.y, targetShelter.lat, targetShelter.lon);

    fetchWalkRoute(origin, dest)
      .then(r => {
        if (cancelled) return;
        setShelterRoute({
          shelterId: targetShelter.id,
          originKey,
          meters: r.meters,
          distanceKm: r.distanceKm,
          walkMinutes: r.walkMinutes,
          driveMinutes: r.driveMinutes,
          path: r.path,
          isRoadRoute: r.isRoadRoute
        });
      })
      .catch(() => {
        // Ignore; Haversine fallback in getShelterMetrics handles offline
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentScenario,
    selectedShelter,
    isGpsLocked,
    userLocation,
    setShelterRoute
  ]);

  // Offline checklist state with localStorage
  const [checklist, setChecklist] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('aman_checklist');
      return saved ? JSON.parse(saved) : { docs: true, power: true };
    } catch {
      return { docs: true, power: true };
    }
  });

  const toggleChecklistItem = (id: string) => {
    setChecklist(prev => {
      const updated = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem('aman_checklist', JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
  };

  const playChime = () => {
    if (!soundEnabled) return;
    try {
      const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); // A5
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } catch {
      // AudioContext unavailable or restricted
    }
  };

  const toggleSound = () => {
    setSoundEnabled(prev => !prev);
  };

  const activeCoords = userLocation ?? DEFAULT_MY_COORDS;

  const loadWeatherAndRisk = useCallback(async (coordsOverride?: { lat: number; lon: number }) => {
    const target = coordsOverride ?? activeCoords;
    if (!hasWeatherKey()) {
      setWeatherError('missing-key');
      return;
    }
    const reqId = ++weatherReqSeqRef.current;
    try {
      const w = await fetchLiveWeather(target.lat, target.lon, language);
      if (reqId !== weatherReqSeqRef.current) return;
      setWeather(w);
      setWeatherError(null);

      const shelters = await fetchNearbyRealShelters(target.lat, target.lon, w.placeName);
      if (reqId !== weatherReqSeqRef.current) return;
      setLiveShelters(shelters);

      const dynamicScenario = buildLiveScenario(target.lat, target.lon, w, shelters);
      setLiveScenario(dynamicScenario);
      setScenario(dynamicScenario.riskLevel);
    } catch (e) {
      if (reqId !== weatherReqSeqRef.current) return;
      setWeatherError(e instanceof Error ? e.message : 'Weather unavailable');
    }
  }, [activeCoords.lat, activeCoords.lon, language]);

  // Recompute scenario labels when weather or shelters update
  useEffect(() => {
    if (weather && liveShelters.length > 0) {
      const updated = buildLiveScenario(activeCoords.lat, activeCoords.lon, weather, liveShelters);
      setLiveScenario(updated);
      setScenario(updated.riskLevel);
    }
  }, [weather, liveShelters, activeCoords.lat, activeCoords.lon]);

  useEffect(() => {
    void loadWeatherAndRisk();
    const id = window.setInterval(() => void loadWeatherAndRisk(), 10 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [loadWeatherAndRisk]);

  const locateMe = useCallback(() => {
    setIsLiveMode(true);
    if (!('geolocation' in navigator)) {
      setLocationError(
        language === 'bm'
          ? 'Pelayar ini tidak menyokong GPS.'
          : 'Geolocation is not supported by this browser.'
      );
      setLocating(false);
      return;
    }
    setLocating(true);
    setWeatherError(null);
    setLocationError(null);

    const onGpsSuccess = (pos: GeolocationPosition) => {
      const coords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      hasRealGpsRef.current = true;
      setGpsAccuracyMeters(
        typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy)
          : null
      );
      setLocationError(null);
      setUserLocation(coords);
      setIsGpsLocked(true);
      setIsLiveMode(true);
      // Immediately move the live scenario center to the new GPS fix while telemetry refreshes
      setLiveScenario(prev => ({
        ...prev,
        lat: coords.lat,
        lon: coords.lon
      }));
      try {
        localStorage.setItem('terra_guard_live_coords_v4', JSON.stringify(coords));
      } catch {
        // ignore
      }
      setLocating(false);
      playChime();
      void loadWeatherAndRisk(coords);
    };

    const fallbackToIp = (err?: GeolocationPositionError) => {
      if (err?.code === 1) {
        setLocationError(
          language === 'bm'
            ? 'Akses lokasi ditolak. Benarkan lokasi di tetapan pelayar atau gunakan carian bandar.'
            : 'Location permission denied. Enable location in browser settings or search your town.'
        );
      } else if (err) {
        setLocationError(
          language === 'bm'
            ? 'Isyarat GPS tepat tidak tersedia — menggunakan anggaran kawasan.'
            : 'Exact GPS fix unavailable — using approximate area.'
        );
      }

      if (hasRealGpsRef.current) {
        setLocating(false);
        return;
      }

      detectIpLocation().then(ipLoc => {
        if (ipLoc && !hasRealGpsRef.current) {
          const coords = { lat: ipLoc.lat, lon: ipLoc.lon };
          setUserLocation(coords);
          setIsGpsLocked(true);
          setIsLiveMode(true);
          setLiveScenario(prev => ({
            ...prev,
            lat: coords.lat,
            lon: coords.lon,
            locationName: ipLoc.placeName || prev.locationName,
            locationArea: ipLoc.region || prev.locationArea
          }));
          void loadWeatherAndRisk(coords);
        }
      }).finally(() => {
        setLocating(false);
      });
    };

    const tryLowAccuracyGps = () => {
      navigator.geolocation.getCurrentPosition(
        onGpsSuccess,
        (err) => fallbackToIp(err),
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 30000 }
      );
    };

    navigator.geolocation.getCurrentPosition(
      onGpsSuccess,
      (err) => {
        if (err.code === 1) {
          // Permission explicitly denied — don't stall on a second prompt/retry
          fallbackToIp(err);
          return;
        }
        // Retry with Wi-Fi / cell-tower accuracy if high-accuracy GPS times out
        tryLowAccuracyGps();
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, [loadWeatherAndRisk, language]);

  // Automatically detect user location (real GPS preferred; IP only as fast non-overwriting fallback)
  useEffect(() => {
    let isMounted = true;
    const initLocation = async () => {
      const saved = localStorage.getItem('terra_guard_live_coords_v4');
      if (isMounted && 'geolocation' in navigator) {
        locateMe();
      }
      if (!saved) {
        const ipLoc = await detectIpLocation();
        if (isMounted && ipLoc && !hasRealGpsRef.current) {
          const coords = { lat: ipLoc.lat, lon: ipLoc.lon };
          setUserLocation(coords);
          setLiveScenario(prev => ({
            ...prev,
            lat: coords.lat,
            lon: coords.lon,
            locationName: ipLoc.placeName || prev.locationName,
            locationArea: ipLoc.region || prev.locationArea
          }));
          void loadWeatherAndRisk(coords);
        }
      }
    };
    void initLocation();
    return () => { isMounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const searchLocation = async (query: string): Promise<boolean> => {
    setLocating(true);
    setWeatherError(null);
    setIsLiveMode(true);
    try {
      const geo = await geocodeLocationQuery(query);
      if (!geo) {
        setWeatherError(
          language === 'bm'
            ? `Lokasi "${query}" tidak ditemui. Cuba nama bandar atau daerah di Malaysia.`
            : `Could not find "${query}". Try a Malaysian city, town, or district name.`
        );
        setLocating(false);
        return false;
      }
      const coords = { lat: geo.lat, lon: geo.lon };
      hasRealGpsRef.current = true;
      setLocationError(null);
      setGpsAccuracyMeters(null);
      setUserLocation(coords);
      setIsGpsLocked(true);
      setLiveScenario(prev => ({
        ...prev,
        lat: coords.lat,
        lon: coords.lon,
        locationName: geo.label.split(',')[0]?.trim() || prev.locationName
      }));
      try {
        localStorage.setItem('terra_guard_live_coords_v4', JSON.stringify(coords));
      } catch {
        // ignore
      }
      await loadWeatherAndRisk(coords);
      playChime();
      setLocating(false);
      return true;
    } catch {
      setLocating(false);
      return false;
    }
  };

  const clearMyLocation = () => {
    setUserLocation(DEFAULT_MY_COORDS);
    setIsGpsLocked(false);
    try {
      localStorage.removeItem('terra_guard_live_coords_v4');
    } catch {
      // ignore
    }
  };

  const refreshFeeds = async () => {
    setIsRefreshing(true);
    playChime();
    await loadWeatherAndRisk();
    setIsRefreshing(false);
  };

  // Chatbot State
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'm-init',
      sender: 'assistant',
      text:
        language === 'bm'
          ? 'Selamat datang ke Bantuan Keselamatan Terra Guard. Saya teman keselamatan anda untuk situasi cuaca & bencana di Perak. Pilih topik di bawah atau tanya sebarang soalan kecemasan.'
          : 'Welcome to Terra Guard Safety Assistant. I am your emergency companion for Perak weather & disaster situations. Select a prompt below or ask any safety question.',
      timestamp: 'Just now',
      authority: language === 'bm' ? 'Garis Panduan Sah Pertahanan Awam Kebangsaan' : 'Verified National Civil Defence Guidelines',
      followUps: INITIAL_FOLLOW_UP_CHIPS[language] || INITIAL_FOLLOW_UP_CHIPS.en
    }
  ]);

  const [activeFollowUpChips, setActiveFollowUpChips] = useState<ChatFollowUp[]>(() =>
    INITIAL_FOLLOW_UP_CHIPS[language] || INITIAL_FOLLOW_UP_CHIPS.en
  );

  const [thinkingStatusText, setThinkingStatusText] = useState<string>('');
  const streamingSkipRequestedRef = useRef(false);

  const skipStreaming = useCallback(() => {
    streamingSkipRequestedRef.current = true;
  }, []);

  useEffect(() => {
    setMessages(prev => {
      if (prev.length === 1 && prev[0].id === 'm-init') {
        return [
          {
            id: 'm-init',
            sender: 'assistant',
            text:
              language === 'bm'
                ? 'Selamat datang ke Bantuan Keselamatan Terra Guard. Saya teman keselamatan anda untuk situasi cuaca & bencana di Perak. Pilih topik di bawah atau tanya sebarang soalan kecemasan.'
                : 'Welcome to Terra Guard Safety Assistant. I am your emergency companion for Perak weather & disaster situations. Select a prompt below or ask any safety question.',
            timestamp: 'Just now',
            authority: language === 'bm' ? 'Garis Panduan Sah Pertahanan Awam Kebangsaan' : 'Verified National Civil Defence Guidelines',
            followUps: INITIAL_FOLLOW_UP_CHIPS[language] || INITIAL_FOLLOW_UP_CHIPS.en
          }
        ];
      }
      return prev;
    });
    setActiveFollowUpChips(INITIAL_FOLLOW_UP_CHIPS[language] || INITIAL_FOLLOW_UP_CHIPS.en);
  }, [language]);

  // Prefetch verified triage cache on scenario, shelter, or language change
  useEffect(() => {
    prefetchTriageCache(language, currentScenario, selectedShelter);
  }, [language, currentScenario, selectedShelter]);

  const formatNow = () =>
    new Date().toLocaleTimeString(language === 'bm' ? 'ms-MY' : 'en-MY', {
      hour: 'numeric',
      minute: '2-digit'
    });

  const sendChatMessage = async (userText: string) => {
    const trimmed = userText.trim();
    if (!trimmed) return;

    const lower = trimmed.toLowerCase();
    if (lower === 'view nearest open shelter' || lower === 'lihat pusat pemindahan terdekat') {
      setActiveTab('map');
      return;
    }
    if (lower === 'emergency sos hotline' || lower === 'talian kecemasan terus sos') {
      setActiveTab('sos');
      return;
    }

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
      timestamp: formatNow()
    };

    setMessages(prev => [...prev, userMsg]);

    const ctx = {
      language,
      scenario: currentScenario,
      selectedShelter,
      weather,
      userLocation: activeCoords
    };

    // 1. Contextual Thinking Indicator
    streamingSkipRequestedRef.current = false;
    const locName = currentScenario.locationName || 'Ipoh';
    const effectiveLang = detectQueryLanguage(trimmed, language);
    const detectedIntent = detectDetailedIntent(trimmed);
    const isCasualTurn = detectedIntent === 'greeting' || detectedIntent === 'gratitude' || detectedIntent === 'identity';

    setThinkingStatusText(
      isCasualTurn
        ? (effectiveLang === 'bm' ? `Menyemak status semasa ${locName}...` : `Checking ${locName} live status...`)
        : (effectiveLang === 'bm'
            ? `Menyemak amaran & protokol keselamatan ${locName}...`
            : `Checking ${locName} advisory & safety protocols...`)
    );
    setIsAiThinking(true);

    const streamId = `a-${Date.now()}`;

    // Realistic thinking state (420ms for casual turns, 650ms for safety protocols)
    await new Promise(r => setTimeout(r, isCasualTurn ? 420 : 650));
    setIsAiThinking(false);

    // 2. Decide whether to use real Gemini model or local humane engine
    const isOnlineWithGemini = hasGeminiKey() && navigator.onLine;

    // Add streaming placeholder bubble
    const placeholderMsg: ChatMessage = {
      id: streamId,
      sender: 'assistant',
      text: '',
      isStreaming: true,
      timestamp: formatNow()
    };
    setMessages(prev => [...prev, placeholderMsg]);

    if (!isOnlineWithGemini) {
      // Offline / Demo Mode: realistic word-by-word streaming typewriter
      const humane = buildHumaneSafetyReply(trimmed, effectiveLang, currentScenario, selectedShelter, weather);
      const fullText = humane.humaneText;
      const chunks = fullText.split(/(\s+)/);
      let accumulated = '';

      for (let i = 0; i < chunks.length; i++) {
        if (streamingSkipRequestedRef.current) {
          accumulated = fullText;
          break;
        }
        accumulated += chunks[i];
        if (i % 2 === 0 || i === chunks.length - 1) {
          setMessages(prev =>
            prev.map(m => (m.id === streamId ? { ...m, text: accumulated } : m))
          );
          await new Promise(r => setTimeout(r, 22));
        }
      }

      const finalMsg: ChatMessage = {
        id: streamId,
        sender: 'assistant',
        text: fullText,
        authority: humane.authority,
        actionPills: humane.actionPills,
        followUps: humane.followUps,
        source: 'offline',
        isStreaming: false,
        timestamp: formatNow(),
        verificationSummary: humane.authority,
        steps: [fullText],
        suggestions: humane.followUps.map(f => f.prompt)
      };

      setMessages(prev => prev.map(m => (m.id === streamId ? finalMsg : m)));
      setActiveFollowUpChips(humane.followUps);
      playChime();
      return;
    }

    // 3. Live Gemini Model Mode: stream SSE tokens
    try {
      const reply = await askSafetyAiStreaming(
        trimmed,
        ctx,
        messages.map(m => ({ sender: m.sender, text: m.text })),
        {
          onChunk: (_chunk, accumulated) => {
            if (streamingSkipRequestedRef.current) return;
            setMessages(prev =>
              prev.map(m => (m.id === streamId ? { ...m, text: accumulated } : m))
            );
          },
          onFirstSentence: (firstSentence) => {
            if (isSpeaking) {
              speakText(firstSentence);
            }
          }
        }
      );

      const finalMsg: ChatMessage = {
        id: streamId,
        sender: 'assistant',
        text: reply.humaneText || reply.title,
        authority: reply.authority,
        actionPills: reply.actionPills,
        followUps: reply.followUps,
        source: reply.source,
        canRetry: reply.canRetry,
        retryPrompt: reply.retryPrompt,
        isStreaming: false,
        timestamp: formatNow(),
        verificationSummary: reply.authority,
        steps: [reply.humaneText || reply.title],
        suggestions: reply.followUps?.map(f => f.prompt) || []
      };

      setMessages(prev => prev.map(m => (m.id === streamId ? finalMsg : m)));
      if (reply.followUps && reply.followUps.length > 0) {
        setActiveFollowUpChips(reply.followUps);
      }
      playChime();
    } catch {
      const fallback = buildLocalFallbackReply(trimmed, ctx, false);
      const fallbackMsg: ChatMessage = {
        id: streamId,
        sender: 'assistant',
        text: fallback.humaneText,
        authority: fallback.authority,
        actionPills: fallback.actionPills,
        followUps: fallback.followUps,
        source: 'offline',
        hotlines: fallback.hotlines,
        canRetry: true,
        retryPrompt: trimmed,
        isStreaming: false,
        timestamp: formatNow(),
        verificationSummary: fallback.authority,
        steps: [fallback.humaneText],
        suggestions: fallback.followUps?.map(f => f.prompt) || []
      };
      setMessages(prev => prev.map(m => (m.id === streamId ? fallbackMsg : m)));
      if (fallback.followUps && fallback.followUps.length > 0) {
        setActiveFollowUpChips(fallback.followUps);
      }
    } finally {
      setIsAiThinking(false);
    }
  };

  const askAssistantDirectly = (promptKey: 'pack' | 'drive' | 'power' | 'trapped') => {
    setActiveTab('assistant');
    const userPrompt =
      promptKey === 'pack'
        ? language === 'bm'
          ? 'Apa yang patut saya kemas sekarang?'
          : 'What should I pack right now?'
        : promptKey === 'drive'
          ? language === 'bm'
            ? 'Bolehkah saya pandu kereta redah air?'
            : 'Can I drive through water?'
          : promptKey === 'power'
            ? language === 'bm'
              ? 'Perlukah tutup suis utama elektrik?'
              : 'Should I switch off the main breaker?'
            : language === 'bm'
              ? 'Apa tindakan jika air masuk rumah?'
              : 'What if water enters my house?';

    sendChatMessage(userPrompt);
  };

  // Text to Speech with Early Sentence Playback Queue
  const speechQueueRef = useRef<string[]>([]);
  const isSpeechCancelledRef = useRef<boolean>(false);

  const speakText = (text: string) => {
    if (!('speechSynthesis' in window)) {
      alert('Speech synthesis is not supported on this browser.');
      return;
    }
    window.speechSynthesis.cancel();
    isSpeechCancelledRef.current = false;

    // Split text into readable sentences for early playback
    const sentences = (text.match(/[^.!?\n]+[.!?\n]+/g) || [text])
      .map(s => s.trim())
      .filter(Boolean);

    if (sentences.length === 0) return;

    speechQueueRef.current = [...sentences];
    setIsSpeaking(true);

    const speakNext = () => {
      if (isSpeechCancelledRef.current || speechQueueRef.current.length === 0) {
        setIsSpeaking(false);
        return;
      }
      const nextSentence = speechQueueRef.current.shift()!;
      const utterance = new SpeechSynthesisUtterance(nextSentence);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      utterance.lang = language === 'bm' ? 'ms-MY' : 'en-US';
      utterance.onend = () => {
        speakNext();
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
      };
      window.speechSynthesis.speak(utterance);
    };

    speakNext();
  };

  const stopSpeaking = () => {
    isSpeechCancelledRef.current = true;
    speechQueueRef.current = [];
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const t = TRANSLATIONS[language];

  // ─── Theme & Appearance Management ──────────────────────────────────────────
  const [themeId, setThemeIdState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('terra_guard_theme');
      if (saved && THEME_REGISTRY.some(t => t.id === saved)) {
        return saved;
      }
      if (saved && saved !== DEFAULT_THEME_ID) {
        try {
          localStorage.setItem('terra_guard_theme', DEFAULT_THEME_ID);
        } catch {}
      }
      return DEFAULT_THEME_ID;
    } catch {
      return DEFAULT_THEME_ID;
    }
  });

  const [reduceEffects, setReduceEffectsState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('terra_guard_reduce_effects') === 'true';
    } catch {
      return false;
    }
  });

  const [reduceMotion, setReduceMotionState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('terra_guard_reduce_motion') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const themeConfig = getThemeById(themeId);
    applyTheme(themeConfig, reduceEffects, reduceMotion);
    // Auto-sync map layer with theme unless user explicitly chose Satellite or Terrain
    setMapLayerOverride(prev => (prev === 'roadmap' || prev === 'dark' ? 'auto' : prev));
  }, [themeId, reduceEffects, reduceMotion]);

  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const profileTheme = (userProfile as any)?.themeId;
    if (profileTheme) {
      if (THEME_REGISTRY.some(t => t.id === profileTheme)) {
        setThemeIdState(profileTheme);
        try {
          localStorage.setItem('terra_guard_theme', profileTheme);
        } catch {}
      } else {
        setThemeIdState(DEFAULT_THEME_ID);
        try {
          localStorage.setItem('terra_guard_theme', DEFAULT_THEME_ID);
        } catch {}
        if (user && !isGuest) {
          updateDoc(doc(db, 'users', user.uid), { themeId: DEFAULT_THEME_ID }).catch(console.warn);
        }
      }
    }
  }, [userProfile, user, isGuest]);

  const setThemeId = (newId: string) => {
    setThemeIdState(newId);
    try {
      localStorage.setItem('terra_guard_theme', newId);
    } catch (e) {
      console.warn('[AppContext] Could not save theme to localStorage:', e);
    }
    if (user && !isGuest) {
      updateDoc(doc(db, 'users', user.uid), { themeId: newId }).catch(err => {
        console.warn('[AppContext] Could not sync theme to Firestore:', err);
      });
    }
  };

  const setReduceEffects = (val: boolean) => {
    setReduceEffectsState(val);
    try {
      localStorage.setItem('terra_guard_reduce_effects', String(val));
    } catch (e) {
      console.warn('[AppContext] Could not save reduceEffects to localStorage:', e);
    }
    if (user && !isGuest) {
      updateDoc(doc(db, 'users', user.uid), { reduceEffects: val }).catch(console.warn);
    }
  };

  const setReduceMotion = (val: boolean) => {
    setReduceMotionState(val);
    try {
      localStorage.setItem('terra_guard_reduce_motion', String(val));
    } catch (e) {
      console.warn('[AppContext] Could not save reduceMotion to localStorage:', e);
    }
    if (user && !isGuest) {
      updateDoc(doc(db, 'users', user.uid), { reduceMotion: val }).catch(console.warn);
    }
  };

  // ─── Profile & Avatar Customization ─────────────────────────────────────────
  const [avatarUrl, setAvatarUrlState] = useState<string>(() => {
    const cached = getCachedAvatar(user?.uid, isGuest);
    if (cached) return cached;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (userProfile as any)?.avatarUrl || DEFAULT_AVATAR_ID;
  });

  const [displayName, setDisplayNameState] = useState<string>(() => {
    if (isGuest) {
      try {
        const guestName = localStorage.getItem('terra_guard_guest_name');
        if (guestName && guestName !== 'Emergency Guest Civilian') return guestName;
      } catch {}
      return 'Guest User';
    }
    const rawName = userProfile?.fullName || user?.displayName || 'User';
    return rawName === 'Emergency Guest Civilian' ? 'Guest User' : rawName;
  });

  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);

  useEffect(() => {
    if (userProfile?.fullName) {
      const normalized = userProfile.fullName === 'Emergency Guest Civilian' ? 'Guest User' : userProfile.fullName;
      setDisplayNameState(normalized);
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const remoteAvatar = (userProfile as any)?.avatarUrl;
    if (remoteAvatar) {
      setAvatarUrlState(remoteAvatar);
    }
  }, [userProfile]);

  const updateAvatar = async (newAvatar: string): Promise<SaveAvatarResult> => {
    setIsSavingProfile(true);
    setAvatarUrlState(newAvatar);
    try {
      const result = await saveUserAvatar(user?.uid, isGuest, newAvatar);
      setAvatarUrlState(result.url);
      return result;
    } finally {
      setIsSavingProfile(false);
    }
  };

  const updateDisplayName = async (name: string): Promise<void> => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setIsSavingProfile(true);
    setDisplayNameState(trimmed);
    try {
      if (isGuest) {
        localStorage.setItem('terra_guard_guest_name', trimmed);
      } else if (user) {
        try {
          await setDoc(doc(db, 'users', user.uid), { fullName: trimmed, updatedAt: new Date() }, { merge: true });
        } catch (fsErr) {
          console.warn('[AppContext] Firestore offline, saved name to localStorage:', fsErr);
        }
        localStorage.setItem(`terra_guard_user_name_${user.uid}`, trimmed);
      }
    } finally {
      setIsSavingProfile(false);
    }
  };

  return (
    <AppContext.Provider
      value={{
        language,
        setLanguage,
        scenario,
        setScenario,
        isLiveMode,
        setIsLiveMode,
        activeTab,
        setActiveTab,
        currentScenario,
        selectedShelter,
        setSelectedShelter,
        isRefreshing,
        refreshFeeds,
        weather,
        weatherError,
        userLocation,
        gpsAccuracyMeters,
        locationError,
        isGpsLocked,
        locating,
        locateMe,
        searchLocation,
        clearMyLocation,
        checklist,
        toggleChecklistItem,
        soundEnabled,
        toggleSound,
        messages,
        isAiThinking,
        thinkingStatusText,
        skipStreaming,
        activeFollowUpChips,
        sendChatMessage,
        isSpeaking,
        speakText,
        stopSpeaking,
        t,
        askAssistantDirectly,
        themeId,
        setThemeId,
        reduceEffects,
        setReduceEffects,
        reduceMotion,
        setReduceMotion,
        shelterRoutes,
        setShelterRoute,
        mapLayerOverride,
        setMapLayerOverride,
        avatarUrl,
        updateAvatar,
        displayName,
        updateDisplayName,
        isSavingProfile
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
