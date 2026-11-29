/**
 * Terra Guard — Theme Registry & Design System Tokens
 *
 * CRITICAL CIVIC SAFETY RULE:
 * The emergency status semantic colors (All Clear safe green, Advisory amber,
 * Danger critical red) and their emergency icons MUST remain fixed and clearly
 * distinguishable across EVERY theme. Themes may only customize the neutral
 * palette, surfaces, borders, brand accents, and subtle background effects.
 */

export interface ThemeColors {
  '--bg-canvas': string;
  '--bg-surface': string;
  '--bg-subtle': string;
  '--border-subtle': string;
  '--border-strong': string;
  '--text-primary': string;
  '--text-secondary': string;
  '--text-muted': string;
  '--brand-primary': string;
  '--brand-hover': string;
  '--brand-surface': string;
  '--brand-border': string;
}

export type BackgroundEffectId = 'subtle-grid' | 'none' | 'mesh' | 'dots';

export type FloatingEffectType =
  | 'droplets'         // 1. Terra Classic
  | 'rain-clouds'      // 2. Monsoon Slate
  | 'golden-leaves';   // 3. Civic Slate

export interface FloatingEffectConfig {
  type: FloatingEffectType;
  direction: 'up' | 'down' | 'drift';
  speed: number;       // base speed multiplier (0.8 - 1.4)
  opacity: number;     // base opacity (0.15 - 0.4)
  colors: string[];    // particle color palette
}

export interface ThemeConfig {
  id: string;
  nameEn: string;
  nameBm: string;
  mode: 'light' | 'dark';
  descriptionEn: string;
  descriptionBm: string;
  preview: {
    bgCanvas: string;
    bgSurface: string;
    brandPrimary: string;
    textPrimary: string;
    borderSubtle: string;
    accentColor: string;
    headerBar?: string;
  };
  colors: ThemeColors;
  backgroundEffectId: BackgroundEffectId;
  floatingEffect: FloatingEffectConfig;
}

export const DEFAULT_THEME_ID = 'terra-classic';

export const THEME_REGISTRY: ThemeConfig[] = [
  // ─── 1. Perak Sejahtera (White, Obsidian Black & Royal Gold — Default) ──────
  {
    id: 'terra-classic',
    nameEn: 'Perak Sejahtera',
    nameBm: 'Perak Sejahtera',
    mode: 'light',
    descriptionEn: "Inspired by Perak's heritage — crisp white surfaces, obsidian ink, and royal gold accents.",
    descriptionBm: 'Diinspirasikan daripada warisan Perak — permukaan putih bersih, dakwat hitam obsidian, dan aksen emas diraja.',
    preview: {
      bgCanvas: '#FAF9F6',
      bgSurface: '#FFFFFF',
      brandPrimary: '#CA8A04',
      textPrimary: '#111827',
      borderSubtle: '#E7E5E4',
      accentColor: '#EAB308',
      headerBar: '#111827',
    },
    colors: {
      '--bg-canvas': '#FAF9F6',
      '--bg-surface': '#FFFFFF',
      '--bg-subtle': '#F5F4F0',
      '--border-subtle': '#E7E5E4',
      '--border-strong': '#D6D3D1',
      '--text-primary': '#111827',
      '--text-secondary': '#4B5563',
      '--text-muted': '#6B7280',
      '--brand-primary': '#CA8A04',
      '--brand-hover': '#A16207',
      '--brand-surface': '#FEFCE8',
      '--brand-border': '#CA8A04',
    },
    backgroundEffectId: 'none',
    floatingEffect: {
      type: 'golden-leaves',
      direction: 'drift',
      speed: 0.75,
      opacity: 0.16,
      colors: ['#CA8A04', '#EAB308', '#111827', '#A16207'],
    },
  },

  // ─── 2. Monsoon Slate (Dark, Tactical Storm & Mist) ─────────────────────────
  {
    id: 'monsoon',
    nameEn: 'Monsoon Slate',
    nameBm: 'Tengkujuh Monsun',
    mode: 'dark',
    descriptionEn: 'Low-glare night mode palette designed for power outages and nighttime evacuations.',
    descriptionBm: 'Palet malam rendah silau yang direka khas ketika gangguan bekalan elektrik dan pemindahan malam.',
    preview: {
      bgCanvas: '#0D1117',
      bgSurface: '#161B22',
      brandPrimary: '#38BDF8',
      textPrimary: '#FFFFFF',
      borderSubtle: '#30363D',
      accentColor: '#0EA5E9',
    },
    colors: {
      '--bg-canvas': '#0D1117',
      '--bg-surface': '#161B22',
      '--bg-subtle': '#21262D',
      '--border-subtle': '#30363D',
      '--border-strong': '#484F58',
      '--text-primary': '#FFFFFF',
      '--text-secondary': '#C9D1D9',
      '--text-muted': '#8B949E',
      '--brand-primary': '#38BDF8',
      '--brand-hover': '#0EA5E9',
      '--brand-surface': 'rgba(56, 189, 248, 0.14)',
      '--brand-border': 'rgba(56, 189, 248, 0.32)',
    },
    backgroundEffectId: 'none',
    floatingEffect: {
      type: 'rain-clouds',
      direction: 'down',
      speed: 1.0,
      opacity: 0.2,
      colors: ['#38BDF8', '#0EA5E9', '#94A3B8', '#E2E8F0'],
    },
  },

  // ─── 3. Civic Daylight (Clean Neutral Slate & Indigo) ───────────────────────
  {
    id: 'sime-darby',
    nameEn: 'Civic Daylight',
    nameBm: 'Siang Sivik',
    mode: 'light',
    descriptionEn: 'Crisp off-white canvas and pure white card surfaces with slate-indigo civic accents.',
    descriptionBm: 'Kanvas putih bersih dan permukaan kad putih tulen dengan aksen sivik nila-kelabu.',
    preview: {
      bgCanvas: '#F8FAFC',
      bgSurface: '#FFFFFF',
      brandPrimary: '#4F46E5',
      textPrimary: '#0F172A',
      borderSubtle: '#E2E8F0',
      accentColor: '#059669',
    },
    colors: {
      '--bg-canvas': '#F8FAFC',
      '--bg-surface': '#FFFFFF',
      '--bg-subtle': '#F8FAFC',
      '--border-subtle': '#E2E8F0',
      '--border-strong': '#CBD5E1',
      '--text-primary': '#0F172A',
      '--text-secondary': '#475569',
      '--text-muted': '#64748B',
      '--brand-primary': '#4F46E5',
      '--brand-hover': '#4338CA',
      '--brand-surface': '#EEF2FF',
      '--brand-border': '#C7D2FE',
    },
    backgroundEffectId: 'none',
    floatingEffect: {
      type: 'droplets',
      direction: 'drift',
      speed: 0.7,
      opacity: 0.14,
      colors: ['#4F46E5', '#6366F1', '#94A3B8', '#CBD5E1'],
    },
  },
];

/**
 * Apply a theme to the root element through CSS custom properties
 */
export function applyTheme(
  theme: ThemeConfig,
  reduceEffects: boolean = false,
  reduceMotion: boolean = false
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  // 1. Set CSS Color Custom Properties
  Object.entries(theme.colors).forEach(([prop, val]) => {
    root.style.setProperty(prop, val);
  });

  // 2. Data attributes for theme ID and mode (light vs dark)
  root.dataset.theme = theme.id;
  root.dataset.themeMode = theme.mode;
  root.dataset.bgEffect = reduceEffects ? 'none' : theme.backgroundEffectId;
  root.style.colorScheme = theme.mode;

  // 3. Update browser UI color (meta theme-color)
  const metaTheme = document.getElementById('meta-theme-color');
  if (metaTheme && theme.preview.bgCanvas) {
    metaTheme.setAttribute('content', theme.preview.bgCanvas);
  }

  if (reduceEffects) {
    root.dataset.reduceEffects = 'true';
  } else {
    delete root.dataset.reduceEffects;
  }

  // 5. Manual reduce-motion override
  if (reduceMotion) {
    root.dataset.reduceMotion = 'true';
  } else {
    delete root.dataset.reduceMotion;
  }
}

/**
 * Find a theme config by ID, falling back to default
 */
export function getThemeById(themeId: string): ThemeConfig {
  if (themeId === 'default-slate' || themeId === 'perak-sejahtera') {
    return THEME_REGISTRY[0];
  }
  return THEME_REGISTRY.find(t => t.id === themeId) || THEME_REGISTRY[0];
}
