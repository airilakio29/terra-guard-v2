import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  Send, 
  Volume2, 
  VolumeX, 
  ShieldCheck, 
  Bot, 
  User, 
  Sparkles,
  PhoneCall,
  RotateCcw,
  Package,
  Car,
  Zap,
  MapPin,
  AlertTriangle,
  AlertCircle,
  ShieldAlert,
  FastForward
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { INITIAL_FOLLOW_UP_CHIPS } from '../data/triageProtocols';
import type { ChatActionPill, ChatFollowUp } from '../types';

export const AssistantScreen: React.FC = () => {
  const { 
    language,
    messages, 
    isAiThinking,
    thinkingStatusText,
    skipStreaming,
    activeFollowUpChips,
    sendChatMessage, 
    setActiveTab,
    isSpeaking, 
    speakText, 
    stopSpeaking, 
    t 
  } = useApp();

  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const bm = language === 'bm';

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isAiThinking]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isAiThinking) return;
    sendChatMessage(input);
    setInput('');
  };

  const handleToggleSpeech = (msgText: string) => {
    if (isSpeaking) {
      stopSpeaking();
    } else {
      speakText(msgText);
    }
  };

  // Filter out follow-up chips that the user has already asked to prevent repetitive chips
  const availableChips = useMemo(() => {
    const userAskedTexts = new Set(
      messages
        .filter(m => m.sender === 'user')
        .map(m => m.text.toLowerCase().trim())
    );

    const pool: ChatFollowUp[] = (activeFollowUpChips && activeFollowUpChips.length > 0)
      ? activeFollowUpChips
      : (INITIAL_FOLLOW_UP_CHIPS[language] || INITIAL_FOLLOW_UP_CHIPS.en);

    const filtered = pool.filter(
      c => !userAskedTexts.has(c.prompt.toLowerCase().trim()) && !userAskedTexts.has(c.label.toLowerCase().trim())
    );

    if (filtered.length > 0) return filtered;

    // Fallback to fresh initial chips if all current ones were asked
    return (INITIAL_FOLLOW_UP_CHIPS[language] || INITIAL_FOLLOW_UP_CHIPS.en).filter(
      c => !userAskedTexts.has(c.prompt.toLowerCase().trim())
    );
  }, [messages, activeFollowUpChips, language]);

  const getChipIcon = (chipId: string) => {
    const id = chipId.toLowerCase();
    if (id.includes('power')) return Zap;
    if (id.includes('wet') || id.includes('inside') || id.includes('step')) return AlertTriangle;
    if (id.includes('drive') || id.includes('road')) return Car;
    if (id.includes('stalled')) return AlertCircle;
    if (id.includes('pack') || id.includes('doc') || id.includes('med')) return Package;
    if (id.includes('shelter') || id.includes('route')) return MapPin;
    if (id.includes('tnb') || id.includes('bomba')) return PhoneCall;
    if (id.includes('sos')) return ShieldAlert;
    return Sparkles;
  };

  const renderInlineFormatted = (raw: string): React.ReactNode => {
    const normalized = raw.replace(/::+/g, ':');
    const tokens = normalized.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return tokens.map((token, idx) => {
      if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
        return <strong key={idx}>{token.slice(2, -2)}</strong>;
      }
      if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
        return <em key={idx}>{token.slice(1, -1)}</em>;
      }
      return <React.Fragment key={idx}>{token}</React.Fragment>;
    });
  };

  const renderBubbleBody = (text: string, isUser: boolean, isStreaming?: boolean) => {
    if (isUser) {
      return <span>{text}</span>;
    }

    const sanitizedText = text.replace(/::+/g, ':');
    const paragraphs = sanitizedText.split(/\n\n+/);
    return (
      <div className="chat-humane-content">
        {paragraphs.map((para, pIdx) => {
          const trimmed = para.trim();
          if (!trimmed) return null;

          const lines = trimmed.split('\n');
          const isBulletGroup = lines.every(l => l.trim().startsWith('•') || l.trim().startsWith('-'));

          if (isBulletGroup) {
            return (
              <ul key={pIdx} className="chat-humane-bullets">
                {lines.map((line, lIdx) => {
                  const cleaned = line.replace(/^[•-]\s*/, '').trim();
                  const boldMatch = cleaned.match(/^\*\*([^*]+)\*\*:?\s*(.*)$/);
                  if (boldMatch) {
                    const leadTitle = boldMatch[1].replace(/:+$/, '').trim();
                    const detailBody = boldMatch[2].replace(/^:+\s*/, '').trim();
                    return (
                      <li key={lIdx} className="chat-humane-bullet-item">
                        <span className="chat-bullet-lead">{leadTitle}:</span>{' '}
                        <span className="chat-bullet-text">{renderInlineFormatted(detailBody)}</span>
                      </li>
                    );
                  }
                  return (
                    <li key={lIdx} className="chat-humane-bullet-item">
                      <span className="chat-bullet-text">{renderInlineFormatted(cleaned)}</span>
                    </li>
                  );
                })}
              </ul>
            );
          }

          const isCheckInQuestion = (trimmed.endsWith('?') || trimmed.includes('?')) && pIdx === paragraphs.length - 1 && paragraphs.length > 1;

          return (
            <p 
              key={pIdx} 
              className={`chat-humane-para ${isCheckInQuestion ? 'chat-humane-checkin' : ''}`}
            >
              {renderInlineFormatted(trimmed)}
            </p>
          );
        })}

        {isStreaming && (
          <div className="chat-streaming-row">
            <span className="streaming-cursor" />
            <button
              type="button"
              className="chat-skip-chip"
              onClick={(e) => {
                e.stopPropagation();
                skipStreaming();
              }}
              title={bm ? 'Langkau kesan menaip' : 'Skip typing effect'}
            >
              <FastForward size={11} />
              <span>{bm ? 'Langkau' : 'Skip'}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="screen-scroll-container assistant-container">
      {/* Official Guidelines Header Banner */}
      <div className="assistant-disclaimer">
        <ShieldCheck size={16} />
        <span>{t.verifiedCivilDefence}</span>
      </div>

      {/* Messages Feed */}
      <div className="chat-message-list">
        {messages.map((m) => {
          const isUser = m.sender === 'user';
          return (
            <div 
              key={m.id} 
              className={`chat-bubble ${isUser ? 'chat-bubble--user' : 'chat-bubble--assistant chat-bubble--reveal'}`}
              onClick={() => {
                if (m.isStreaming) skipStreaming();
              }}
            >
              <div className="chat-bubble__meta">
                {isUser ? <User size={12} /> : <Bot size={12} />}
                <span>{isUser ? (bm ? 'Anda' : 'You') : 'Terra Guard AI'}</span>
                <span>• {m.timestamp}</span>
                {!isUser && m.source && (
                  <span className="chat-source-pill">
                    <Sparkles size={10} />
                    {m.source === 'gemini'
                      ? 'Gemini AI'
                      : (bm ? 'Protokol Sah' : 'Verified SOP')}
                  </span>
                )}
              </div>

              {/* Humane Conversational Content */}
              <div className="chat-bubble__text">
                {renderBubbleBody(m.text, isUser, m.isStreaming)}
              </div>

              {/* Actionable In-Chat Quick Action Pills */}
              {!isUser && !m.isStreaming && m.actionPills && m.actionPills.length > 0 && (
                <div className="chat-action-pills-row" role="group" aria-label="Interactive Quick Actions">
                  {m.actionPills.map((pill: ChatActionPill, pIdx: number) => {
                    const cleanLabel = pill.label.replace(/^[📍🆘📞]\s*/, '').trim();
                    if (pill.type === 'map') {
                      return (
                        <button
                          key={pIdx}
                          type="button"
                          className="chat-action-pill chat-action-pill--map"
                          onClick={() => setActiveTab('map')}
                        >
                          <MapPin size={12} className="chat-action-pill__icon" />
                          <span>{cleanLabel}</span>
                        </button>
                      );
                    }
                    if (pill.type === 'sos') {
                      return (
                        <button
                          key={pIdx}
                          type="button"
                          className="chat-action-pill chat-action-pill--sos"
                          onClick={() => setActiveTab('sos')}
                        >
                          <ShieldAlert size={12} className="chat-action-pill__icon" />
                          <span>{cleanLabel}</span>
                        </button>
                      );
                    }
                    if (pill.type === 'call') {
                      return (
                        <a
                          key={pIdx}
                          href={`tel:${pill.payload || '999'}`}
                          className="chat-action-pill chat-action-pill--call"
                        >
                          <PhoneCall size={12} className="chat-action-pill__icon" />
                          <span>{cleanLabel}</span>
                        </a>
                      );
                    }
                    return null;
                  })}
                </div>
              )}

              {/* Minimal Authority Attribution & Audio Read Aloud */}
              {!isUser && !m.isStreaming && (
                <div className="chat-bubble__footer">
                  <div className="chat-authority-tag">
                    <ShieldCheck size={12} />
                    <span>
                      {m.authority || (bm ? 'Garis Panduan Sah Pertahanan Awam' : 'Verified Civil Defence Guidance')}
                    </span>
                  </div>

                  <div className="chat-footer-actions">
                    <button
                      type="button"
                      className={`chat-audio-btn ${isSpeaking ? 'speaking' : ''}`}
                      onClick={() => handleToggleSpeech(m.text)}
                      title={isSpeaking ? t.stopAudio : t.readAloud}
                    >
                      {isSpeaking ? (
                        <>
                          <VolumeX size={12} />
                          <span>{t.stopAudio}</span>
                        </>
                      ) : (
                        <>
                          <Volume2 size={12} />
                          <span>{t.readAloud}</span>
                        </>
                      )}
                    </button>

                    {m.canRetry && m.retryPrompt && (
                      <button
                        type="button"
                        className="chat-retry-btn"
                        onClick={() => m.retryPrompt && sendChatMessage(m.retryPrompt)}
                      >
                        <RotateCcw size={11} />
                        <span>{bm ? 'Cuba Semula' : 'Retry'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Thinking Indicator */}
        {isAiThinking && (
          <div className="chat-bubble chat-bubble--assistant chat-bubble--thinking">
            <div className="typing-status-indicator">
              <div className="typing-dots-container">
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </div>
              <span className="typing-status-text">
                {thinkingStatusText || (bm ? 'Menyemak amaran & protokol keselamatan...' : 'Checking safety protocols...')}
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Dynamic Context-Aware Follow-Up Chips */}
      {availableChips.length > 0 && (
        <div className="triage-quick-strip" role="group" aria-label="Quick Safety Prompts">
          {availableChips.map((chip) => {
            const IconComp = getChipIcon(chip.id);
            return (
              <button
                key={chip.id}
                type="button"
                className="triage-quick-btn"
                onClick={() => sendChatMessage(chip.prompt)}
                disabled={isAiThinking}
              >
                <IconComp size={13} />
                <span>{chip.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Sleek Pill-Shaped Input Bar Pinned Cleanly Above Bottom Nav */}
      <form onSubmit={handleSubmit} className="chat-input-bar">
        <input
          type="text"
          className="chat-input"
          placeholder={t.askInputPlaceholder}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button 
          type="submit" 
          className="chat-send-btn"
          disabled={!input.trim() || isAiThinking}
          title={t.send}
          aria-label={t.send}
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  );
};
