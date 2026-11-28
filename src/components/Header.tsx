import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { Logo } from './Logo';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { AvatarDisplay } from './PresetAvatars';

export const Header: React.FC = () => {
  const {
    language,
    setLanguage,
    soundEnabled,
    toggleSound,
    t,
    avatarUrl,
    displayName,
    setActiveTab
  } = useApp();
  const { isGuest } = useAuth();

  return (
    <header className="top-bar">
      <div className="top-bar__brand">
        <Logo size={28} variant="header" />
        <div key={language} className="cross-fade-text">
          <div className="top-bar__title">{t.appTitle}</div>
          <div className="top-bar__subtitle">{t.appSubtitle}</div>
        </div>
      </div>

      <div className="top-bar__actions">
        <button
          type="button"
          className="header-icon-btn"
          onClick={toggleSound}
          title={soundEnabled ? t.soundOn : t.soundOff}
          aria-label={soundEnabled ? t.soundOn : t.soundOff}
        >
          {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} color="var(--text-muted)" />}
        </button>

        <div className="lang-toggle" role="group" aria-label="Language Switcher">
          <button
            type="button"
            className={`lang-btn ${language === 'en' ? 'active' : ''}`}
            onClick={() => setLanguage('en')}
          >
            EN
          </button>
          <button
            type="button"
            className={`lang-btn ${language === 'bm' ? 'active' : ''}`}
            onClick={() => setLanguage('bm')}
          >
            BM
          </button>
        </div>

        <button
          type="button"
          className="top-bar-avatar-btn"
          onClick={() => setActiveTab('settings')}
          title={t.settingsTitle}
          aria-label={t.settingsTitle}
        >
          <AvatarDisplay
            avatarUrl={avatarUrl}
            name={isGuest && (!displayName || displayName === 'Guest User' || displayName === 'Pengguna Tetamu') ? 'TG' : displayName}
            size={32}
          />
        </button>
      </div>
    </header>
  );
};
