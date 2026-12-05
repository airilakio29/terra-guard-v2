import type { Language, ScenarioData, ShelterInfo, LiveWeather, ChatActionPill, ChatFollowUp } from '../types';
import { getShelterMetrics, type ResolvedShelterRoute } from './geo';

export interface HumaneReplyData {
  humaneText: string;
  authority: string;
  actionPills: ChatActionPill[];
  followUps: ChatFollowUp[];
  source: 'live' | 'gemini' | 'offline';
  aiProvider?: 'gemini' | 'groq' | 'offline';
  hotlines?: { name: string; number: string; purposeEn: string; purposeBm: string }[];
  canRetry?: boolean;
  retryPrompt?: string;
  // Backward compatibility fields
  title: string;
  verificationSummary?: string;
  steps: string[];
  suggestions: string[];
  sourcesChecked?: string[];
}

export const VERIFIED_EMERGENCY_HOTLINES = [
  { name: 'MERS 999', number: '999', purposeEn: 'Police, Ambulance & General Emergency', purposeBm: 'Polis, Ambulans & Kecemasan Am' },
  { name: 'Bomba & Penyelamat', number: '994', purposeEn: 'Flood Evacuation & Water Rescue', purposeBm: 'Penyelamat Banjir & Bot Penyelamat' },
  { name: 'APM Pertahanan Awam', number: '+60380518888', purposeEn: 'Civil Defence Disaster Operations', purposeBm: 'Bilik Gerakan Bencana Pertahanan Awam' },
  { name: 'TNB Careline', number: '15454', purposeEn: 'Emergency Power Cutoff & Downed Cables', purposeBm: 'Putus Bekalan Kecemasan & Wayar Putus' },
  { name: 'Talian Kasih JKM', number: '15999', purposeEn: 'Welfare, Food & Shelter Relief', purposeBm: 'Bantuan Kebajikan & Penempatan PPS' }
];

export const INITIAL_FOLLOW_UP_CHIPS: { en: ChatFollowUp[]; bm: ChatFollowUp[] } = {
  en: [
    { id: 'f-power', label: 'Should I cut power now?', prompt: 'Should I cut power now?' },
    { id: 'f-drive', label: 'Is it safe to drive?', prompt: 'Is it safe to drive?' },
    { id: 'f-pack', label: 'Emergency bag checklist', prompt: 'What should I pack right now?' },
    { id: 'f-shelter', label: 'Where is my nearest shelter?', prompt: 'Where is my nearest shelter?' }
  ],
  bm: [
    { id: 'f-power', label: 'Perlukah tutup suis elektrik?', prompt: 'Perlukah saya tutup suis utama elektrik?' },
    { id: 'f-drive', label: 'Bolehkah pandu redah air?', prompt: 'Bolehkah saya pandu kereta redah air?' },
    { id: 'f-pack', label: 'Senarai beg kecemasan', prompt: 'Apa yang patut saya kemas sekarang?' },
    { id: 'f-shelter', label: 'Di mana PPS terdekat?', prompt: 'Di mana pusat pemindahan terdekat?' }
  ]
};

export type SafetyIntent =
  | 'active-flood'
  | 'greeting'
  | 'ping'
  | 'gratitude'
  | 'identity'
  | 'stranded'
  | 'weather'
  | 'haze'
  | 'power'
  | 'power-wet'
  | 'power-inside'
  | 'power-tnb'
  | 'drive'
  | 'drive-stalled'
  | 'drive-roads'
  | 'pack'
  | 'pack-docs'
  | 'pack-meds'
  | 'shelter'
  | 'shelter-route'
  | 'trapped'
  | 'trapped-step'
  | 'trapped-signals'
  | 'sos-hotline'
  | 'unmatched';

export function detectDetailedIntent(text: string): SafetyIntent {
  const lower = text.toLowerCase().trim().replace(/[?!.,]+$/g, '').trim();
  const wordCount = lower.split(/\s+/).filter(Boolean).length;

  // ── SPECIFIC HIGH-URGENCY SUB-INTENTS (before general Priority 1 catch) ──
  // Wet fuse box / electrical area near water
  if (
    /((floor|ground|area|kawasan|lantai).*(wet|basah|air))|((breaker|fuse|fius|suis|db).*(wet|basah|air|terendam))|(lantai dekat peti fius basah)|(kawasan peti fius basah)|(fuse box area is wet)|(floor near fuse box is wet)/i.test(
      lower
    )
  ) {
    return 'power-wet';
  }

  // Stalled vehicle in floodwater
  if (
    /(car stalled|stalled in water|kereta (saya )?mati|enjin mati|mogok|stuck in.*(car|vehicle)|terkandas.*kereta)/i.test(
      lower
    )
  ) {
    return 'drive-stalled';
  }

  // Rescue signaling instructions
  if (/(signal|isyarat|whistle|wisel|towel|tuala|suluh|torchlight|tarik perhatian penyelamat)/i.test(lower)) {
    return 'trapped-signals';
  }

  // Water rising fast / reached stairs / knee- or waist-deep
  if (
    /(water is rising fast|air naik (sangat )?cepat|anak tangga|cecah tangga|reached (2nd|second|1st|first|the) step|paras lutut|paras paha|paras pinggang|knee[- ]deep|waist[- ]deep)/i.test(
      lower
    )
  ) {
    return 'trapped-step';
  }

  // Explicitly trapped upstairs / on upper floor
  if (/(trapped upstairs|terperangkap di tingkat|terperangkap.*atas|stuck upstairs|on the roof|atas bumbung)/i.test(lower)) {
    return 'trapped';
  }

  // Flood-prone / closed road check (when NOT reporting an indoor house flood)
  if (
    /(jalan berisiko|jalan banjir|flood[- ]prone roads|closed roads|laluan ditutup|laluan dinaiki air|check.*road)/i.test(
      lower
    ) &&
    !/(house|home|rumah|inside|dalam|trapped|terperangkap)/i.test(lower)
  ) {
    return 'drive-roads';
  }

  // ── PRIORITY 1: Active Indoor Flood / Water Rising / Trapped / Stranded ──
  // Checked FIRST before greetings, weather, or general queries — user-reported danger ALWAYS overrides area telemetry.
  if (
    /flood|banjir|air naik|masuk air|water.{0,15}(house|home|inside|room|floor|knee|waist|rising)|trapped|terperangkap|stranded|terkandas|lemas|drown|tolong|help me|stuck/i.test(
      lower
    )
  ) {
    return 'active-flood';
  }

  // ── PRIORITY 2: Electrical / Power / Breaker / TNB ──
  if (
    /breaker|power|electri|elektrik|suis|fuse|fius|tnb|15454|shock|renjat|plug|soket|blackout|wayar|kabel|mcb|db box/i.test(
      lower
    )
  ) {
    if (/(tnb|15454|talian kecemasan tnb|tiang tnb|wayar putus|kabel putus|downed (cable|wire|power)|cut supply remotely)/i.test(lower)) {
      return 'power-tnb';
    }
    return 'power';
  }

  // ── PRIORITY 3: Driving / Road / Car ──
  if (/driv|car|kereta|motor|road|jalan|stall|mogok|pandu|redah|harung|arung|kenderaan/i.test(lower)) {
    return 'drive';
  }

  // ── PRIORITY 4: Shelter / Evacuation ──
  if (/shelter|pps|evacuat|pindah|dewan|safe place|tempat selamat|relief center|pusat pemindahan/i.test(lower)) {
    if (/(route to|laluan ke|jalan ke pps|arah ke pps|navigate to shelter|macam mana nak ke pps|how to get to.*shelter)/i.test(lower)) {
      return 'shelter-route';
    }
    return 'shelter';
  }

  // ── PRIORITY 5: Go-Bag / Packing / Preparation ──
  if (/pack|bag|beg|kit|bawa|prepar|sedia|kemas|checklist|senarai|go-bag|mykad|dokumen|passport|ubat|medic|insulin|inhaler/i.test(lower)) {
    if (/(mykad|geran|dokumen|documents|\bic\b|passport|pasport|ziplock|birth cert|sijil lahir)/i.test(lower)) {
      return 'pack-docs';
    }
    if (/(ubat|insulin|medicine|medication|chronic|darah tinggi|asthma|inhaler|baby formula|lampin|diaper)/i.test(lower)) {
      return 'pack-meds';
    }
    return 'pack';
  }

  // ── PRIORITY 6: Weather / Haze / IPU ──
  if (/ipu|haze|jerebu|air quality|kualiti udara|pm2\.5|pm10|asap|smoke|mask|topeng|pelitup|sesak nafas/i.test(lower)) {
    return 'haze';
  }

  if (/weather|cuaca|rain|hujan|temp|suhu|forecast|ramalan|storm|ribut|angin|wind|status|keadaan|is it safe|adakah selamat/i.test(lower)) {
    return 'weather';
  }

  // ── PRIORITY 7: Emergency Hotlines / Greetings / Small Talk ──
  if (
    /\b(sos|999|994|15999|bomba|mers|apm|ambulance|ambulans|rescue|penyelamat|hotline|nombor kecemasan|emergency|kecemasan)\b/i.test(
      lower
    )
  ) {
    return 'sos-hotline';
  }

  if (
    /^(test(ing)?(\s+\d+|\s+chat|\s+ai|\s+bot)?|ping|check|cek|cuba(\s+cuba)?|are\s+you\s+(there|working|online|alive)|can\s+you\s+hear\s+me|ada\s+orang\s+ke|hello\s+test)$/i.test(
      lower
    )
  ) {
    return 'ping';
  }

  if (
    /^(hi+|hello+|hey+|hai+|helo+|yo+|salam|assalam|good\s+(morning|afternoon|evening|day)|selamat\s+(pagi|petang|malam|sejahtera)|morning|evening)/i.test(
      lower
    ) ||
    /(hello\s+terra|hi\s+terra|hey\s+terra|apa\s+khabar|how\s+are\s+you)/i.test(lower)
  ) {
    return 'greeting';
  }

  if (
    /(who\s+are\s+you|what\s+are\s+you|what\s+can\s+you\s+do|how\s+can\s+you\s+help|siapa\s+(awak|anda|kamu)|apa\s+fungsi\s+(awak|anda)|apa\s+yang\s+(awak|anda)\s+boleh\s+buat)/i.test(
      lower
    )
  ) {
    return 'identity';
  }

  if (
    wordCount <= 8 &&
    /\b(thanks|thank\s+you|terima\s+kasih|tq|ty|thx|ok|okay|noted|baik|baiklah|faham|got\s+it|alright|understood|bye|goodbye|jumpa\s+lagi|great|awesome|nice|cool|good\s+info)\b/i.test(
      lower
    )
  ) {
    return 'gratitude';
  }

  return 'unmatched';
}

/**
 * Builds a humane, intent-aware conversational response weaving in live location, weather, and shelter telemetry.
 */
export function buildHumaneSafetyReply(
  userText: string,
  lang: Language,
  scenario: ScenarioData,
  selectedShelter: ShelterInfo,
  weather: LiveWeather | null,
  resolvedRoute?: ResolvedShelterRoute | null
): HumaneReplyData {
  const isBm = lang === 'bm';
  const intent = detectDetailedIntent(userText);
  const riskLevel = scenario.riskLevel; // 'safe' | 'advisory' | 'danger'

  // Live Telemetry values
  const locName = scenario.locationName || 'Ipoh, Perak';
  const rainMmVal = weather ? Math.round(weather.rain24hMm ?? weather.rain1hMm ?? 0) : (riskLevel === 'safe' ? 6 : riskLevel === 'advisory' ? 44 : 92);
  const rainForecast = `${rainMmVal} mm`;
  const tempVal = weather ? `${Math.round(weather.tempC)}°C` : '28°C';
  const weatherDesc = weather?.description || (
    riskLevel === 'safe'
      ? (isBm ? 'Separa berawan' : 'Partly cloudy')
      : riskLevel === 'advisory'
        ? (isBm ? 'Hujan lebat berterusan' : 'Heavy continuous rain')
        : (isBm ? 'Ribut petir & hujan ekstrem' : 'Severe thunderstorm & extreme rain')
  );
  const ipuVal = weather?.ipuIndex ?? 52;
  const ipuCat = weather?.ipuCategory ?? 'moderate';
  const ipuCatLabel = isBm
    ? (ipuCat === 'good' ? 'Baik' : ipuCat === 'moderate' ? 'Sederhana' : ipuCat === 'unhealthy' ? 'Tidak Sihat' : 'Sangat Tidak Sihat')
    : (ipuCat.charAt(0).toUpperCase() + ipuCat.slice(1));

  const alertStatus = riskLevel === 'danger'
    ? (isBm ? 'Amaran Bahaya Kritikal' : 'Critical Warning')
    : riskLevel === 'advisory'
      ? (isBm ? 'Amaran Berjaga-jaga' : 'Advisory Alert')
      : (isBm ? 'Keadaan Selamat' : 'Safe Condition');

  // Unified shelter metrics (identical to Live Map & Dashboard Preview)
  const unifiedShelter = getShelterMetrics(selectedShelter, resolvedRoute);
  const shelterName = isBm && selectedShelter.nameBm ? selectedShelter.nameBm : selectedShelter.name;
  const shelterDist = unifiedShelter.distanceKm;
  const shelterWalk = unifiedShelter.walkMinutes;
  const shelterDrive = unifiedShelter.driveMinutes;

  switch (intent) {
    case 'active-flood': {
      const humaneText = isBm
        ? `Bertenang — bertindak segera jika air sedang memasuki rumah anda (walaupun sensor daerah masih menunjukkan hujan ringan).\n\n` +
          `• **Langkah 1 — Naik ke Tempat Tinggi:** Bawa semua ahli keluarga (serta ubat penting, MyKad, dan telefon bercas penuh) ke tingkat atas atau kawasan tinggi dengan segera.\n` +
          `• **Langkah 2 — Keselamatan Elektrik:** Hanya tutup suis utama (kotak DB) jika lantai di sekelilingnya **kering sepenuhnya**. Jika lantai basah, jauhkan diri dan hubungi **TNB 15454**.\n` +
          `• **Langkah 3 — Penyelamatan / Pemindahan:** Jika air naik pantas atau jalan keluar tidak selamat, hubungi **MERS 999** atau **Bomba 994** segera bersama koordinat GPS anda. Jika jalan masih kering dan selamat, PPS terdekat anda ialah **${shelterName}** (${shelterDist} km, ~${shelterWalk} min berjalan kaki).\n\n` +
          `Setakat mana paras air sekarang, dan adakah semua ahli keluarga dapat naik ke tempat tinggi dengan selamat?`
        : `Stay calm — act immediately if water is entering your house (even if district sensors still show light rain).\n\n` +
          `• **Step 1 — Move High:** Get everyone (plus essential meds, MyKad/IDs, and charged phones) to an upper floor or high ground right away.\n` +
          `• **Step 2 — Electrical Safety:** Only switch off your main breaker (DB box) if the floor around it is **completely dry**. If it's wet, stay away and call **TNB 15454**.\n` +
          `• **Step 3 — Rescue / Evacuate:** If water is rising fast or you cannot leave safely, call **MERS 999** or **Bomba 994** immediately with your GPS coordinates. If roads are still clear, your nearest shelter is **${shelterName}** (${shelterDist} km, ~${shelterWalk} min walk).\n\n` +
          `How high is the water right now, and is everyone able to get to higher ground safely?`;

      return {
        humaneText,
        authority: isBm ? 'Protokol Kecemasan Banjir NADMA & Bomba' : 'Verified NADMA & Bomba Flood Rescue Protocol',
        actionPills: [
          { label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS', type: 'sos' },
          { label: isBm ? 'Hubungi MERS 999' : 'Call MERS 999', type: 'call', payload: '999' },
          {
            label: isBm ? `Navigasi ke PPS Terdekat (${shelterDist} km)` : `Navigate to Nearest Shelter (${shelterDist} km)`,
            type: 'map',
            payload: selectedShelter.id
          }
        ],
        followUps: isBm
          ? [
              { id: 'f-rising', label: 'Air naik sangat cepat', prompt: 'Air naik sangat cepat' },
              { id: 'f-upstairs', label: 'Kami terperangkap di tingkat atas', prompt: 'Kami terperangkap di tingkat atas' },
              { id: 'f-wet-db', label: 'Kawasan peti fius basah', prompt: 'Kawasan peti fius basah' },
              { id: 'f-shelter', label: 'PPS selamat terdekat', prompt: 'Di mana pusat pemindahan terdekat?' }
            ]
          : [
              { id: 'f-rising', label: 'Water is rising fast', prompt: 'Water is rising fast' },
              { id: 'f-upstairs', label: 'We are trapped upstairs', prompt: 'We are trapped upstairs' },
              { id: 'f-wet-db', label: 'Fuse box area is wet', prompt: 'Fuse box area is wet' },
              { id: 'f-shelter', label: 'Nearest safe shelter', prompt: 'Nearest safe shelter' }
            ],
        source: 'offline',
        title: isBm ? 'Tindakan Segera Banjir Rumah' : 'Immediate Indoor Flood Protocol',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'ping': {
      const humaneText = isBm
        ? `Hai! Saya aktif dan menerima mesej anda dengan jelas. Terra Guard AI kini memantau telemetri semasa bagi **${locName}** (**${alertStatus}**, ${weatherDesc.toLowerCase()}, ${tempVal}, IPU ${ipuVal}).\n\nTanya sahaja saya tentang cuaca, pusat pemindahan terdekat (${shelterName}, ${shelterDist} km), atau sebarang panduan keselamatan bencana.`
        : `Loud and clear! Terra Guard AI is online and actively monitoring **${locName}** (**${alertStatus}**, ${weatherDesc.toLowerCase()}, ${tempVal}, IPU ${ipuVal}).\n\nAsk me anything about live weather, your nearest shelter (${shelterName}, ${shelterDist} km away), or flood and electrical safety.`;

      return {
        humaneText,
        authority: isBm ? 'Telemetri Langsung Terra Guard Perak' : 'Terra Guard Perak Live Telemetry',
        actionPills: [],
        followUps: INITIAL_FOLLOW_UP_CHIPS[lang],
        source: 'offline',
        title: isBm ? 'Sambungan Aktif' : 'Connection Active',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'stranded': {
      const humaneText = isBm
        ? `Bertenang — keselamatan anda dan keluarga adalah keutamaan nombor satu sekarang. Jangan cuba meredah air banjir yang mengalir deras.\n\n` +
          `• **Bergerak ke tempat tinggi & selamat:** Pastikan semua ahli keluarga (terutamanya kanak-kanak dan warga emas) berada di kawasan kering, tingkat atas, atau bangunan tinggi yang kukuh.\n` +
          `• **Pusat Pemindahan (PPS) Terdekat:** Jika laluan darat selamat dan kering, PPS terdekat yang direkodkan ialah **${shelterName}** (${shelterDist} km, ~${shelterWalk} min berjalan kaki).\n` +
          `• **Jika jalan terputus atau air naik:** Hubungi **Bomba (994)** atau **MERS 999** segera, dan buka tab **SOS** untuk menyalin serta berkongsi koordinat GPS tepat anda kepada pasukan penyelamat.\n\n` +
          `Adakah anda dan keluarga kini berada di dalam bangunan yang selamat, atau terperangkap di tepi jalan / kenderaan?`
        : `Stay calm — keeping you and your family safe comes first. Do not attempt to wade or drive through moving floodwater.\n\n` +
          `• **Move to high, dry ground immediately:** Keep everyone together inside a sturdy upper floor or elevated structure away from drains and power poles.\n` +
          `• **Nearest Designated Shelter (PPS):** If roads remain dry and passable, your closest open relief center is **${shelterName}** (${shelterDist} km away, ~${shelterWalk} min walk).\n` +
          `• **If roads are cut off or water is rising:** Call **Bomba (994)** or **MERS 999** right away, and tap **Open Emergency SOS** below to lock and share your exact GPS coordinates with rescue teams.\n\n` +
          `Are you and your family currently safe inside a building, or stranded along a flooded road?`;

      return {
        humaneText,
        authority: isBm ? 'Protokol Penyelamatan NADMA & Bomba' : 'Verified NADMA & Bomba Rescue Protocol',
        actionPills: [
          { label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS', type: 'sos' },
          { label: isBm ? 'Hubungi Bomba (994)' : 'Call Bomba (994)', type: 'call', payload: '994' },
          { label: isBm ? `Navigasi ke ${shelterName} (${shelterDist} km)` : `Navigate to ${shelterName} (${shelterDist} km)`, type: 'map', payload: selectedShelter.id }
        ],
        followUps: isBm
          ? [
              { id: 'f-signal', label: 'Cara beri isyarat penyelamat', prompt: 'Bagaimana cara beri isyarat kepada pasukan penyelamat?' },
              { id: 'f-pack', label: 'Barang penting perlu dibawa', prompt: 'Apa yang patut saya kemas sekarang?' },
              { id: 'f-power', label: 'Perlukah tutup suis elektrik?', prompt: 'Perlukah saya tutup suis utama elektrik?' }
            ]
          : [
              { id: 'f-signal', label: 'How to signal rescue teams?', prompt: 'How to signal rescue teams?' },
              { id: 'f-pack', label: 'Essential items to grab', prompt: 'What should I pack right now?' },
              { id: 'f-power', label: 'Should I cut power now?', prompt: 'Should I cut power now?' }
            ],
        source: 'offline',
        title: isBm ? 'Panduan Segera Mangsa Terkandas' : 'Immediate Stranded Family Guidance',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'greeting': {
      if (riskLevel === 'safe') {
        const humaneText = isBm
          ? `Hai! Kawasan ${locName} kini berada dalam **${alertStatus}** (${weatherDesc.toLowerCase()}, suhu ${tempVal}, ramalan hujan ${rainForecast}, IPU ${ipuVal} ${ipuCatLabel}).\n\nKeadaan tenang dan terkawal buat masa ini — adakah anda ingin menyemak lokasi pusat pemindahan (PPS) berdekatan, kualiti udara semasa, atau menyediakan senarai beg kecemasan?`
          : `Hi there! ${locName} is currently in **${alertStatus}** (${weatherDesc.toLowerCase()}, ${tempVal}, ${rainForecast} forecast, IPU ${ipuVal} ${ipuCatLabel}).\n\nEverything looks calm right now — need help checking nearby shelters, air quality, or preparing an emergency kit?`;

        return {
          humaneText,
          authority: isBm ? 'Telemetri Langsung Terra Guard Perak' : 'Terra Guard Perak Live Telemetry',
          actionPills: [],
          followUps: isBm
            ? [
                { id: 'f-weather', label: 'Status cuaca & hujan', prompt: 'Bagaimana keadaan cuaca dan hujan sekarang?' },
                { id: 'f-shelter', label: 'Di mana PPS terdekat?', prompt: 'Di mana pusat pemindahan terdekat?' },
                { id: 'f-pack', label: 'Senarai beg kecemasan', prompt: 'Apa yang patut saya kemas sekarang?' },
                { id: 'f-haze', label: 'Semak bacaan IPU', prompt: 'Apakah bacaan kualiti udara IPU sekarang?' }
              ]
            : [
                { id: 'f-weather', label: 'Current weather & rain', prompt: 'How is the weather and rainfall right now?' },
                { id: 'f-shelter', label: 'Where is my nearest shelter?', prompt: 'Where is my nearest shelter?' },
                { id: 'f-pack', label: 'Emergency bag checklist', prompt: 'What should I pack right now?' },
                { id: 'f-haze', label: 'Check air quality (IPU)', prompt: 'What is the current IPU air quality?' }
              ],
          source: 'offline',
          title: isBm ? 'Selamat Datang' : 'Welcome',
          steps: [humaneText],
          suggestions: []
        };
      }

      // Advisory or Critical Greeting
      const humaneText = isBm
        ? `Hai! Sila berwaspada — kawasan ${locName} kini berada di bawah **${alertStatus}** berikutan ${weatherDesc.toLowerCase()} (ramalan hujan ${rainForecast}).\n\nAdakah anda berada di tempat yang selamat sekarang, atau anda memerlukan laluan ke PPS terdekat (${shelterName}, ${shelterDist} km)?`
        : `Hi! Stay alert — ${locName} is currently under a **${alertStatus}** due to ${weatherDesc.toLowerCase()} (${rainForecast} rainfall forecast).\n\nAre you currently somewhere safe, or do you need the route to your nearest shelter (${shelterName}, ${shelterDist} km)?`;

      const pills: ChatActionPill[] = [
        { label: isBm ? `Navigasi ke ${shelterName} (${shelterDist} km)` : `Navigate to ${shelterName} (${shelterDist} km)`, type: 'map', payload: selectedShelter.id }
      ];
      if (riskLevel === 'danger') {
        pills.push({ label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS', type: 'sos' });
      }

      return {
        humaneText,
        authority: isBm ? 'Telemetri Amaran NADMA & METMalaysia' : 'NADMA & METMalaysia Alert Telemetry',
        actionPills: pills,
        followUps: INITIAL_FOLLOW_UP_CHIPS[lang],
        source: 'offline',
        title: isBm ? 'Status Semasa' : 'Current Status',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'gratitude': {
      const humaneText = isBm
        ? `Sama-sama! Jaga keselamatan anda dan keluarga di ${locName}. Mesej sahaja saya pada bila-bila masa sekiranya keadaan cuaca berubah atau jika anda memerlukan sebarang maklumat lanjut.`
        : `You're welcome! Stay safe out there in ${locName} — just message me anytime if conditions change or if you need anything else.`;

      return {
        humaneText,
        authority: isBm ? 'Teman Keselamatan Terra Guard' : 'Terra Guard Safety Companion',
        actionPills: [],
        followUps: INITIAL_FOLLOW_UP_CHIPS[lang],
        source: 'offline',
        title: isBm ? 'Jaga Keselamatan' : 'Stay Safe',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'identity': {
      const humaneText = isBm
        ? `Saya pembantu AI Keselamatan Terra Guard anda untuk negeri Perak. Saya memantau telemetri cuaca, risiko banjir, dan bacaan IPU secara langsung bagi kawasan **${locName}** (kini dalam **${alertStatus}**).\n\n• **Cuaca & IPU Langsung:** Menyemak taburan hujan (${rainForecast}), suhu (${tempVal}), dan kualiti udara semasa (IPU ${ipuVal}).\n• **Navigasi PPS Terdekat:** Menunjukkan arah laluan selamat ke **${shelterName}** (${shelterDist} km).\n• **Panduan Kecemasan:** Membantu anda dengan langkah keselamatan suis elektrik TNB, pemanduan semasa banjir, dan senarai beg kecemasan 72 jam.\n\nApakah yang ingin anda semak hari ini?`
        : `I'm your Terra Guard Safety AI companion for Perak. I monitor live weather, flood risk, and DOE IPU telemetry for **${locName}** (currently under **${alertStatus}**).\n\n• **Live Weather & IPU:** Check rainfall forecasts (${rainForecast}), temperature (${tempVal}), and air quality (IPU ${ipuVal}).\n• **Shelter Navigation:** Locate and route you to **${shelterName}** (${shelterDist} km away).\n• **Emergency Guidance:** Walk you through TNB electrical safety, flood driving hazards, and 72-hour Go-Bag packing.\n\nWhat would you like to check right now?`;

      return {
        humaneText,
        authority: isBm ? 'Sistem Bantuan Bencana Terra Guard' : 'Terra Guard Civic Safety System',
        actionPills: [],
        followUps: INITIAL_FOLLOW_UP_CHIPS[lang],
        source: 'offline',
        title: isBm ? 'Mengenai Terra Guard AI' : 'About Terra Guard AI',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'weather': {
      const humaneText = isBm
        ? `Berikut adalah laporan cuaca dan telemetri semasa bagi kawasan **${locName}**:\n\n` +
          `• **Status Keselamatan:** ${alertStatus} (${weatherDesc}, suhu sekitar ${tempVal}).\n` +
          `• **Taburan Hujan:** ${rainForecast} direkodkan/diramalkan dalam tempoh 24 jam${riskLevel === 'safe' ? ' — tiada limpahan sungai kritikal dikesan.' : ' — sila berwaspada terhadap kenaikan air di kawasan rendah.'}\n` +
          `• **Kualiti Udara (IPU):** ${ipuVal} (${ipuCatLabel}).\n\n` +
          (riskLevel === 'safe'
            ? `Keadaan cuaca adalah baik buat masa ini. Adakah anda ingin menyemak lokasi pusat pemindahan terdekat sebagai langkah persediaan?`
            : `Memandangkan hujan masih berterusan, adakah anda ingin menyemak laluan ke PPS terdekat (${shelterName}) atau langkah keselamatan elektrik di rumah?`)
        : `Here is the current weather and risk telemetry for **${locName}**:\n\n` +
          `• **Alert Status:** ${alertStatus} (${weatherDesc}, currently ${tempVal}).\n` +
          `• **Rainfall Volume:** ${rainForecast} forecast over 24h${riskLevel === 'safe' ? ' — river levels and drainage remain normal.' : ' — watch for localized ponding in low-lying streets.'}\n` +
          `• **Air Quality (IPU):** ${ipuVal} (${ipuCatLabel}).\n\n` +
          (riskLevel === 'safe'
            ? `Conditions are calm right now. Would you like to check your nearest designated shelter just to stay prepared?`
            : `With elevated rainfall, would you like to check the safe route to ${shelterName} or review home electrical precautions?`);

      const pills: ChatActionPill[] = riskLevel !== 'safe'
        ? [{ label: isBm ? `Navigasi ke ${shelterName} (${shelterDist} km)` : `Navigate to ${shelterName} (${shelterDist} km)`, type: 'map', payload: selectedShelter.id }]
        : [];

      return {
        humaneText,
        authority: isBm ? 'Telemetri Cuaca METMalaysia & JAS' : 'METMalaysia & DOE Live Telemetry',
        actionPills: pills,
        followUps: isBm
          ? [
              { id: 'f-shelter', label: 'Di mana PPS terdekat?', prompt: 'Di mana pusat pemindahan terdekat?' },
              { id: 'f-haze', label: 'Butiran kualiti udara IPU', prompt: 'Apakah bacaan kualiti udara IPU sekarang?' },
              { id: 'f-pack', label: 'Senarai beg kecemasan', prompt: 'Apa yang patut saya kemas sekarang?' }
            ]
          : [
              { id: 'f-shelter', label: 'Where is my nearest shelter?', prompt: 'Where is my nearest shelter?' },
              { id: 'f-haze', label: 'Detailed IPU air quality', prompt: 'What is the current IPU air quality?' },
              { id: 'f-pack', label: 'Emergency bag checklist', prompt: 'What should I pack right now?' }
            ],
        source: 'offline',
        title: isBm ? 'Laporan Cuaca Semasa' : 'Live Weather Report',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'power': {
      const introEn = riskLevel === 'safe'
        ? `Even though ${locName} is currently in **${alertStatus}**, knowing how to isolate your electrical supply safely is essential during monsoon storms. If floodwater starts approaching your porch, switch off your main breaker early.`
        : `Since ${locName} is currently seeing ${weatherDesc.toLowerCase()} (${rainForecast} rainfall forecast) under **${alertStatus}**, cutting power early is a smart precaution before water touches lower wall sockets.`;
      const introBm = riskLevel === 'safe'
        ? `Walaupun kawasan ${locName} kini dalam **${alertStatus}**, mengetahui cara mematikan bekalan elektrik dengan selamat amat penting. Jika air mula menghampiri ruang bawah rumah, matikan suis utama lebih awal.`
        : `Memandangkan kawasan ${locName} kini sedang menerima ${weatherDesc.toLowerCase()} (${rainForecast} ramalan hujan) di bawah **${alertStatus}**, mematikan bekalan elektrik lebih awal adalah langkah pencegahan yang sangat bijak sebelum paras air mencecah soket dinding.`;

      const humaneText = isBm
        ? `${introBm}\n\n` +
          `• **Pastikan lantai & kasut kering:** Berdiri di atas permukaan kering atau lapik getah dengan kasut bertutup. Jangan sesekali menyentuh suis jika tangan atau lantai basah.\n` +
          `• **Matikan Suis Utama (MCB):** Tarik tuil suis dua kutub utama (Main Switch) di peti agihan DB dahulu, kemudian matikan suis pemutus litar kecil.\n` +
          `• **Cabut palam perkakasan rendah:** Cabut palam peti sejuk, mesin basuh, dan soket sambungan di aras lantai.\n\n` +
          `Adakah lantai di sekitar peti suis utama (DB box) anda masih kering sekarang?`
        : `${introEn}\n\n` +
          `• **Dry hands & sturdy shoes only:** Stand on dry ground or a rubber mat wearing rubber-soled shoes. Never touch the switchboard with wet hands or bare feet.\n` +
          `• **Switch off Main Breaker (MCB):** Pull the main double-pole lever down first on your DB box, then flip off the individual branch circuit breakers.\n` +
          `• **Unplug low-lying appliances:** Disconnect refrigerators, washing machines, and ground-level power strips.\n\n` +
          `Is the floor around your main switchboard (DB box) still completely dry right now?`;

      const pills: ChatActionPill[] = [
        { label: isBm ? 'Hubungi TNB Careline (15454)' : 'Call TNB Careline (15454)', type: 'call', payload: '15454' }
      ];
      if (riskLevel !== 'safe') {
        pills.push({ label: isBm ? `Navigasi ke ${shelterName} (${shelterDist} km)` : `Navigate to ${shelterName} (${shelterDist} km)`, type: 'map', payload: selectedShelter.id });
      }

      return {
        humaneText,
        authority: isBm ? 'Garis Panduan Sah TNB & Suruhanjaya Tenaga' : 'Verified TNB & Suruhanjaya Tenaga Guidance',
        actionPills: pills,
        followUps: isBm
          ? [
              { id: 'f-wet', label: 'Lantai dekat peti fius basah', prompt: 'Lantai dekat peti fius basah' },
              { id: 'f-inside', label: 'Air sudah mula masuk', prompt: 'Air sudah mula masuk' },
              { id: 'f-tnb', label: 'Talian kecemasan TNB', prompt: 'Talian kecemasan TNB' },
              { id: 'f-route', label: 'Laluan ke PPS terdekat', prompt: 'Laluan ke PPS terdekat' }
            ]
          : [
              { id: 'f-wet', label: 'Floor near fuse box is wet', prompt: 'Floor near fuse box is wet' },
              { id: 'f-inside', label: 'Water is already inside', prompt: 'Water is already inside' },
              { id: 'f-tnb', label: 'TNB emergency number', prompt: 'TNB emergency number' },
              { id: 'f-route', label: 'Route to nearest shelter', prompt: 'Route to nearest shelter' }
            ],
        source: 'offline',
        title: isBm ? 'Keselamatan Suis Elektrik' : 'Electrical Breaker Safety',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'power-wet': {
      const humaneText = isBm
        ? `Berhenti serta-merta — **JANGAN sentuh peti suis elektrik (DB box) sekiranya lantai sudah basah atau air berada berdekatan!** Air banjir mengalirkan arus elektrik berkuasa tinggi serta-merta.\n\n` +
          `• **Jangan hampiri peti agihan suis:** Air bertakung di lantai boleh menyalurkan arus renjatan maut walaupun anda memakai selipar.\n` +
          `• **Undur ke tempat tinggi & kering:** Arahkan semua ahli keluarga dan haiwan peliharaan segera naik ke tingkat atas atau struktur tinggi.\n` +
          `• **Hubungi TNB serta-merta:** Dail TNB Careline di 15454 supaya juruteknik TNB boleh memutuskan bekalan elektrik di pencawang luar secara selamat.\n\n` +
          `Adakah anda dan keluarga kini berada di tempat kering yang selamat, atau anda memerlukan bantuan pasukan penyelamat?`
        : `Stop immediately — **do NOT touch the fuse box or main DB switch if the floor is wet or water is near it!** Floodwater conducts high-voltage electricity instantly and fatally.\n\n` +
          `• **Stay completely clear of the switchboard:** Standing water on the floor can carry lethal electrical current even through casual footwear.\n` +
          `• **Retreat to dry, higher ground immediately:** Move all family members and pets to the upper floor or highest safe elevation.\n` +
          `• **Call TNB Careline right away:** Dial 15454 so TNB technicians can cut your neighborhood electrical supply remotely from the external feeder pillar.\n\n` +
          `Are you and your family safely on higher ground right now, or do you need emergency rescue dispatch?`;

      return {
        humaneText,
        authority: isBm ? 'Protokol Kecemasan Suruhanjaya Tenaga & Bomba' : 'Suruhanjaya Tenaga & Bomba Emergency SOP',
        actionPills: [
          { label: isBm ? 'Hubungi TNB Careline (15454)' : 'Call TNB Careline (15454)', type: 'call', payload: '15454' },
          { label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS', type: 'sos' },
          { label: isBm ? `Navigasi ke ${shelterName} (${shelterDist} km)` : `Navigate to ${shelterName} (${shelterDist} km)`, type: 'map', payload: selectedShelter.id }
        ],
        followUps: isBm
          ? [
              { id: 'f-inside', label: 'Air sudah mula masuk', prompt: 'Air sudah mula masuk' },
              { id: 'f-route', label: 'Laluan ke PPS terdekat', prompt: 'Laluan ke PPS terdekat' },
              { id: 'f-bomba', label: 'Panggil penyelamat (Bomba 994)', prompt: 'Hubungi bomba untuk penyelamatan' }
            ]
          : [
              { id: 'f-inside', label: 'Water is already inside', prompt: 'Water is already inside' },
              { id: 'f-route', label: 'Route to nearest shelter', prompt: 'Route to nearest shelter' },
              { id: 'f-bomba', label: 'Call rescue (Bomba 994)', prompt: 'Call Bomba for rescue' }
            ],
        source: 'offline',
        title: isBm ? 'Bahaya Arus Elektrik Semasa Banjir' : 'Immediate Electrical Hazard Warning',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'power-tnb': {
      const humaneText = isBm
        ? `Untuk memutuskan bekalan elektrik dari jauh atau melaporkan tiang/kabel TNB tumbang di kawasan **${locName}**, hubungi **TNB Careline di 15454** (beroperasi 24 jam).\n\n` +
          `• **Jauhi kabel terendam sekurang-kurangnya 10 meter:** Anggap semua air bertakung berhampiran tiang lampu atau pencawang TNB membawa arus elektrik aktif.\n` +
          `• **Berikan alamat lengkap:** Maklumkan alamat rumah atau lokasi tiang terdekat supaya pasukan teknikal TNB boleh mematikan bekalan pencawang (substation) kawasan anda.\n\n` +
          `Adakah terdapat kabel elektrik terputus atau percikan api berhampiran rumah anda sekarang?`
        : `To request a remote power cutoff or report downed power lines in **${locName}**, call **TNB Careline at 15454** (available 24/7).\n\n` +
          `• **Keep at least 10 meters away:** Treat any pooled water near street lamps, TNB feeder pillars, or sagging cables as electrically live.\n` +
          `• **Provide your exact street address:** Let the operator know if water has entered your ground floor so they can isolate the local transformer safely.\n\n` +
          `Are you seeing any downed cables or sparking near your street right now?`;

      return {
        humaneText,
        authority: isBm ? 'Talian Kecemasan TNB Careline 15454' : 'Verified TNB Careline 15454 Protocol',
        actionPills: [
          { label: isBm ? 'Hubungi TNB Careline (15454)' : 'Call TNB Careline (15454)', type: 'call', payload: '15454' }
        ],
        followUps: isBm
          ? [
              { id: 'f-wet', label: 'Lantai dekat peti fius basah', prompt: 'Lantai dekat peti fius basah' },
              { id: 'f-route', label: 'Laluan ke PPS terdekat', prompt: 'Laluan ke PPS terdekat' }
            ]
          : [
              { id: 'f-wet', label: 'Floor near fuse box is wet', prompt: 'Floor near fuse box is wet' },
              { id: 'f-route', label: 'Route to nearest shelter', prompt: 'Route to nearest shelter' }
            ],
        source: 'offline',
        title: isBm ? 'Talian Kecemasan TNB' : 'TNB Emergency Hotline',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'power-inside':
    case 'trapped': {
      const humaneText = isBm
        ? `Utamakan nyawa berbanding harta benda. Di kawasan ${locName}, paras air boleh meningkat mendadak semasa hujan lebat.\n\n` +
          `• **Pindah ke tingkat atas sekarang:** Bawa anak kecil, warga emas, ubat penting, MyKad, dan telefon bercas penuh ke tingkat 2 atau struktur tertinggi.\n` +
          `• **Jangan sesekali masuk ke siling tertutup:** Elakkan memanjat siling tanpa tingkap bumbung terbuka — air yang naik deras boleh memerangkap anda di ruang siling.\n` +
          `• **Sediakan isyarat penyelamat:** Gantung tuala cerah di tingkap menghadap jalan atau sediakan wisel dan lampu suluh untuk bot penyelamat APM / Bomba.\n\n` +
          `Berapa tinggi paras air di rumah anda sekarang (bawah buku lali atau sudah mencecah anak tangga)?`
        : `Prioritize human life over property. In ${locName}, localized floodwaters can surge rapidly during heavy downpours.\n\n` +
          `• **Move to higher ground immediately:** Take children, the elderly, critical medications, IC documents, and charged phones to the 2nd floor or highest safe point.\n` +
          `• **Never climb into a sealed attic:** Avoid crawlspaces or attics without an accessible roof exit — rising water can trap occupants beneath the roofline.\n` +
          `• **Set up visual & audio rescue signals:** Hang a bright towel or white cloth from an upper window facing the street, and keep a whistle or phone flashlight ready.\n\n` +
          `How high has water reached inside your home (below ankles or touching the stairs)?`;

      return {
        humaneText,
        authority: isBm ? 'Garis Panduan Operasi Penyelamat NADMA & APM' : 'Verified NADMA & APM Rescue Protocol',
        actionPills: [
          { label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS', type: 'sos' },
          { label: isBm ? 'Hubungi Bomba (994)' : 'Call Bomba (994)', type: 'call', payload: '994' },
          { label: isBm ? `Navigasi ke ${shelterName} (${shelterDist} km)` : `Navigate to ${shelterName} (${shelterDist} km)`, type: 'map', payload: selectedShelter.id }
        ],
        followUps: isBm
          ? [
              { id: 'f-step', label: 'Air sudah cecah anak tangga', prompt: 'Air sudah cecah anak tangga' },
              { id: 'f-signal', label: 'Cara beri isyarat penyelamat', prompt: 'Bagaimana cara beri isyarat kepada pasukan penyelamat?' },
              { id: 'f-route', label: 'Laluan ke PPS terdekat', prompt: 'Laluan ke PPS terdekat' }
            ]
          : [
              { id: 'f-step', label: 'Water reached 2nd step', prompt: 'Water reached 2nd step' },
              { id: 'f-signal', label: 'How to signal rescue teams?', prompt: 'How to signal rescue teams?' },
              { id: 'f-route', label: 'Route to nearest shelter', prompt: 'Route to nearest shelter' }
            ],
        source: 'offline',
        title: isBm ? 'Tindakan Air Masuk Rumah' : 'Rising Water & Indoor Safety',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'trapped-step': {
      const humaneText = isBm
        ? `Air yang mencecah anak tangga bermaksud air di luar sudah melebihi 1 kaki (30 cm). Tinggalkan semua usaha mengalihkan perabot dan fokus sepenuhnya kepada keselamatan diri.\n\n` +
          `• **Kumpul semua mangsa di tingkat atas:** Pastikan semua orang memakai kasut bertutup dan jaket keselamatan jika ada.\n` +
          `• **Kunci koordinat GPS di telefon:** Buka modul SOS Terra Guard untuk menyiarkan koordinat tepat anda terus kepada bilik gerakan kecemasan.\n` +
          `• **Sediakan bekalan air minuman berbotol:** Jangan minum air paip kerana loji rawatan atau paip bekalan mungkin telah tercemar.\n\n` +
          `Adakah anda bersedia untuk menghantar isyarat koordinat kecemasan melalui tab SOS sekarang?`
        : `Water reaching the stairs indicates outdoor flood depth has exceeded 1 foot (30 cm). Stop moving household items and focus entirely on personal safety.\n\n` +
          `• **Gather everyone on the upper floor:** Ensure everyone is wearing sturdy footwear and life jackets if available.\n` +
          `• **Lock your GPS location:** Open the Terra Guard SOS screen to lock and broadcast your exact coordinates to emergency responders.\n` +
          `• **Keep sealed drinking water on hand:** Do not drink tap water as local water mains and filtration plants can suffer flood contamination.\n\n` +
          `Are you ready to broadcast your locked GPS coordinates to rescue teams through the SOS tab?`;

      return {
        humaneText,
        authority: isBm ? 'Garis Panduan Pindahan Kecemasan Bomba & APM' : 'Verified Bomba & APM Evacuation Guidance',
        actionPills: [
          { label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS', type: 'sos' },
          { label: isBm ? 'Hubungi Bomba (994)' : 'Call Bomba (994)', type: 'call', payload: '994' }
        ],
        followUps: isBm
          ? [
              { id: 'f-signal', label: 'Cara beri isyarat penyelamat', prompt: 'Bagaimana cara beri isyarat kepada pasukan penyelamat?' },
              { id: 'f-tnb', label: 'Talian kecemasan TNB', prompt: 'Talian kecemasan TNB' }
            ]
          : [
              { id: 'f-signal', label: 'How to signal rescue teams?', prompt: 'How to signal rescue teams?' },
              { id: 'f-tnb', label: 'TNB emergency number', prompt: 'TNB emergency number' }
            ],
        source: 'offline',
        title: isBm ? 'Paras Air Meningkat Pantas' : 'Rapidly Rising Floodwater Alert',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'trapped-signals': {
      const humaneText = isBm
        ? `Bagi membantu bot penyelamat Bomba atau APM mengesan rumah anda dengan pantas di **${locName}**:\n\n` +
          `• **Isyarat Visual Siang:** Gantung kain atau tuala berwarna terang (putih, merah, atau jingga) di tingkap tingkat atas atau balkoni yang menghadap jalan utama.\n` +
          `• **Isyarat Waktu Malam:** Nyalakan lampu suluh atau lampu denyar (flashlight) telefon secara berulang-ulang (3 pancaran pendek, 3 pancaran panjang) ke arah bunyi enjin bot.\n` +
          `• **Isyarat Bunyi:** Tiup wisel kecemasan atau ketuk objek logam (periuk/kuali) kerana bunyi wisel kedengaran lebih jauh mengatasi bunyi hujan lebat berbanding suara jeritan.\n\n` +
          `Adakah anda sudah menghubungi MERS 999 atau Bomba 994 untuk mendaftarkan lokasi rumah anda?`
        : `To help Bomba or APM rescue boats spot your home quickly in **${locName}**:\n\n` +
          `• **Daytime Visual Signal:** Hang a large, brightly colored sheet or towel (white, red, or fluorescent orange) outside an upper window facing the street.\n` +
          `• **Nighttime Light Signal:** Flash a torchlight or phone LED strobe repeatedly toward the sound of approaching rescue boats.\n` +
          `• **Audible Signal:** Blow an emergency whistle or bang a metal pot — sharp metallic and whistle frequencies carry much farther over heavy rain than shouting.\n\n` +
          `Have you already contacted MERS 999 or Bomba 994 to log your house address for rescue pickup?`;

      return {
        humaneText,
        authority: isBm ? 'SOP Mencari & Menyelamat (SAR) NADMA' : 'Verified NADMA Search & Rescue SOP',
        actionPills: [
          { label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS', type: 'sos' },
          { label: isBm ? 'Hubungi Bomba (994)' : 'Call Bomba (994)', type: 'call', payload: '994' }
        ],
        followUps: isBm
          ? [
              { id: 'f-pack', label: 'Senarai beg kecemasan', prompt: 'Apa yang patut saya kemas sekarang?' },
              { id: 'f-shelter', label: 'Maklumat PPS terdekat', prompt: 'Di mana pusat pemindahan terdekat?' }
            ]
          : [
              { id: 'f-pack', label: 'Emergency bag checklist', prompt: 'What should I pack right now?' },
              { id: 'f-shelter', label: 'Nearest shelter details', prompt: 'Where is my nearest shelter?' }
            ],
        source: 'offline',
        title: isBm ? 'Isyarat Pasukan Penyelamat' : 'Rescue Signaling Guide',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'drive':
    case 'drive-roads': {
      const humaneText = isBm
        ? `Jangan pandu kenderaan meredah jalan yang dinaiki air banjir. Patah balik dan gunakan laluan alternatif yang lebih tinggi. Kebanyakan kemalangan maut semasa banjir di Malaysia berlaku di dalam kenderaan yang dihanyutkan arus.\n\n` +
          `• **15 cm air boleh matikan enjin:** Paras air setinggi buku lali (15 cm) sudah mencecah salur udara kereta sedan (hydrolock) dan melumpuhkan sistem brek.\n` +
          `• **30 cm air mengapungkan kereta:** Arus sedalam 30 cm mempunyai daya tolakan hidraulik yang mampu menghanyutkan kereta ke dalam longkang monsun.\n` +
          `• **60 cm menghanyutkan SUV & 4WD:** Kenderaan pacuan empat roda juga boleh hilang cengkaman apabila air melepasi separuh tayar.\n\n` +
          `Adakah anda kini sedang berada di dalam kenderaan, atau ingin menyemak peta laluan selamat ke ${shelterName}?`
        : `Never drive through flooded roads — turn around and use higher elevation routes. Most flood-related fatalities in Malaysia happen inside vehicles swept away by moving currents.\n\n` +
          `• **15 cm (6 inches) stalls engines:** Ankle-deep water reaches the air intake of most passenger sedans, causing catastrophic engine hydrolock and brake loss.\n` +
          `• **30 cm (12 inches) floats cars:** Just 1 foot of moving current generates enough buoyant force to lift a car and sweep it into monsoon drains.\n` +
          `• **60 cm (2 feet) sweeps away 4WDs:** Even heavy SUVs and pickup trucks lose traction once water rises past half the wheel height.\n\n` +
          `Are you currently inside a vehicle on the road, or checking the safe route map toward ${shelterName}?`;

      return {
        humaneText,
        authority: isBm ? 'Garis Panduan Keselamatan Jalan Raya Bomba & NADMA' : 'Verified Bomba & NADMA Road Safety SOP',
        actionPills: [
          { label: isBm ? `Lihat Laluan Selamat ke ${shelterName}` : `View Safe Route to ${shelterName}`, type: 'map', payload: selectedShelter.id }
        ],
        followUps: isBm
          ? [
              { id: 'f-stalled', label: 'Kereta saya mati dalam air', prompt: 'Kereta saya mati dalam air' },
              { id: 'f-shelter', label: 'PPS selamat terdekat', prompt: 'Di mana pusat pemindahan terdekat?' },
              { id: 'f-pack', label: 'Senarai beg kecemasan', prompt: 'Apa yang patut saya kemas sekarang?' }
            ]
          : [
              { id: 'f-stalled', label: 'My car stalled in water', prompt: 'My car stalled in water' },
              { id: 'f-shelter', label: 'Nearest safe shelter', prompt: 'Where is my nearest shelter?' },
              { id: 'f-pack', label: 'Emergency bag checklist', prompt: 'What should I pack right now?' }
            ],
        source: 'offline',
        title: isBm ? 'Keselamatan Pemanduan Banjir' : 'Flood Driving Safety',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'drive-stalled': {
      const humaneText = isBm
        ? `Keluar dari kenderaan serta-merta! Jangan tunggu di dalam kereta yang mati enjin sekiranya air di sekeliling sedang meningkat.\n\n` +
          `• **Buka kunci pintu & tingkap segera:** Buka kunci pintu serta-merta sebelum litar elektronik kereta terputus. Jika pintu berat ditolak air, keluar melalui tingkap.\n` +
          `• **Tinggalkan kereta & bergerak ke tempat tinggi:** Panjat ke bumbung kenderaan jika arus terlalu deras, atau berjalan berhati-hati ke kaki lima bangunan tinggi berdekatan.\n` +
          `• **Jangan sesekali hidupkan semula enjin:** Mencuba menghidupkan (crank) enjin yang dimasuki air akan memecahkan blok enjin dan berisiko mencetuskan litar pintas.\n\n` +
          `Adakah anda sudah berjaya keluar ke tempat tinggi yang selamat, atau anda memerlukan bantuan penyelamat Bomba sekarang?`
        : `Get out of the vehicle immediately! Do not stay inside a stalled car if surrounding floodwaters are rising.\n\n` +
          `• **Unlock doors & lower windows right away:** Act before the car battery shorts out. If outside water pressure blocks the door, climb out through the window.\n` +
          `• **Abandon the car for higher ground:** Move carefully onto an elevated sidewalk or building porch, or climb onto the vehicle roof if currents are swift.\n` +
          `• **Do NOT attempt to restart the engine:** Cranking a flooded engine locks the cylinders and can trigger electrical shorts.\n\n` +
          `Are you safely out of the vehicle on high ground, or do you need immediate Bomba rescue dispatch?`;

      return {
        humaneText,
        authority: isBm ? 'SOP Kecemasan Kenderaan Bomba Malaysia' : 'Bomba Malaysia Stalled Vehicle SOP',
        actionPills: [
          { label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS', type: 'sos' },
          { label: isBm ? 'Hubungi Bomba (994)' : 'Call Bomba (994)', type: 'call', payload: '994' },
          { label: isBm ? `Navigasi ke ${shelterName} (${shelterDist} km)` : `Navigate to ${shelterName} (${shelterDist} km)`, type: 'map', payload: selectedShelter.id }
        ],
        followUps: isBm
          ? [
              { id: 'f-shelter', label: 'PPS selamat terdekat', prompt: 'Di mana pusat pemindahan terdekat?' },
              { id: 'f-signal', label: 'Cara beri isyarat penyelamat', prompt: 'Bagaimana cara beri isyarat kepada pasukan penyelamat?' }
            ]
          : [
              { id: 'f-shelter', label: 'Nearest safe shelter', prompt: 'Where is my nearest shelter?' },
              { id: 'f-signal', label: 'How to signal rescue teams?', prompt: 'How to signal rescue teams?' }
            ],
        source: 'offline',
        title: isBm ? 'Tindakan Enjin Kereta Mati' : 'Stalled Vehicle Evacuation Protocol',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'pack':
    case 'pack-docs':
    case 'pack-meds': {
      const humaneText = isBm
        ? `Berikut adalah senarai beg kecemasan pantas (Go-Bag 72 Jam) yang disyorkan untuk penduduk **${locName}**. Gunakan satu beg galas supaya kedua-dua tangan anda bebas bergerak:\n\n` +
          `• **Dokumen dalam plastik kedap air (Ziplock):** Simpan MyKad, pasport, sijil lahir, kad perubatan, dan geran tanah/kenderaan di dalam beg kalis air.\n` +
          `• **Bekalan ubat penting (minimum 5 hari):** Bawa ubat kronik harian (insulin, darah tinggi, inhaler asma), kit pertolongan cemas, serta keperluan bayi (susu formula & lampin).\n` +
          `• **Kuasa, lampu & wang tunai kecil:** Bawa telefon bimbit, powerbank bercas penuh, lampu suluh, wisel, dan wang tunai kertas kecil (mesin ATM mungkin tergendala).\n` +
          `• **Kasut bertutup kukuh:** Pakai kasut sukan atau but — elakkan memakai selipar kerana bahaya serpihan kaca dan lubang longkang tersembunyi.\n\n` +
          `Adakah anda mempunyai ahli keluarga warga emas, bayi, atau pesakit kronik yang memerlukan persediaan tambahan?`
        : `Here is the recommended 72-Hour Go-Bag checklist for **${locName}** residents. Pack essentials into a single backpack so both hands remain free:\n\n` +
          `• **Waterproofed vital documents:** Seal MyKad, passports, birth certificates, medical cards, and property grants inside airtight ziplock bags.\n` +
          `• **5-day critical medications & infant care:** Pack daily prescription meds (insulin, blood pressure, inhalers), basic first-aid, and baby formula/diapers.\n` +
          `• **Power, light & small cash:** Include your phone, a fully charged powerbank, flashlight, emergency whistle, and small Ringgit notes (in case ATMs/card terminals go offline).\n` +
          `• **Sturdy closed footwear:** Wear running shoes or boots — never flip-flops or bare feet due to submerged glass and open drains.\n\n` +
          `Do you have elderly family members, infants, or special medical needs to plan for?`;

      const pills: ChatActionPill[] = riskLevel !== 'safe'
        ? [{ label: isBm ? `Navigasi ke ${shelterName} (${shelterDist} km)` : `Navigate to ${shelterName} (${shelterDist} km)`, type: 'map', payload: selectedShelter.id }]
        : [];

      return {
        humaneText,
        authority: isBm ? 'Senarai Semak 72 Jam NADMA & Pertahanan Awam' : 'Verified NADMA & APM 72-Hour Kit SOP',
        actionPills: pills,
        followUps: isBm
          ? [
              { id: 'f-shelter', label: 'Di mana PPS terdekat?', prompt: 'Di mana pusat pemindahan terdekat?' },
              { id: 'f-power', label: 'Perlukah tutup suis elektrik?', prompt: 'Perlukah saya tutup suis utama elektrik?' },
              { id: 'f-drive', label: 'Keselamatan memandu', prompt: 'Bolehkah saya pandu kereta redah air?' }
            ]
          : [
              { id: 'f-shelter', label: 'Where is my nearest shelter?', prompt: 'Where is my nearest shelter?' },
              { id: 'f-power', label: 'Should I cut power now?', prompt: 'Should I cut power now?' },
              { id: 'f-drive', label: 'Flood driving safety', prompt: 'Is it safe to drive?' }
            ],
        source: 'offline',
        title: isBm ? 'Senarai Beg Kecemasan Pantas' : 'Fast Evacuation Grab Bag SOP',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'shelter':
    case 'shelter-route': {
      const shelterAddr = selectedShelter.address;
      const shelterPhone = selectedShelter.phone;
      const shelterCap = `${selectedShelter.capacityCurrent}/${selectedShelter.capacityTotal}`;

      const humaneText = isBm
        ? `Pusat Pemindahan Sementara (PPS) rasmi dan terdekat untuk kawasan **${locName}** ialah **${shelterName}**:\n\n` +
          `• **Jarak & Masa Perjalanan:** ${shelterDist} km dari lokasi anda (~${shelterWalk} minit berjalan kaki atau ~${shelterDrive} minit memandu jika jalan selamat).\n` +
          `• **Kapasiti & Status:** ${shelterCap} penghuni berdaftar (Status: **DIBUKA** & sedia menerima penduduk).\n` +
          `• **Kemudahan Tersedia:** Makanan panas, air minuman bersih, ruang tidur, pos pemeriksaan kesihatan, dan punca kuasa pengecasan.\n` +
          `• **Alamat & Talian:** ${shelterAddr} (Tel: ${shelterPhone}).\n\n` +
          `Klik butang peta di bawah untuk melihat laluan selamat yang mengelakkan kawasan berisiko banjir.`
        : `Your nearest verified evacuation shelter (PPS) for **${locName}** is **${shelterName}**:\n\n` +
          `• **Distance & Travel Time:** ${shelterDist} km away (~${shelterWalk} min walk, or ~${shelterDrive} min drive via clear roads).\n` +
          `• **Capacity & Status:** ${shelterCap} registered evacuees (Status: **OPEN** with available space).\n` +
          `• **Amenities Available:** Hot meals, clean drinking water, bedding, medical post, and emergency charging stations.\n` +
          `• **Address & Contact:** ${shelterAddr} (Tel: ${shelterPhone}).\n\n` +
          `Tap the map button below to view the safe evacuation route around low-lying hazard zones.`;

      return {
        humaneText,
        authority: isBm ? 'Pangkalan Data PPS JKM & NADMA' : 'Verified JKM & NADMA Shelter Registry',
        actionPills: [
          { label: isBm ? `Navigasi ke ${shelterName} (${shelterDist} km)` : `Navigate to ${shelterName} (${shelterDist} km)`, type: 'map', payload: selectedShelter.id },
          { label: isBm ? `Hubungi PPS (${shelterPhone})` : `Call Shelter (${shelterPhone})`, type: 'call', payload: shelterPhone }
        ],
        followUps: isBm
          ? [
              { id: 'f-pack', label: 'Senarai beg kecemasan', prompt: 'Apa yang patut saya kemas sekarang?' },
              { id: 'f-power', label: 'Tutup suis utama sebelum keluar?', prompt: 'Perlukah saya tutup suis utama elektrik?' },
              { id: 'f-drive', label: 'Selamatkah memandu ke PPS?', prompt: 'Bolehkah saya pandu kereta redah air?' }
            ]
          : [
              { id: 'f-pack', label: 'Emergency bag checklist', prompt: 'What should I pack right now?' },
              { id: 'f-power', label: 'Cut power before leaving?', prompt: 'Should I cut power now?' },
              { id: 'f-drive', label: 'Is it safe to drive there?', prompt: 'Is it safe to drive?' }
            ],
        source: 'offline',
        title: isBm ? 'Maklumat Pusat Pemindahan Rasmi' : 'Official Evacuation Shelter Info',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'haze': {
      const isHealthyAir = ipuVal <= 100;
      const humaneText = isBm
        ? `Bacaan Indeks Pencemaran Udara (IPU) semasa bagi kawasan **${locName}** ialah **${ipuVal} (${ipuCatLabel})**.\n\n` +
          (isHealthyAir
            ? `• **Kualiti Udara Terkawal:** Tiada amaran jerebu kritikal pada masa ini. Aktiviti luar boleh dijalankan seperti biasa.\n` +
              `• **Golongan Sensitif:** Individu yang menghidap asma atau masalah pernafasan disarankan sentiasa membawa inhaler jika berada di luar.\n\n` +
              `Adakah anda ingin menyemak ramalan cuaca hujan atau lokasi pusat pemindahan terdekat?`
            : `• **Hadkan aktiviti luar:** Tutup tingkap dan pintu rapat bagi mengurangkan kemasukan zarah halus PM2.5 ke dalam rumah.\n` +
              `• **Gunakan pelitup muka N95/KF94:** Pelitup pembedahan biasa tidak dapat menapis zarah halus jerebu dengan berkesan.\n` +
              `• **Minum air secukupnya:** Pastikan penghidap asma, kanak-kanak, dan warga emas kekal di ruang berudara bersih.\n\n` +
              `Adakah sesiapa di rumah anda mengalami sesak nafas, batuk berpanjangan, atau pedih mata?`)
        : `Current Air Pollutant Index (IPU) telemetry for **${locName}** is **${ipuVal} (${ipuCatLabel})**.\n\n` +
          (isHealthyAir
            ? `• **Air Quality is Acceptable:** No haze advisory is currently in effect, and normal outdoor activities are safe.\n` +
              `• **Sensitive Groups:** Residents with asthma or chronic respiratory conditions should still keep their prescribed inhalers handy.\n\n` +
              `Would you like to check the local rainfall forecast or your nearest designated shelter?`
            : `• **Stay indoors with windows closed:** Keep exterior doors and vents shut to prevent fine PM2.5 particles from accumulating indoors.\n` +
              `• **Wear N95 or KF94 masks outdoors:** Standard surgical masks cannot filter fine haze particulates effectively.\n` +
              `• **Hydrate regularly:** Drink plenty of water and keep children, the elderly, and asthma patients indoors.\n\n` +
              `Is anyone in your household experiencing shortness of breath, coughing, or eye irritation?`);

      return {
        humaneText,
        authority: isBm ? 'Garis Panduan Kualiti Udara JAS & KKM' : 'Verified DOE APIMS & MOH Air Quality Guidance',
        actionPills: [],
        followUps: isBm
          ? [
              { id: 'f-weather', label: 'Semak cuaca & hujan', prompt: 'Bagaimana keadaan cuaca dan hujan sekarang?' },
              { id: 'f-shelter', label: 'Di mana PPS terdekat?', prompt: 'Di mana pusat pemindahan terdekat?' }
            ]
          : [
              { id: 'f-weather', label: 'Check weather & rain', prompt: 'How is the weather and rainfall right now?' },
              { id: 'f-shelter', label: 'Where is my nearest shelter?', prompt: 'Where is my nearest shelter?' }
            ],
        source: 'offline',
        title: isBm ? 'Panduan Kualiti Udara IPU' : 'Air Quality & IPU Status',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'sos-hotline': {
      const humaneText = isBm
        ? `Berikut adalah talian kecemasan rasmi 24 jam bagi kawasan **${locName}** dan seluruh Perak:\n\n` +
          `• **MERS 999 (999):** Polis, Ambulans & Penyelamatan Kecemasan Nyawa.\n` +
          `• **Bomba & Penyelamat (994):** Penyelamatan Banjir, Bot Kecemasan & Kebakaran.\n` +
          `• **TNB Careline (15454):** Putus Bekalan Elektrik Kecemasan & Kabel Tumbang.\n` +
          `• **Talian Kasih JKM (15999):** Bantuan Kebajikan, Makanan & Pendaftaran PPS.\n\n` +
          `Jika anda dalam situasi kecemasan sekarang, tekan butang SOS di bawah untuk menghantar koordinat GPS anda.`
        : `Here are the verified 24/7 emergency dispatch hotlines for **${locName}** and Perak:\n\n` +
          `• **MERS 999 (999):** Police, Ambulance & Life-Threatening Emergencies.\n` +
          `• **Bomba & Rescue (994):** Flood Boat Evacuation & Fire Rescue.\n` +
          `• **TNB Careline (15454):** Emergency Power Cutoff & Downed Power Lines.\n` +
          `• **Talian Kasih JKM (15999):** Welfare Aid, Relief Supplies & Shelter Support.\n\n` +
          `If you need immediate rescue assistance, tap the SOS button below to lock and share your GPS coordinates.`;

      return {
        humaneText,
        authority: isBm ? 'Direktori Kecemasan Rasmi NADMA' : 'Verified NADMA Emergency Directory',
        actionPills: [
          { label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS', type: 'sos' },
          { label: isBm ? 'Hubungi Bomba (994)' : 'Call Bomba (994)', type: 'call', payload: '994' },
          { label: isBm ? 'Hubungi TNB (15454)' : 'Call TNB (15454)', type: 'call', payload: '15454' }
        ],
        followUps: INITIAL_FOLLOW_UP_CHIPS[lang],
        source: 'offline',
        title: isBm ? 'Talian Kecemasan 24 Jam' : '24/7 Emergency Hotlines',
        steps: [humaneText],
        suggestions: []
      };
    }

    case 'unmatched':
    default: {
      const humaneText = isBm
        ? `Saya di sini untuk membantu anda di **${locName}** (${weatherDesc.toLowerCase()}, ${tempVal}, IPU ${ipuVal}).\n\n` +
          `Beritahu saya apa yang anda perlukan — saya boleh bantu dengan segera tentang:\n\n` +
          `• **Kecemasan Banjir & Penyelamatan:** Langkah pantas jika air masuk rumah, terperangkap, atau talian MERS 999 / Bomba 994.\n` +
          `• **Pusat Pemindahan (PPS):** Arah dan kapasiti **${shelterName}** (${shelterDist} km, ~${shelterWalk} min berjalan kaki).\n` +
          `• **Keselamatan Elektrik, Memandu & Beg 72 Jam:** Suis utama TNB, laluan selamat, cuaca, dan bacaan IPU.\n\n` +
          `Pilih topik pantas di bawah atau taip situasi anda dengan lebih lanjut.`
        : `I'm here to help you in **${locName}** (${weatherDesc.toLowerCase()}, ${tempVal}, IPU ${ipuVal}).\n\n` +
          `Tell me what you need — I can help right away with:\n\n` +
          `• **Active Flood & Rescue Steps:** Immediate actions if water is rising, someone is stuck, or you need MERS 999 / Bomba 994.\n` +
          `• **Nearest Safe Shelter:** Directions and space at **${shelterName}** (${shelterDist} km away, ~${shelterWalk} min walk).\n` +
          `• **Power, Driving, Weather & Go-Bag:** Main breaker safety (TNB 15454), flooded road limits, live IPU, and 72-hour checklists.\n\n` +
          `Tap a quick topic below or tell me more about what you need.`;

      const pills: ChatActionPill[] = riskLevel === 'danger'
        ? [
            { label: isBm ? `Navigasi ke ${shelterName} (${shelterDist} km)` : `Navigate to ${shelterName} (${shelterDist} km)`, type: 'map', payload: selectedShelter.id },
            { label: isBm ? 'Buka SOS Kecemasan' : 'Open Emergency SOS', type: 'sos' }
          ]
        : [];

      return {
        humaneText,
        authority: isBm ? 'Pembantu Keselamatan Terra Guard' : 'Terra Guard Safety Assistant',
        actionPills: pills,
        followUps: INITIAL_FOLLOW_UP_CHIPS[lang],
        source: 'offline',
        title: isBm ? 'Bantuan Keselamatan' : 'Safety Assistant',
        steps: [humaneText],
        suggestions: []
      };
    }
  }
}

/**
 * Backward compatibility wrapper for existing callers of buildEnrichedTriageReply.
 */
export function buildEnrichedTriageReply(
  key: 'pack' | 'drive' | 'power' | 'trapped',
  lang: Language,
  scenario: ScenarioData,
  selectedShelter: ShelterInfo
) {
  const reply = buildHumaneSafetyReply(key, lang, scenario, selectedShelter, null);
  return {
    title: reply.title,
    verificationSummary: reply.authority,
    steps: [reply.humaneText],
    suggestions: reply.followUps.map(f => f.prompt),
    hotlines: VERIFIED_EMERGENCY_HOTLINES,
    sourcesChecked: ['NADMA Civil Defence Protocol', 'TNB Emergency Code', 'Bomba Malaysia SOP'],
    source: 'offline' as const,
    humaneReply: reply
  };
}

export function detectTriageIntent(text: string): 'pack' | 'drive' | 'power' | 'trapped' | null {
  const intent = detectDetailedIntent(text);
  if (intent === 'active-flood' || intent.startsWith('trapped') || intent === 'shelter' || intent === 'shelter-route') return 'trapped';
  if (intent.startsWith('power')) return 'power';
  if (intent.startsWith('drive')) return 'drive';
  if (intent.startsWith('pack')) return 'pack';
  return null;
}
