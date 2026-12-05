import React, { useState, useCallback } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  type AuthError,
} from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  Mail,
  Lock,
  User,
  Phone,
  MapPin,
  AlertTriangle,
  Heart,
  Eye,
  EyeOff,
  ArrowRight,
  Loader2,
  CheckCircle2,
  Shield,
  Zap,
  CloudRain,
  Radar,
  ShieldAlert,
} from 'lucide-react';
import { Logo } from './Logo';
import { GoogleIcon } from './GoogleIcon';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';

// ─── Types ───────────────────────────────────────────────────────────────────

type AuthMode = 'signin' | 'signup';

type HazardVulnerability =
  | 'flood'
  | 'earthquake'
  | 'wildfire'
  | 'none';

interface SignUpFormData {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  phoneNumber: string;
  homeAddress: string;
  hazardVulnerability: HazardVulnerability;
  medicalNotes: string;
}

interface SignInFormData {
  email: string;
  password: string;
}

// ─── Firebase error → human-readable message ─────────────────────────────────

function parseAuthError(error: AuthError, lang: 'en' | 'bm' = 'en'): string {
  const isBm = lang === 'bm';
  switch (error.code) {
    case 'auth/email-already-in-use':
      return isBm
        ? 'E-mel ini telah didaftarkan. Sila log masuk.'
        : 'This email is already registered. Please sign in instead.';
    case 'auth/invalid-email':
      return isBm
        ? 'Sila masukkan alamat e-mel yang sah.'
        : 'Please enter a valid email address.';
    case 'auth/weak-password':
      return isBm
        ? 'Kata laluan mestilah sekurang-kurangnya 6 aksara.'
        : 'Password must be at least 6 characters long.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return isBm
        ? 'E-mel atau kata laluan tidak sah. Sila cuba lagi.'
        : 'Invalid email or password. Please try again.';
    case 'auth/too-many-requests':
      return isBm
        ? 'Terlalu banyak percubaan gagal. Sila tunggu sebentar dan cuba lagi.'
        : 'Too many failed attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return isBm
        ? 'Ralat rangkaian. Sila semak sambungan internet anda (mod Tetamu sentiasa sedia).'
        : 'Network error. Please check your connection (Guest mode is always available).';
    default:
      return error.message || (isBm ? 'Ralat tidak dijangka berlaku.' : 'An unexpected error occurred. Please try again.');
  }
}

function parseGoogleAuthError(error: { code?: string; message?: string }, lang: 'en' | 'bm' = 'en'): string | null {
  const isBm = lang === 'bm';
  switch (error.code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null;
    case 'auth/popup-blocked':
      return isBm
        ? 'Tetingkap timbul log masuk disekat oleh pelayar anda. Mengalihkan ke mod log masuk penuh...'
        : 'Sign-in pop-up was blocked by your browser. Redirecting...';
    case 'auth/network-request-failed':
      return isBm
        ? 'Sambungan rangkaian gagal. Sila semak internet anda dan cuba lagi (Akses Tetamu juga sedia ada).'
        : 'Network connection failed. Please check your internet connection and try again (Guest access is also available).';
    case 'auth/account-exists-with-different-credential':
      return isBm
        ? 'Akaun sudah wujud dengan e-mel ini menggunakan kaedah log masuk berbeza. Sila log masuk dengan e-mel dan kata laluan asal anda.'
        : 'An account already exists with this email using a different sign-in method. Please sign in with your original email and password.';
    case 'auth/unauthorized-domain': {
      const currentHost = typeof window !== 'undefined' ? window.location.hostname : 'current domain';
      return isBm
        ? `Domain '${currentHost}' belum dibenarkan untuk Log Masuk Google. Sila tambahkan '${currentHost}' ke 'Authorized domains' dalam Firebase Console > Authentication > Settings.`
        : `This domain ('${currentHost}') is not authorized for Google Sign-In. Please add '${currentHost}' to 'Authorized domains' in Firebase Console > Authentication > Settings (or run on http://localhost:5173).`;
    }
    case 'auth/operation-not-allowed':
      return isBm
        ? 'Pembekal Google belum diaktifkan dalam Firebase Authentication Console.'
        : 'Google provider is not enabled in Firebase Authentication Console.';
    default:
      return error.message || (isBm ? 'Ralat log masuk Google berlaku.' : 'Google sign-in could not be completed.');
  }
}

// ─── Sub-components ──────────────────────────────────────────────────────────

interface InputFieldProps {
  id: string;
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  icon: React.ReactNode;
  required?: boolean;
  disabled?: boolean;
  rightSlot?: React.ReactNode;
  autoComplete?: string;
}

const InputField: React.FC<InputFieldProps> = ({
  id, label, type = 'text', value, onChange, placeholder, icon,
  required, disabled, rightSlot, autoComplete,
}) => (
  <div className="auth-field">
    <label htmlFor={id} className="auth-field__label">
      {label}
      {required && <span className="auth-field__required" aria-hidden>*</span>}
    </label>
    <div className="auth-field__wrap">
      <span className="auth-field__icon" aria-hidden>{icon}</span>
      <input
        id={id}
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        autoComplete={autoComplete}
        className="auth-field__input"
      />
      {rightSlot}
    </div>
  </div>
);

const PERAK_BEACONS: { id: string; top: string; left: string; pulse?: boolean; delay?: string }[] = [
  { id: 'ipoh', top: '44%', left: '46%', pulse: true, delay: '0s' },
  { id: 'taiping', top: '27%', left: '30%', pulse: true, delay: '0.9s' },
  { id: 'seri-iskandar', top: '57%', left: '39%' },
  { id: 'teluk-intan', top: '76%', left: '44%', pulse: true, delay: '1.6s' },
  { id: 'kuala-kangsar', top: '34%', left: '42%' },
  { id: 'kampar', top: '60%', left: '55%' },
  { id: 'lumut', top: '65%', left: '25%' },
];

/**
 * Full-bleed atmospheric Perak topographic, coastline & Sungai Perak river radar backdrop.
 * Pure inline SVG + CSS animations — zero external asset fetches, zero layout shift.
 */
const PerakRadarBackdrop: React.FC = () => (
  <div className="auth-backdrop" aria-hidden="true">
    {/* Stylized Perak Coastline, Sungai Perak Basin & Topographic Elevation Contours */}
    <svg
      className="auth-perak-map-svg"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
    >
      {/* Subtle Latitude/Longitude Coordinate Grid */}
      <g className="auth-map-grid" fill="none" strokeWidth="1">
        <line x1="0" y1="180" x2="1440" y2="180" />
        <line x1="0" y1="360" x2="1440" y2="360" />
        <line x1="0" y1="540" x2="1440" y2="540" />
        <line x1="0" y1="720" x2="1440" y2="720" />
        <line x1="240" y1="0" x2="240" y2="900" />
        <line x1="480" y1="0" x2="480" y2="900" />
        <line x1="720" y1="0" x2="720" y2="900" />
        <line x1="960" y1="0" x2="960" y2="900" />
        <line x1="1200" y1="0" x2="1200" y2="900" />
      </g>

      {/* Stylized Perak State Landmass Silhouette & Straits Coastline */}
      <path
        className="auth-map-land"
        d="M270 30 L580 10 L760 85 L940 165 L1035 340 L985 520 L895 695 L790 845 L620 870 L490 805 L405 695 L320 620 L250 515 L235 390 L290 280 L235 155 Z"
      />

      {/* Topographic Elevation Contours (Banjaran Titiwangsa & Kinta Valley) */}
      <g className="auth-map-topo" fill="none" strokeWidth="1.25">
        <path d="M-80 150 C 180 75, 420 220, 710 135 C 980 55, 1180 210, 1520 110" />
        <path d="M-60 255 C 210 175, 440 310, 740 230 C 1010 155, 1210 295, 1510 215" />
        <path d="M-90 375 C 190 290, 460 420, 760 340 C 1030 265, 1240 390, 1530 315" />
        <path d="M-70 500 C 215 425, 490 545, 790 465 C 1050 390, 1255 510, 1520 440" />
        <path d="M-80 630 C 210 555, 505 675, 810 595 C 1070 520, 1270 635, 1540 570" />
        <path d="M-50 765 C 240 695, 520 795, 830 725 C 1090 660, 1280 765, 1520 710" />
        <ellipse cx="890" cy="280" rx="220" ry="125" />
        <ellipse cx="890" cy="280" rx="140" ry="78" />
        <ellipse cx="890" cy="280" rx="72" ry="40" />
        <ellipse cx="360" cy="590" rx="185" ry="96" />
        <ellipse cx="360" cy="590" rx="108" ry="54" />
      </g>

      {/* Sungai Perak & Sungai Kinta River Network */}
      <g className="auth-map-rivers" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path
          strokeWidth="2.8"
          d="M660 45 C 630 140, 610 230, 585 320 C 555 425, 525 510, 535 615 C 545 705, 585 770, 520 865"
        />
        <path
          strokeWidth="2"
          d="M775 230 C 715 305, 675 375, 650 445 C 625 515, 595 570, 540 620"
        />
        <path
          strokeWidth="1.5"
          d="M425 225 C 460 280, 500 335, 565 380"
        />
      </g>

      {/* Highway / Evacuation Corridor Dashed Arcs */}
      <g className="auth-map-corridors" fill="none" strokeDasharray="5 7" strokeWidth="1.3">
        <path d="M355 120 C 430 245, 560 355, 665 445 C 745 520, 795 660, 825 840" />
        <path d="M340 595 C 455 545, 560 495, 665 445" />
      </g>
    </svg>

    {/* 3 Subtle Concentric Radar Rings + Slow Rotating Radar Sweep */}
    <div className="auth-radar-layer">
      <div className="auth-radar-ring auth-radar-ring--1" />
      <div className="auth-radar-ring auth-radar-ring--2" />
      <div className="auth-radar-ring auth-radar-ring--3" />
      <div className="auth-radar-sweep" />
    </div>

    {/* Glowing Perak Shelter / Telemetry Beacons */}
    <div className="auth-beacons-layer">
      {PERAK_BEACONS.map(b => (
        <span
          key={b.id}
          className={`auth-beacon ${b.pulse ? 'auth-beacon--pulse' : ''}`}
          style={{
            top: b.top,
            left: b.left,
            animationDelay: b.delay || '0s',
          }}
        />
      ))}
    </div>

    {/* Soft Warm Amber / Crimson Ambient Glow behind Auth Card + Edge Vignette */}
    <div className="auth-ambient-glow" />
    <div className="auth-vignette" />
  </div>
);

// ─── Main Component ───────────────────────────────────────────────────────────

const Auth: React.FC = () => {
  const { loginAsGuest, signInWithGoogle, resetPassword } = useAuth();
  const { language, setLanguage } = useApp();
  const isBm = language === 'bm';

  const [mode, setMode] = useState<AuthMode>('signin');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [siForm, setSiForm] = useState<SignInFormData>({ email: '', password: '' });
  const [suForm, setSuForm] = useState<SignUpFormData>({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    phoneNumber: '',
    homeAddress: '',
    hazardVulnerability: 'none',
    medicalNotes: '',
  });

  const switchMode = useCallback((next: AuthMode) => {
    setMode(next);
    setError(null);
    setSuccess(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
  }, []);

  const handleGoogleSignIn = async () => {
    setError(null);
    setSuccess(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const parsed = parseGoogleAuthError(err as AuthError, language);
      if (parsed) {
        setError(parsed);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setSuccess(null);
    const emailToReset = siForm.email.trim();
    if (!emailToReset) {
      setError(
        isBm
          ? 'Sila masukkan alamat e-mel anda dahulu di atas, kemudian tekan Lupa kata laluan.'
          : 'Please enter your email address in the field above first, then click Forgot password.'
      );
      return;
    }

    setLoading(true);
    try {
      await resetPassword(emailToReset);
      setSuccess(
        isBm
          ? `Pautan penetapan semula kata laluan telah dihantar ke ${emailToReset}. Sila semak peti masuk anda.`
          : `Password reset link sent to ${emailToReset}. Please check your inbox.`
      );
    } catch (err) {
      setError(parseAuthError(err as AuthError, language));
    } finally {
      setLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, siForm.email.trim(), siForm.password);
    } catch (err) {
      setError(parseAuthError(err as AuthError, language));
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!suForm.fullName.trim()) {
      setError(isBm ? 'Nama penuh diperlukan.' : 'Full name is required.');
      return;
    }
    if (suForm.password !== suForm.confirmPassword) {
      setError(isBm ? 'Kata laluan tidak sepadan.' : 'Passwords do not match.');
      return;
    }
    if (suForm.password.length < 6) {
      setError(isBm ? 'Kata laluan mestilah sekurang-kurangnya 6 aksara.' : 'Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const { user } = await createUserWithEmailAndPassword(
        auth,
        suForm.email.trim(),
        suForm.password,
      );

      const savedTheme = localStorage.getItem('terra_guard_theme') || 'terra-classic';

      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        email: user.email,
        fullName: suForm.fullName.trim(),
        phoneNumber: suForm.phoneNumber.trim(),
        homeAddress: suForm.homeAddress.trim(),
        hazardVulnerability: suForm.hazardVulnerability,
        medicalNotes: suForm.medicalNotes.trim(),
        themeId: savedTheme,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        role: 'citizen',
      });

      setSuccess(
        isBm
          ? 'Akaun berjaya dicipta! Mengalihkan ke papan pemuka...'
          : 'Account created! Redirecting to your dashboard\u2026'
      );
    } catch (err) {
      setError(parseAuthError(err as AuthError, language));
    } finally {
      setLoading(false);
    }
  };

  const hazardOptions: { value: HazardVulnerability; label: string; emoji: string }[] = [
    { value: 'flood', label: isBm ? 'Zon Mudah Banjir' : 'Flood-prone zone', emoji: '\uD83C\uDF0A' },
    { value: 'earthquake', label: isBm ? 'Zon Gegaran / Gempa' : 'Earthquake zone', emoji: '\uD83C\uDFDA\uFE0F' },
    { value: 'wildfire', label: isBm ? 'Kawasan Kebakaran Hutan' : 'Wildfire area', emoji: '\uD83D\uDD25' },
    { value: 'none', label: isBm ? 'Tiada / Tidak Pasti' : 'None / Not sure', emoji: '\u2705' },
  ];

  const showcaseFeatures = [
    {
      icon: <CloudRain size={19} />,
      title: isBm ? 'Pemantauan Cuaca Langsung & IPU JAS APIMS' : 'Live Weather & DOE APIMS IPU Monitoring',
      desc: isBm
        ? 'Amaran hujan lebat, tahap risiko banjir, dan telemetri kualiti udara rasmi Malaysia.'
        : 'Real-time rainfall, flood severity, and official Malaysian air quality telemetry.',
    },
    {
      icon: <Radar size={19} />,
      title: isBm ? 'Radar Pusat Pemindahan (PPS) Berpandukan GPS' : 'GPS-Guided Safe Shelter (PPS) Radar',
      desc: isBm
        ? 'Anggaran masa berjalan kaki ikut laluan jalan raya & kapasiti langsung PPS sah.'
        : 'Exact road-routed walking ETA and live capacity for verified relief centers.',
    },
    {
      icon: <ShieldAlert size={19} />,
      title: isBm ? 'Safety AI Dwibahasa 24/7 & SOS 1-Ketik MERS-999' : '24/7 Bilingual Safety AI & 1-Tap MERS-999 SOS',
      desc: isBm
        ? 'Triaj bencana pantas dalam EN & BM dengan kunci koordinat GPS untuk pasukan penyelamat.'
        : 'Instant disaster triage in EN & BM with GPS coordinate lock for rescue teams.',
    },
  ];

  const isAnyLoading = loading || googleLoading;

  const renderEmergencyGuestBlock = (idSuffix: string) => (
    <div className="auth-guest-block">
      <button
        id={`btn-guest-login-${idSuffix}`}
        type="button"
        className="auth-guest-btn"
        onClick={loginAsGuest}
        disabled={isAnyLoading}
      >
        <Zap size={17} className="auth-guest-btn__icon" />
        <span>{isBm ? 'Teruskan sebagai Tetamu Kecemasan' : 'Continue as Emergency Guest'}</span>
      </button>
      <p className="auth-guest-caption">
        {isBm
          ? 'Tiada akaun diperlukan — Akses segera ke amaran langsung, PPS & SOS'
          : 'No account needed — Instant access to live alerts, shelters & SOS'}
      </p>
    </div>
  );

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="auth-page">
      {/* Perak Tri-Color Micro Accent Line */}
      <div className="auth-perak-hairline" aria-hidden="true" />

      {/* Full-Screen Atmospheric Perak Topographic & Radar Map Backdrop */}
      <PerakRadarBackdrop />

      {/* ─── TOP FLOATING UTILITY BAR ───────────────────────────────────────── */}
      <header className="auth-topbar">
        <div className="auth-network-pill">
          <span className="auth-network-pill__dot" />
          <span>{isBm ? 'Rangkaian Keselamatan Awam Perak' : 'Perak Civic Safety Network'}</span>
        </div>

        <div className="auth-lang-switch" role="group" aria-label="Language">
          <button
            type="button"
            className={`auth-lang-switch__btn ${language === 'en' ? 'active' : ''}`}
            onClick={() => setLanguage('en')}
          >
            EN
          </button>
          <button
            type="button"
            className={`auth-lang-switch__btn ${language === 'bm' ? 'active' : ''}`}
            onClick={() => setLanguage('bm')}
          >
            BM
          </button>
        </div>
      </header>

      {/* ─── UNIFIED 2-COLUMN FROSTED GLASS STAGE ───────────────────────────── */}
      <main className="auth-stage">
        {/* LEFT COLUMN (Desktop Hero & Frosted Feature Cards; Compact Brand Header on Mobile) */}
        <section className="auth-hero-col" aria-label="Terra Guard overview">
          <div className="auth-hero-brand">
            <div className="auth-hero-logo">
              <Logo size={68} variant="badge" language={language} />
            </div>
            <div className="auth-hero-brand__copy">
              <h1 className="auth-hero-title">Terra Guard</h1>
              <p className="auth-hero-kicker">PERAK CITIZEN DISASTER COMPANION</p>
            </div>
          </div>

          <p className="auth-hero-tagline">
            {isBm
              ? 'Kepintaran banjir, jerebu & pusat pemindahan masa nyata untuk rakyat Perak.'
              : 'Real-time flood, haze & shelter intelligence for Perak.'}
          </p>

          <div className="auth-hero-features">
            {showcaseFeatures.map((feat, idx) => (
              <div key={idx} className="auth-feature-card">
                <div className="auth-feature-card__icon">{feat.icon}</div>
                <div className="auth-feature-card__text">
                  <div className="auth-feature-card__title">{feat.title}</div>
                  <div className="auth-feature-card__desc">{feat.desc}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="auth-hero-attribution">
            <Shield size={13} />
            <span>Perak Sejahtera • NADMA • METMalaysia • DOE APIMS</span>
          </div>
        </section>

        {/* RIGHT COLUMN (Dark Frosted-Glass Auth Card) */}
        <section className="auth-card-col" aria-label="Authentication">
          <div className="auth-card">
            {/* Compact Card Header */}
            <div className="auth-card__header">
              <div className="auth-card__mini-logo">
                <Logo size={42} variant="badge" language={language} />
              </div>
              <div className="auth-card__brand-copy">
                <h2 className="auth-title">Terra Guard</h2>
                <p className="auth-subtitle">
                  {mode === 'signin'
                    ? (isBm ? 'Log masuk ke teman keselamatan anda' : 'Sign in to your safety companion')
                    : (isBm ? 'Cipta profil keselamatan bencana anda' : 'Create your disaster safety profile')}
                </p>
              </div>
            </div>

            {/* Dark Glass Segmented Tabs (Royal Gold Active) */}
            <div className="auth-toggle" role="tablist" aria-label="Authentication mode">
              <button
                role="tab"
                type="button"
                aria-selected={mode === 'signin'}
                id="tab-signin"
                className={`auth-toggle__btn ${mode === 'signin' ? 'auth-toggle__btn--active' : ''}`}
                onClick={() => switchMode('signin')}
                disabled={isAnyLoading}
              >
                {isBm ? 'Log Masuk' : 'Sign In'}
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={mode === 'signup'}
                id="tab-signup"
                className={`auth-toggle__btn ${mode === 'signup' ? 'auth-toggle__btn--active' : ''}`}
                onClick={() => switchMode('signup')}
                disabled={isAnyLoading}
              >
                {isBm ? 'Cipta Akaun' : 'Create Account'}
              </button>
              <div
                className={`auth-toggle__indicator ${mode === 'signup' ? 'auth-toggle__indicator--right' : ''}`}
                aria-hidden
              />
            </div>

            {/* Error Banner */}
            {error && (
              <div className="auth-alert auth-alert--error" role="alert" aria-live="assertive">
                <AlertTriangle size={16} strokeWidth={2.5} />
                <span>{error}</span>
              </div>
            )}

            {/* Success Banner */}
            {success && (
              <div className="auth-alert auth-alert--success" role="alert" aria-live="polite">
                <CheckCircle2 size={16} strokeWidth={2.5} />
                <span>{success}</span>
              </div>
            )}

            {/* ── SIGN IN FORM ────────────────────────────────────────────── */}
            {mode === 'signin' && (
              <form
                id="form-signin"
                className="auth-form"
                onSubmit={handleSignIn}
                noValidate
                aria-labelledby="tab-signin"
              >
                <InputField
                  id="si-email"
                  label={isBm ? 'Alamat e-mel' : 'Email address'}
                  type="email"
                  value={siForm.email}
                  onChange={v => setSiForm(f => ({ ...f, email: v }))}
                  placeholder="you@example.com"
                  icon={<Mail size={16} />}
                  required
                  disabled={isAnyLoading}
                  autoComplete="email"
                />

                <div className="auth-field">
                  <div className="auth-field__label-row">
                    <label htmlFor="si-password" className="auth-field__label">
                      {isBm ? 'Kata Laluan' : 'Password'}
                      <span className="auth-field__required" aria-hidden>*</span>
                    </label>
                    <button
                      type="button"
                      className="auth-forgot-link"
                      onClick={handleForgotPassword}
                      disabled={isAnyLoading}
                    >
                      {isBm ? 'Lupa kata laluan?' : 'Forgot password?'}
                    </button>
                  </div>
                  <div className="auth-field__wrap">
                    <span className="auth-field__icon" aria-hidden><Lock size={16} /></span>
                    <input
                      id="si-password"
                      type={showPassword ? 'text' : 'password'}
                      value={siForm.password}
                      onChange={e => setSiForm(f => ({ ...f, password: e.target.value }))}
                      placeholder="••••••••"
                      required
                      disabled={isAnyLoading}
                      autoComplete="current-password"
                      className="auth-field__input auth-field__input--password"
                    />
                    <button
                      type="button"
                      className="auth-field__eye"
                      onClick={() => setShowPassword(p => !p)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      tabIndex={0}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  id="btn-signin"
                  type="submit"
                  className="auth-submit"
                  disabled={isAnyLoading}
                >
                  {loading
                    ? <><Loader2 size={18} className="auth-submit__spinner" /> {isBm ? 'Sedang log masuk...' : 'Signing in\u2026'}</>
                    : <><span>{isBm ? 'Log Masuk' : 'Sign In'}</span><ArrowRight size={18} /></>
                  }
                </button>

                <div className="auth-divider">
                  <span>{isBm ? 'atau' : 'or'}</span>
                </div>

                <button
                  id="btn-google-signin"
                  type="button"
                  className="auth-google-btn"
                  onClick={handleGoogleSignIn}
                  disabled={isAnyLoading}
                >
                  {googleLoading ? (
                    <Loader2 size={18} className="auth-google-btn__spinner" />
                  ) : (
                    <GoogleIcon size={18} />
                  )}
                  <span>{isBm ? 'Teruskan dengan Google' : 'Continue with Google'}</span>
                </button>

                {renderEmergencyGuestBlock('signin')}

                <p className="auth-footer-note">
                  {isBm ? 'Belum mempunyai akaun?' : "Don't have an account?"}{' '}
                  <button type="button" className="auth-link" onClick={() => switchMode('signup')}>
                    {isBm ? 'Cipta akaun →' : 'Create one →'}
                  </button>
                </p>
              </form>
            )}

            {/* ── CREATE ACCOUNT FORM ─────────────────────────────────────── */}
            {mode === 'signup' && (
              <form
                id="form-signup"
                className="auth-form"
                onSubmit={handleSignUp}
                noValidate
                aria-labelledby="tab-signup"
              >
                <div className="auth-section-heading">
                  <span className="auth-section-icon"><User size={13} /></span>
                  {isBm ? 'Maklumat Akaun' : 'Account Details'}
                </div>

                <InputField
                  id="su-fullname"
                  label={isBm ? 'Nama Penuh' : 'Full Name'}
                  value={suForm.fullName}
                  onChange={v => setSuForm(f => ({ ...f, fullName: v }))}
                  placeholder="Alex Razak"
                  icon={<User size={16} />}
                  required
                  disabled={isAnyLoading}
                  autoComplete="name"
                />

                <InputField
                  id="su-email"
                  label={isBm ? 'Alamat E-mel' : 'Email Address'}
                  type="email"
                  value={suForm.email}
                  onChange={v => setSuForm(f => ({ ...f, email: v }))}
                  placeholder="you@example.com"
                  icon={<Mail size={16} />}
                  required
                  disabled={isAnyLoading}
                  autoComplete="email"
                />

                <div className="auth-row">
                  <div className="auth-field">
                    <label htmlFor="su-password" className="auth-field__label">
                      {isBm ? 'Kata Laluan' : 'Password'}
                      <span className="auth-field__required" aria-hidden>*</span>
                    </label>
                    <div className="auth-field__wrap">
                      <span className="auth-field__icon" aria-hidden><Lock size={16} /></span>
                      <input
                        id="su-password"
                        type={showPassword ? 'text' : 'password'}
                        value={suForm.password}
                        onChange={e => setSuForm(f => ({ ...f, password: e.target.value }))}
                        placeholder="Min. 6 chars"
                        required
                        disabled={isAnyLoading}
                        autoComplete="new-password"
                        className="auth-field__input auth-field__input--password"
                      />
                      <button
                        type="button"
                        className="auth-field__eye"
                        onClick={() => setShowPassword(p => !p)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div className="auth-field">
                    <label htmlFor="su-confirm" className="auth-field__label">
                      {isBm ? 'Sahkan' : 'Confirm'}
                      <span className="auth-field__required" aria-hidden>*</span>
                    </label>
                    <div className="auth-field__wrap">
                      <span className="auth-field__icon" aria-hidden><Lock size={16} /></span>
                      <input
                        id="su-confirm"
                        type={showConfirmPassword ? 'text' : 'password'}
                        value={suForm.confirmPassword}
                        onChange={e => setSuForm(f => ({ ...f, confirmPassword: e.target.value }))}
                        placeholder="Re-enter"
                        required
                        disabled={isAnyLoading}
                        autoComplete="new-password"
                        className="auth-field__input auth-field__input--password"
                      />
                      <button
                        type="button"
                        className="auth-field__eye"
                        onClick={() => setShowConfirmPassword(p => !p)}
                        aria-label={showConfirmPassword ? 'Hide' : 'Show'}
                      >
                        {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="auth-section-heading">
                  <span className="auth-section-icon"><Phone size={13} /></span>
                  {isBm ? 'Profil Kecemasan' : 'Emergency Profile'}
                </div>

                <InputField
                  id="su-phone"
                  label={isBm ? 'Nombor Telefon' : 'Phone Number'}
                  type="tel"
                  value={suForm.phoneNumber}
                  onChange={v => setSuForm(f => ({ ...f, phoneNumber: v }))}
                  placeholder="+60 12-345 6789"
                  icon={<Phone size={16} />}
                  required
                  disabled={isAnyLoading}
                  autoComplete="tel"
                />

                <InputField
                  id="su-address"
                  label={isBm ? 'Alamat Rumah / Lokasi' : 'Home Address / Location'}
                  value={suForm.homeAddress}
                  onChange={v => setSuForm(f => ({ ...f, homeAddress: v }))}
                  placeholder="No. 12, Jalan Sultan Abdul Jalil, Ipoh"
                  icon={<MapPin size={16} />}
                  required
                  disabled={isAnyLoading}
                  autoComplete="street-address"
                />

                <div className="auth-field">
                  <span id="su-hazard" className="auth-field__label">
                    {isBm ? 'Kerentanan Utama Bencana' : 'Primary Hazard Vulnerability'}
                    <span className="auth-field__required" aria-hidden>*</span>
                  </span>
                  <div className="auth-hazard-grid" role="radiogroup" aria-labelledby="su-hazard">
                    {hazardOptions.map(opt => (
                      <label
                        key={opt.value}
                        className={`auth-hazard-card ${suForm.hazardVulnerability === opt.value ? 'auth-hazard-card--selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name="hazard"
                          value={opt.value}
                          checked={suForm.hazardVulnerability === opt.value}
                          onChange={() => setSuForm(f => ({ ...f, hazardVulnerability: opt.value }))}
                          disabled={isAnyLoading}
                          className="sr-only"
                        />
                        <span className="auth-hazard-card__emoji">{opt.emoji}</span>
                        <span className="auth-hazard-card__label">{opt.label}</span>
                        {suForm.hazardVulnerability === opt.value && (
                          <CheckCircle2 size={14} className="auth-hazard-card__check" strokeWidth={2.5} />
                        )}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="auth-field">
                  <label htmlFor="su-medical" className="auth-field__label">
                    <Heart size={14} className="auth-field__label-icon" />
                    {isBm ? 'Nota Kesihatan / Mobiliti' : 'Medical / Mobility Notes'}
                    <span className="auth-field__optional">
                      {isBm ? '(Pilihan)' : '(Optional)'}
                    </span>
                  </label>
                  <textarea
                    id="su-medical"
                    value={suForm.medicalNotes}
                    onChange={e => setSuForm(f => ({ ...f, medicalNotes: e.target.value }))}
                    placeholder={
                      isBm
                        ? 'cth. Pengguna kerusi roda, pesakit diabetes, memerlukan peti sejuk insulin...'
                        : 'e.g. Wheelchair user, diabetic, requires insulin refrigeration\u2026'
                    }
                    disabled={isAnyLoading}
                    rows={3}
                    className="auth-field__textarea"
                  />
                  <p className="auth-field__hint">
                    {isBm
                      ? 'Maklumat ini dikongsi dengan pasukan penyelamat hanya ketika kecemasan bencana.'
                      : 'This information is shared with rescue teams only during an emergency.'}
                  </p>
                </div>

                <button
                  id="btn-signup"
                  type="submit"
                  className="auth-submit"
                  disabled={isAnyLoading}
                >
                  {loading
                    ? <><Loader2 size={18} className="auth-submit__spinner" /> {isBm ? 'Mendaftar...' : 'Creating account\u2026'}</>
                    : <><span>{isBm ? 'Cipta Akaun' : 'Create Account'}</span><ArrowRight size={18} /></>
                  }
                </button>

                <div className="auth-divider">
                  <span>{isBm ? 'atau' : 'or'}</span>
                </div>

                <button
                  id="btn-google-signup"
                  type="button"
                  className="auth-google-btn"
                  onClick={handleGoogleSignIn}
                  disabled={isAnyLoading}
                >
                  {googleLoading ? (
                    <Loader2 size={18} className="auth-google-btn__spinner" />
                  ) : (
                    <GoogleIcon size={18} />
                  )}
                  <span>{isBm ? 'Teruskan dengan Google' : 'Continue with Google'}</span>
                </button>

                {renderEmergencyGuestBlock('signup')}

                <p className="auth-footer-note">
                  {isBm ? 'Sudah mempunyai akaun?' : 'Already have an account?'}{' '}
                  <button type="button" className="auth-link" onClick={() => switchMode('signin')}>
                    {isBm ? 'Log masuk →' : 'Sign in →'}
                  </button>
                </p>
              </form>
            )}

            {/* Privacy Note */}
            <p className="auth-brand-note">
              <Shield size={13} className="auth-brand-note__icon" />
              <span>
                {isBm
                  ? 'Data anda dilindungi dan hanya digunakan untuk penyelarasan bantuan bencana.'
                  : 'Your data is protected and only used for disaster response coordination.'}
              </span>
            </p>
          </div>

          {/* Mobile subtle footer attribution below card */}
          <p className="auth-mobile-attribution">
            Perak Sejahtera • NADMA • METMalaysia • DOE APIMS
          </p>
        </section>
      </main>
    </div>
  );
};

export default Auth;
