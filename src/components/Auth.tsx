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

const TopoContourSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 900 900"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <g fill="none" stroke="currentColor" strokeWidth="1.2">
      <path d="M-60 120 C 140 40, 320 200, 560 110 C 740 40, 860 160, 980 90" />
      <path d="M-40 240 C 170 150, 360 310, 610 215 C 770 150, 880 260, 990 195" />
      <path d="M-50 380 C 160 295, 390 435, 640 345 C 800 285, 890 385, 990 330" />
      <path d="M-70 530 C 180 450, 410 580, 660 490 C 820 430, 900 525, 990 470" />
      <path d="M-50 680 C 190 610, 430 735, 690 650 C 830 600, 900 680, 990 630" />
      <path d="M-30 820 C 210 760, 460 855, 720 790 C 850 755, 910 815, 990 775" />
      <ellipse cx="180" cy="210" rx="140" ry="74" />
      <ellipse cx="180" cy="210" rx="82" ry="42" />
      <ellipse cx="710" cy="690" rx="165" ry="86" />
      <ellipse cx="710" cy="690" rx="95" ry="48" />
    </g>
  </svg>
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

  // Sign-in form state
  const [siForm, setSiForm] = useState<SignInFormData>({ email: '', password: '' });

  // Sign-up form state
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

  // ── Google Sign In ─────────────────────────────────────────────────────────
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

  // ── Forgot Password ────────────────────────────────────────────────────────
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

  // ── Sign In ────────────────────────────────────────────────────────────────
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

  // ── Sign Up ────────────────────────────────────────────────────────────────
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
      icon: <CloudRain size={18} />,
      title: isBm ? 'Pemantauan Cuaca Langsung & IPU JAS APIMS' : 'Live Weather & DOE APIMS IPU Monitoring',
      desc: isBm
        ? 'Amaran hujan lebat dan kualiti udara rasmi seluruh Perak.'
        : 'Real-time rainfall, flood severity, and official Malaysian air quality telemetry.',
    },
    {
      icon: <Radar size={18} />,
      title: isBm ? 'Radar Pusat Pemindahan (PPS) Berpandukan GPS' : 'GPS-Guided Safe Shelter (PPS) Radar',
      desc: isBm
        ? 'Laluan berjalan kaki OSRM tepat ke PPS terdekat dengan status kapasiti.'
        : 'Exact road-routed walking ETA and live capacity for verified relief centers.',
    },
    {
      icon: <ShieldAlert size={18} />,
      title: isBm ? 'Safety AI Dwibahasa 24/7 & SOS 1-Ketik MERS-999' : '24/7 Bilingual Safety AI & 1-Tap MERS-999 SOS',
      desc: isBm
        ? 'Bantuan kecemasan pantas dalam Bahasa Melayu, Inggeris, dan Manglish.'
        : 'Instant disaster triage in EN & BM with GPS coordinate lock for rescue teams.',
    },
  ];

  const isAnyLoading = loading || googleLoading;

  const renderLangSwitcher = (variant: 'dark' | 'compact') => (
    <div
      className={`auth-lang-switch auth-lang-switch--${variant}`}
      role="group"
      aria-label="Language"
    >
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
  );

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
          ? 'Tiada akaun diperlukan — akses segera ke amaran langsung, PPS & SOS'
          : 'No account needed — instant access to live alerts, shelters & SOS'}
      </p>
    </div>
  );

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="auth-page">
      {/* ─── DESKTOP LEFT SHOWCASE PANEL (Obsidian + Topographic Contours) ──── */}
      <aside className="auth-showcase" aria-label="Terra Guard overview">
        <div className="auth-perak-hairline" aria-hidden="true" />
        <TopoContourSvg className="auth-topo-svg" />
        <div className="auth-showcase__aura" aria-hidden="true" />

        <div className="auth-showcase__top">
          <div className="auth-showcase__network-pill">
            <span className="auth-showcase__live-dot" />
            <span>{isBm ? 'Rangkaian Keselamatan Awam Perak' : 'Perak Civic Safety Network'}</span>
          </div>
          {renderLangSwitcher('dark')}
        </div>

        <div className="auth-showcase__body">
          <div className="auth-showcase__brand">
            <div className="auth-showcase__shield-halo">
              <Logo size={76} variant="badge" language={language} />
            </div>
            <div>
              <h1 className="auth-showcase__title">Terra Guard</h1>
              <p className="auth-showcase__kicker">PERAK CITIZEN DISASTER COMPANION</p>
            </div>
          </div>

          <p className="auth-showcase__lead">
            {isBm
              ? 'Kepintaran banjir, jerebu & pusat pemindahan masa nyata untuk rakyat Perak.'
              : 'Real-time flood, haze & shelter intelligence for Perak.'}
          </p>

          <div className="auth-showcase__features">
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
        </div>

        <div className="auth-showcase__footer">
          <Shield size={14} />
          <span>Perak Sejahtera • NADMA / METMalaysia / DOE APIMS</span>
        </div>
      </aside>

      {/* ─── MOBILE OBSIDIAN TOP HERO BANNER (< 1024px) ─────────────────────── */}
      <header className="auth-mobile-hero">
        <div className="auth-perak-hairline" aria-hidden="true" />
        <TopoContourSvg className="auth-topo-svg auth-topo-svg--mobile" />
        <div className="auth-mobile-hero__aura" aria-hidden="true" />

        <div className="auth-mobile-hero__bar">
          <span className="auth-mobile-hero__pill">
            <span className="auth-showcase__live-dot" />
            <span>Perak Sejahtera</span>
          </span>
          {renderLangSwitcher('compact')}
        </div>

        <div className="auth-mobile-hero__center">
          <div className="auth-mobile-hero__badge">
            <Logo size={54} variant="badge" language={language} />
          </div>
          <div className="auth-mobile-hero__brand-text">
            <h1 className="auth-mobile-hero__title">Terra Guard</h1>
            <p className="auth-mobile-hero__subtitle">
              {isBm ? 'Teman Keselamatan Bencana Rakyat Perak' : 'Perak Citizen Disaster Companion'}
            </p>
          </div>
        </div>
      </header>

      {/* ─── RIGHT AUTH PANEL (Desktop) / ROUNDED WHITE SHEET (Mobile) ──────── */}
      <main className="auth-panel">
        <div className="auth-card">
          {/* Desktop crisp card header (always high-contrast obsidian ink) */}
          <div className="auth-card__header">
            <div className="auth-card__brand-row">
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
          </div>

          {/* Unified Segmented Mode Toggle (Royal Gold Active) */}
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

          {/* Error banner */}
          {error && (
            <div className="auth-alert auth-alert--error" role="alert" aria-live="assertive">
              <AlertTriangle size={16} strokeWidth={2.5} />
              <span>{error}</span>
            </div>
          )}

          {/* Success banner */}
          {success && (
            <div className="auth-alert auth-alert--success" role="alert" aria-live="polite">
              <CheckCircle2 size={16} strokeWidth={2.5} />
              <span>{success}</span>
            </div>
          )}

          {/* ── SIGN IN FORM ──────────────────────────────────────────────── */}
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

          {/* ── SIGN UP FORM ──────────────────────────────────────────────── */}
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
                  : <><span>{isBm ? 'Cipta Akaun Saya' : 'Create Account'}</span><ArrowRight size={18} /></>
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

          {/* Privacy Footer */}
          <p className="auth-brand-note">
            <Shield size={13} className="auth-brand-note__icon" />
            <span>
              {isBm
                ? 'Data anda dilindungi dan hanya digunakan untuk penyelarasan bantuan bencana.'
                : 'Your data is protected and only used for disaster response coordination.'}
            </span>
          </p>
        </div>
      </main>
    </div>
  );
};

export default Auth;
