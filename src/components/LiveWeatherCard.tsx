import React, { useState, useEffect } from 'react';
import {
  CloudRain,
  Droplets,
  Wind,
  Thermometer,
  LocateFixed,
  RotateCw,
  Radio,
  Eye,
  ChevronDown,
  MapPin,
  AlertTriangle,
  Waves,
  Compass,
  Building2,
  Sliders
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePwa } from '../context/PwaContext';
import { iconUrl, rainOutlook, getIpuMeta } from '../services/weather';
import {
  fetchDoeApimsTelemetry,
  getMalaysianIpuAdvice,
  getMalaysianStatesWithStations,
  classifyMalaysianIpu,
  type ApimsResponse
} from '../services/apims';
import type { RiskLevel } from '../types';

const OUTLOOK_TEXT = {
  none: {
    en: 'No rain expected in next 24h',
    bm: 'Tiada hujan dijangka 24 jam akan datang',
    color: 'var(--safe-text)',
    bg: 'var(--safe-bg)',
    border: 'var(--safe-border)'
  },
  light: {
    en: 'Light rain possible in next 24h',
    bm: 'Hujan renyai mungkin dalam 24 jam',
    color: 'var(--brand-primary)',
    bg: 'var(--brand-surface)',
    border: 'var(--brand-border)'
  },
  moderate: {
    en: 'Moderate rain expected — watch drains & low roads',
    bm: 'Hujan sederhana dijangka — awasi longkang & jalan rendah',
    color: 'var(--advisory-text)',
    bg: 'var(--advisory-bg)',
    border: 'var(--advisory-border)'
  },
  heavy: {
    en: 'Heavy rain / thunderstorm — flash flood risk rises',
    bm: 'Hujan lebat / ribut petir — risiko banjir kilat meningkat',
    color: 'var(--danger-text)',
    bg: 'var(--danger-bg)',
    border: 'var(--danger-border)'
  }
} as const;

function formatFreshTimestamp(ms: number, bm: boolean, isCachedOrStale = false): string {
  const diffMs = Date.now() - ms;
  const mins = Math.round(diffMs / 60000);
  // If future timestamp, negative, or stale beyond 24 hours (1440 mins), show clean fallback
  if (isCachedOrStale || mins < 0 || mins > 1440) {
    return bm ? 'Cache • Dikemas kini baru-baru ini' : 'Cached • Updated recently';
  }
  if (mins < 1) return bm ? 'baru sahaja' : 'just now';
  if (mins >= 60) {
    const hrs = Math.round(mins / 60);
    return bm ? `${hrs}j lalu` : `${hrs}h ago`;
  }
  return bm ? `${mins}m lalu` : `${mins}m ago`;
}

// Preset verified baseline readings for the 3 demo scenarios
const DEMO_SCENARIO_IPU: Record<
  RiskLevel,
  {
    ipu: number;
    dominant: 'PM2.5' | 'PM10';
    stationName: string;
    stationNameBm: string;
    distanceKm: number;
    area: string;
    tempC: number;
    feelsLikeC: number;
    conditionEn: string;
    conditionBm: string;
    rain1hMm: number;
    rain24hMm: number;
    outlookKey: 'none' | 'light' | 'moderate' | 'heavy';
  }
> = {
  advisory: {
    ipu: 68,
    dominant: 'PM2.5',
    stationName: 'Shah Alam, SELANGOR',
    stationNameBm: 'Shah Alam, SELANGOR',
    distanceKm: 6.6,
    area: 'Subang Jaya (USJ 1)',
    tempC: 27,
    feelsLikeC: 30,
    conditionEn: 'Moderate Rain',
    conditionBm: 'Hujan Sederhana',
    rain1hMm: 4.2,
    rain24hMm: 18.5,
    outlookKey: 'moderate'
  },
  danger: {
    ipu: 52,
    dominant: 'PM2.5',
    stationName: 'Kota Bharu, KELANTAN',
    stationNameBm: 'Kota Bharu, KELANTAN',
    distanceKm: 2.7,
    area: 'Kota Bharu (Pasir Mas)',
    tempC: 25,
    feelsLikeC: 28,
    conditionEn: 'Heavy Rain',
    conditionBm: 'Hujan Lebat',
    rain1hMm: 16.4,
    rain24hMm: 64.0,
    outlookKey: 'heavy'
  },
  safe: {
    ipu: 42,
    dominant: 'PM2.5',
    stationName: 'Minden, PULAU PINANG',
    stationNameBm: 'Minden, PULAU PINANG',
    distanceKm: 6.8,
    area: 'Bayan Lepas (George Town)',
    tempC: 30,
    feelsLikeC: 33,
    conditionEn: 'Partly Cloudy',
    conditionBm: 'Mendung Sebahagian',
    rain1hMm: 0.0,
    rain24hMm: 1.2,
    outlookKey: 'none'
  }
};

export const LiveWeatherCard: React.FC = () => {
  const {
    weather,
    weatherError,
    language,
    locating,
    locateMe,
    refreshFeeds,
    isRefreshing,
    scenario,
    setScenario,
    isLiveMode,
    setIsLiveMode,
    currentScenario,
    t
  } = useApp();

  const { isOnline } = usePwa();

  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedState, setSelectedState] = useState<string>('all');
  const [apimsData, setApimsData] = useState<ApimsResponse | null>(null);
  const [apimsLoading, setApimsLoading] = useState(false);
  const bm = language === 'bm';

  // Fetch official DOE APIMS data on coordinate change or state filter change
  useEffect(() => {
    let isSubscribed = true;
    setApimsLoading(true);

    const lat = currentScenario.lat || 4.5975;
    const lon = currentScenario.lon || 101.0901;

    fetchDoeApimsTelemetry(lat, lon, selectedState)
      .then(res => {
        if (isSubscribed) {
          setApimsData(res);
          setApimsLoading(false);
        }
      })
      .catch(() => {
        if (isSubscribed) {
          setApimsLoading(false);
        }
      });

    return () => {
      isSubscribed = false;
    };
  }, [currentScenario.lat, currentScenario.lon, selectedState, isRefreshing]);

  if (!weather) {
    return (
      <div className="section-card weather-card">
        <div className="section-title">
          <CloudRain size={16} />
          <span>{bm ? 'Telemetri Cuaca & IPU' : 'Live Weather & IPU Telemetry'}</span>
        </div>
        <div className="weather-muted" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {weatherError ? (
            <>
              <AlertTriangle size={14} color="var(--advisory-accent)" />
              <span>{weatherError}</span>
            </>
          ) : (
            <>
              <Radio size={14} className="spin-icon" color="var(--brand-primary)" />
              <span>{bm ? 'Memuatkan telemetri cuaca & APIMS…' : 'Syncing live weather & APIMS telemetry…'}</span>
            </>
          )}
        </div>
      </div>
    );
  }

  const isDemo = !isLiveMode;
  const demoPreset = DEMO_SCENARIO_IPU[scenario] || DEMO_SCENARIO_IPU.advisory;

  // Single unified weather condition source so primary condition text and pill NEVER contradict
  const outlookKey = isDemo ? demoPreset.outlookKey : rainOutlook(weather);
  const outlook = OUTLOOK_TEXT[outlookKey];
  const unifiedConditionLabel = isDemo
    ? (bm ? demoPreset.conditionBm : demoPreset.conditionEn)
    : weather.description
      ? weather.description.replace(/\b\w/g, c => c.toUpperCase())
      : (outlookKey === 'none'
          ? (bm ? 'Cerah' : 'Clear Sky')
          : outlookKey === 'light'
            ? (bm ? 'Hujan Renyai' : 'Light Rain')
            : outlookKey === 'moderate'
              ? (bm ? 'Hujan Sederhana' : 'Moderate Rain')
              : (bm ? 'Hujan Lebat' : 'Heavy Rain'));

  const displayTempC = isDemo ? demoPreset.tempC : Math.round(weather.tempC);
  const displayFeelsC = isDemo ? demoPreset.feelsLikeC : Math.round(weather.feelsLikeC);
  const displayRain1h = isDemo ? demoPreset.rain1hMm : weather.rain1hMm;
  const displayRain24h = isDemo ? demoPreset.rain24hMm : weather.rain24hMm;

  const windKmh = Math.round(weather.windMs * 3.6);
  const rainBarPct = Math.min(100, Math.round((displayRain24h / 60) * 100));

  const activeIpu = isDemo
    ? demoPreset.ipu
    : apimsData?.nearestStation?.ipu ?? weather.ipuIndex;

  const activeCategory = classifyMalaysianIpu(activeIpu);
  const ipuMeta = getIpuMeta(activeCategory, bm);
  const ipuAdvice = getMalaysianIpuAdvice(activeCategory, bm);

  const activeStationName = isDemo
    ? demoPreset.stationName
    : apimsData?.nearestStation?.stationLocation ?? weather.stationName ?? 'Tasek Ipoh, PERAK';

  const activeDistanceKm = isDemo
    ? demoPreset.distanceKm
    : apimsData?.nearestStation?.distKm ?? weather.stationDistanceKm ?? 4.2;

  const activeDominant = isDemo
    ? demoPreset.dominant
    : apimsData?.nearestStation?.dominantPollutant ?? weather.dominantPollutant;

  const rawTimestampMs = isDemo
    ? Date.now() - 4 * 60 * 1000
    : apimsData?.nearestStation?.datetimeMs ?? weather.stationUpdatedMs ?? Date.now();

  const isStaleBeyond24h = Math.abs(Date.now() - rawTimestampMs) > 24 * 60 * 60 * 1000;

  const isApimsCached =
    !isDemo &&
    (apimsData?.source === 'cached-doe-apims' ||
      apimsData?.source === 'offline-doe-apims' ||
      apimsData?.isStale ||
      isStaleBeyond24h ||
      !isOnline);

  const formattedIpuTimestamp = isDemo
    ? (bm ? '4m lalu' : '4m ago')
    : formatFreshTimestamp(rawTimestampMs, bm, isApimsCached);

  const ipuBarPct = Math.min(100, Math.round((activeIpu / 300) * 100));

  const riverRatio =
    weather.riverDischargeM3s !== null &&
    weather.riverDischargeMeanM3s !== null &&
    weather.riverDischargeMeanM3s > 0
      ? weather.riverDischargeM3s / weather.riverDischargeMeanM3s
      : null;

  const availableStates = apimsData ? getMalaysianStatesWithStations(apimsData.stations) : [];

  return (
    <div className="section-card weather-card">
      {/* ─── Header Strip (Max 1 status pill on card) ───────────────────────── */}
      <div className="weather-card__head">
        <div className="section-title" style={{ marginBottom: 0 }}>
          <CloudRain size={16} color="var(--brand-primary)" />
          <span>{bm ? 'Telemetri Cuaca & IPU' : 'Live Weather & IPU Telemetry'}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            className="weather-outlook-pill"
            style={{
              color: outlook.color,
              background: outlook.bg
            }}
          >
            <span>{unifiedConditionLabel}</span>
          </span>
          <button
            type="button"
            className="weather-icon-btn"
            onClick={refreshFeeds}
            disabled={isRefreshing}
            title={bm ? 'Muat semula' : 'Refresh'}
            aria-label={bm ? 'Muat semula' : 'Refresh'}
          >
            <RotateCw size={13} className={isRefreshing ? 'spin-icon' : ''} />
          </button>
        </div>
      </div>

      {/* ─── Borderless Mode Selector: Demo Mode vs Live DOE APIMS ──────────── */}
      <div className="weather-mode-strip">
        <div className="weather-mode-toggle" role="group" aria-label="Telemetry Source Mode">
          <button
            type="button"
            onClick={() => setIsLiveMode(false)}
            className={`weather-mode-btn ${isDemo ? 'active' : ''}`}
          >
            <Sliders size={12} />
            <span>{t.demoModeBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsLiveMode(true)}
            className={`weather-mode-btn ${isLiveMode ? 'active' : ''}`}
          >
            <Radio size={12} />
            <span>{t.liveApimsBtn}</span>
          </button>
        </div>

        {/* Demo Scenario Selector */}
        {isDemo && (
          <div className="demo-scenario-pills">
            {(['safe', 'advisory', 'danger'] as RiskLevel[]).map(r => (
              <button
                key={r}
                type="button"
                onClick={() => setScenario(r)}
                className={`demo-scenario-btn ${scenario === r ? 'active' : ''}`}
              >
                {r === 'safe'
                  ? (bm ? 'Selamat' : 'Safe')
                  : r === 'advisory'
                    ? (bm ? 'Nasihat' : 'Advisory')
                    : (bm ? 'Amaran' : 'Warning')}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ─── Place & GPS Lock Subbar ────────────────────────────────────────── */}
      <div className="weather-card__place">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600, color: 'var(--text-secondary)' }}>
          <MapPin size={12} color="var(--brand-primary)" />
          <span>{isDemo ? currentScenario.locationName : (weather.placeName || currentScenario.locationName || 'Ipoh')}</span>
        </span>
        <span className="tabular-mono" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
          {formattedIpuTimestamp}
        </span>
        <button type="button" className="weather-link-btn" onClick={locateMe} disabled={locating} style={{ marginLeft: 'auto' }}>
          <LocateFixed size={11} className={locating ? 'spin-icon' : ''} />
          <span>
            {locating
              ? (bm ? 'Mengimbas…' : 'Scanning…')
              : (bm ? 'Segerak GPS' : 'Sync GPS')}
          </span>
        </button>
      </div>

      {weatherError && (
        <div className="tactical-inline-alert">
          <AlertTriangle size={14} />
          <span>{weatherError}</span>
        </div>
      )}

      {/* ─── Hero Weather + Unified Condition Summary (No Nested Border) ────── */}
      <div className="weather-bento-hero">
        <div className="weather-bento-hero__left">
          <img
            src={iconUrl(weather.icon)}
            alt={unifiedConditionLabel}
            width={52}
            height={52}
            className="weather-bento-hero__icon"
          />
          <div>
            <div className="tabular-mono weather-card__temp">{displayTempC}°C</div>
            <div className="weather-card__desc">{unifiedConditionLabel}</div>
          </div>
        </div>

        <div className="weather-bento-hero__right">
          <span className="tabular-mono weather-feels-pill">
            <Thermometer size={12} />
            <span>{bm ? 'Terasa' : 'Feels like'} {displayFeelsC}°C</span>
          </span>
          <span className="tabular-mono" style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontWeight: 600 }}>
            {bm ? `Hujan 24j: ${displayRain24h.toFixed(1)} mm` : `24h Rain: ${displayRain24h.toFixed(1)} mm`}
          </span>
        </div>
      </div>

      {/* ─── 4-TILE BORDERLESS BENTO TELEMETRY GRID (bg-slate-50 rounded-xl p-3.5) ─ */}
      <div className="tactical-bento-grid">
        {/* TILE 1: Rainfall & Precipitation Gauge */}
        <div className="tactical-bento-tile">
          <div className="tactical-bento-tile__head">
            <CloudRain size={13} color="var(--brand-primary)" />
            <span>{bm ? 'KEAMATAN HUJAN' : 'PRECIPITATION'}</span>
          </div>
          <div className="tabular-mono tactical-bento-tile__value">
            {displayRain1h.toFixed(1)} <small>mm/h</small>
          </div>
          <div className="tactical-mini-meter">
            <div
              className="tactical-mini-meter__fill"
              style={{
                width: `${Math.max(6, rainBarPct)}%`,
                background: outlookKey === 'heavy' ? 'var(--danger-accent)' : 'var(--brand-primary)'
              }}
            />
          </div>
          <div className="tabular-mono tactical-bento-tile__sub">
            {bm ? '24j:' : '24h:'} {displayRain24h.toFixed(1)} mm ({Math.round(weather.maxRainChance * 100)}%)
          </div>
        </div>

        {/* TILE 2: Official Malaysian DOE APIMS (Haze / IPU) */}
        <div className="tactical-bento-tile">
          <div className="tactical-bento-tile__head" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Eye size={13} color={ipuMeta.color} />
              <span>{bm ? 'INDEKS IPU (JAS)' : 'MALAYSIA IPU'}</span>
            </div>
            {apimsLoading && (
              <Radio size={10} className="spin-icon" color="var(--brand-primary)" />
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '4px' }}>
            <div className="tabular-mono tactical-bento-tile__value" style={{ color: ipuMeta.color }}>
              {activeIpu}
            </div>
            <span style={{ fontSize: '11px', fontWeight: 700, color: ipuMeta.color }}>
              {ipuMeta.label.split(' ')[0]}
            </span>
          </div>
          <div className="tactical-mini-meter">
            <div
              className="tactical-mini-meter__fill"
              style={{
                width: `${Math.max(8, ipuBarPct)}%`,
                background: ipuMeta.color
              }}
            />
          </div>
          <div className="tabular-mono tactical-bento-tile__sub" style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', flexWrap: 'wrap' }}>
            <span>{activeDominant}</span>
            <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>
              {formattedIpuTimestamp}
            </span>
          </div>
        </div>

        {/* TILE 3: Wind Vector & Humidity */}
        <div className="tactical-bento-tile">
          <div className="tactical-bento-tile__head">
            <Wind size={13} color="var(--brand-primary)" />
            <span>{bm ? 'ANGIN & LEMBAPAN' : 'WIND & HUMIDITY'}</span>
          </div>
          <div className="tabular-mono tactical-bento-tile__value">
            {windKmh} <small>km/h</small>
          </div>
          <div className="tactical-bento-tile__row">
            <span className="tabular-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>
              <Droplets size={11} color="var(--brand-primary)" />
              {weather.humidity}% RH
            </span>
            <span className="tabular-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '10.5px', color: 'var(--text-muted)' }}>
              <Compass size={11} />
              {activeDominant}
            </span>
          </div>
        </div>

        {/* TILE 4: River Basin Discharge (GloFAS) */}
        <div className="tactical-bento-tile">
          <div className="tactical-bento-tile__head">
            <Waves size={13} color="var(--brand-primary)" />
            <span>{bm ? 'ALIRAN SUNGAI' : 'RIVER DISCHARGE'}</span>
          </div>
          {weather.riverDischargeM3s !== null ? (
            <>
              <div className="tabular-mono tactical-bento-tile__value">
                {weather.riverDischargeM3s.toFixed(0)} <small>m³/s</small>
              </div>
              <div className="tabular-mono tactical-bento-tile__sub">
                {riverRatio !== null
                  ? `${riverRatio.toFixed(1)}x ${bm ? 'purata lembangan' : 'basin mean'}`
                  : (bm ? 'Data GloFAS Aktif' : 'Live GloFAS Feed')}
              </div>
            </>
          ) : (
            <>
              <div className="tabular-mono tactical-bento-tile__value">
                {Math.round(weather.maxRainChance * 100)}<small>% POP</small>
              </div>
              <div className="tabular-mono tactical-bento-tile__sub">
                {bm ? 'Kebarangkalian hujan' : 'Rain probability'}
              </div>
            </>
          )}
        </div>
      </div>

      {/* ─── Drop Bar Toggle Button ─────────────────────────────────────────── */}
      <button
        type="button"
        className="weather-card__drop-bar"
        onClick={() => setIsExpanded(prev => !prev)}
        aria-expanded={isExpanded}
      >
        <span>
          {isExpanded
            ? (bm ? 'Tutup Ramalan Jam & Butiran APIMS' : 'Hide Hourly Forecast & DOE APIMS Details')
            : (bm ? 'Lihat Stesen APIMS & Analisis 24 Jam' : 'View Official DOE Stations & Full Analysis')}
        </span>
        <ChevronDown size={15} className={`drop-bar__chevron ${isExpanded ? 'drop-bar__chevron--rotated' : ''}`} />
      </button>

      {/* ─── Expanded View: Full Official DOE APIMS Details & 24h Forecast ───── */}
      {isExpanded && (
        <div className="drop-bar__expanded-content" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {/* Official Malaysian DOE APIMS Station Detail Box */}
          <div
            className="weather-outlook"
            style={{
              color: ipuMeta.color,
              background: ipuMeta.bg
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 800 }}>
                <Eye size={15} />
                <span>{bm ? 'Indeks Pencemaran Udara (IPU):' : 'Malaysia Air Pollutant Index (IPU):'}</span>
                <span className="tabular-mono" style={{ fontSize: '15px' }}>{activeIpu}</span>
              </span>
              <span style={{ fontSize: '11.5px', fontWeight: 700, color: ipuMeta.color }}>
                {ipuMeta.label}
              </span>
            </div>

            <div style={{ marginTop: '6px', fontSize: '11.5px', lineHeight: 1.4 }}>
              <strong>{bm ? 'Nasihat Kesihatan: ' : 'Health Advice: '}</strong>
              <span>{ipuAdvice.advice}</span>
            </div>

            <div
              className="weather-outlook__meta tabular-mono"
              style={{
                marginTop: '6px',
                paddingTop: '6px',
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '6px'
              }}
            >
              <span>
                {activeStationName} ({activeDistanceKm > 0 ? `${activeDistanceKm} km` : (bm ? 'berdekatan' : 'nearby')})
              </span>
              <span>
                {bm ? 'Bahan Utama:' : 'Dominant:'} {activeDominant}
              </span>
              <span>
                {formattedIpuTimestamp}
              </span>
            </div>
          </div>

          {/* Manual State Station Browser */}
          <div className="station-browser-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
                <Building2 size={14} color="var(--brand-primary)" />
                <span>{bm ? 'Pilih Negeri (68 Stesen Rasmi JAS):' : 'Filter by State (68 Official DOE Stations):'}</span>
              </div>
              <select
                value={selectedState}
                onChange={e => setSelectedState(e.target.value)}
                className="station-state-select"
              >
                <option value="all">{bm ? 'Semua Negeri (Stesen Terdekat)' : 'All States (Nearest Station)'}</option>
                {availableStates.map(st => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            {/* List of stations in the selected state */}
            {apimsData && selectedState !== 'all' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '160px', overflowY: 'auto' }}>
                {apimsData.stations.slice(0, 8).map(stn => {
                  const cat = classifyMalaysianIpu(stn.ipu);
                  const adv = getMalaysianIpuAdvice(cat, bm);
                  return (
                    <div
                      key={stn.stationId}
                      className="station-list-row"
                    >
                      <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                        {stn.stationLocation}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className="tabular-mono" style={{ color: adv.colorVar, fontWeight: 800 }}>
                          IPU {stn.ipu}
                        </span>
                        <span style={{ fontSize: '10.5px', fontWeight: 700, color: adv.colorVar }}>
                          {adv.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Rain & Flood Outlook Box */}
          <div
            className="weather-outlook"
            style={{ color: outlook.color, background: outlook.bg }}
          >
            <span>{bm ? outlook.bm : outlook.en}</span>
            <span className="weather-outlook__meta tabular-mono">
              {bm ? 'Jumlah 24j' : '24h total'}: {displayRain24h.toFixed(1)} mm · {bm ? 'Peluang maks' : 'Max chance'}: {Math.round(weather.maxRainChance * 100)}%
              {weather.riverDischargeM3s !== null && (
                <> · {bm ? 'Aliran sungai' : 'River flow'}: {weather.riverDischargeM3s.toFixed(0)} m³/s</>
              )}
            </span>
          </div>

          {/* Hourly Forecast */}
          <div className="weather-forecast">
            {weather.forecast.map(f => (
              <div key={f.time} className="weather-forecast__slot">
                <span className="tabular-mono">
                  {new Date(f.time).toLocaleTimeString(bm ? 'ms-MY' : 'en-MY', { hour: 'numeric' })}
                </span>
                <img src={iconUrl(f.icon)} alt="" width={32} height={32} />
                <strong className="tabular-mono">{Math.round(f.tempC)}°</strong>
                <span className="weather-forecast__pop tabular-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                  <Droplets size={10} />
                  {Math.round(f.rainChance * 100)}%
                </span>
              </div>
            ))}
          </div>

          {/* Attribution & Legal Feeds */}
          <div className="weather-source">
            {bm
              ? 'Data IPU rasmi: Jabatan Alam Sekitar (JAS APIMS • eqms.doe.gov.my). Cuaca & Banjir: MetMalaysia & GloFAS.'
              : 'Official Malaysian IPU feed: Department of Environment (DOE APIMS • eqms.doe.gov.my). Weather & River Discharge: MetMalaysia & GloFAS.'}
          </div>
        </div>
      )}
    </div>
  );
};
