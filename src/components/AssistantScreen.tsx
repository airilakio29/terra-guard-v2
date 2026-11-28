import React, { useState, useRef, useEffect } from 'react';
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
  MapPin
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const AssistantScreen: React.FC = () => {
  const { 
    language,
    messages, 
    isAiThinking,
    sendChatMessage, 
    askAssistantDirectly,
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

  const handleToggleSpeech = (msgText: string, verificationSummary?: string, steps?: string[]) => {
    if (isSpeaking) {
      stopSpeaking();
    } else {
      const parts = [msgText, verificationSummary, ...(steps ?? [])].filter(Boolean);
      speakText(parts.join('. '));
    }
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
            >
              <div className="chat-bubble__meta">
                {isUser ? <User size={12} /> : <Bot size={12} />}
                <span>{isUser ? (bm ? 'Anda' : 'You') : 'Terra Guard AI'}</span>
                <span>• {m.timestamp}</span>
                {!isUser && m.source && (
                  <span className="chat-source-pill">
                    <Sparkles size={10} />
                    {m.source === 'gemini'
                      ? (bm ? 'Gemini AI' : 'Gemini AI')
                      : (bm ? 'Protokol NADMA' : 'NADMA Protocol')}
                  </span>
                )}
              </div>

              <div className="chat-bubble__text" style={{ fontWeight: isUser ? 500 : 600 }}>
                {m.text}
                {m.isStreaming && <span className="streaming-cursor" />}
              </div>

              {/* Verified Civil Defence / Telemetry Summary Box (No nested border) */}
              {!isUser && (m.verificationSummary || (m.sourcesChecked && m.sourcesChecked.length > 0)) && (
                <div className="chat-verification-box">
                  <div className="chat-verification-box__title">
                    <ShieldCheck size={14} />
                    <span>
                      {bm
                        ? 'Pengesahan Protokol Rasmi:'
                        : 'Official Protocol Verification:'}
                    </span>
                  </div>
                  {m.verificationSummary && (
                    <div style={{ lineHeight: 1.45 }}>{m.verificationSummary}</div>
                  )}
                </div>
              )}

              {/* Numbered Steps */}
              {m.steps && (
                <div className="chat-steps-list">
                  {m.steps.map((step, idx) => (
                    <div key={idx} className="chat-step-item">
                      {step}
                    </div>
                  ))}
                </div>
              )}

              {/* Verified Emergency Hotlines Direct Dial Strip */}
              {!isUser && m.hotlines && m.hotlines.length > 0 && (
                <div className="chat-hotlines-box">
                  <div className="chat-hotlines-title">
                    <PhoneCall size={12} />
                    <span>
                      {bm
                        ? 'Talian Kecemasan Terus (24 Jam):'
                        : 'Emergency Direct Dial (24/7):'}
                    </span>
                  </div>
                  <div className="chat-hotlines-grid">
                    {m.hotlines.map((h, hIdx) => (
                      <a 
                        key={hIdx}
                        href={`tel:${h.number}`}
                        className="chat-hotline-pill tabular-mono"
                        title={bm ? h.purposeBm : h.purposeEn}
                      >
                        <span className="chat-hotline-number">{h.name}: {h.number}</span>
                        <span style={{ fontSize: '10px', opacity: 0.85, fontWeight: 500 }}>
                          {bm ? h.purposeBm : h.purposeEn}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Bubble Footer: Read Aloud Icon Button & Retry */}
              {!isUser && !m.isStreaming && (
                <div className="chat-bubble__footer">
                  <button
                    type="button"
                    className={`chat-audio-btn ${isSpeaking ? 'speaking' : ''}`}
                    onClick={() => handleToggleSpeech(m.text, m.verificationSummary, m.steps)}
                  >
                    {isSpeaking ? (
                      <>
                        <VolumeX size={13} />
                        <span>{t.stopAudio}</span>
                      </>
                    ) : (
                      <>
                        <Volume2 size={13} />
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
                      <RotateCcw size={12} />
                      <span>{bm ? 'Cuba Semula' : 'Retry'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Typing Indicator */}
        {isAiThinking && (
          <div className="chat-bubble chat-bubble--assistant" style={{ padding: '10px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div className="typing-dots-container">
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </div>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {bm
                  ? 'Menyemak panduan keselamatan...'
                  : 'Checking safety protocols...'}
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Single Deduplicated Horizontal Scrollable Row of Suggestion Chips Above Input Bar */}
      <div className="triage-quick-strip" role="group" aria-label="Quick Safety Prompts">
        <button
          type="button"
          className="triage-quick-btn"
          onClick={() => askAssistantDirectly('pack')}
          disabled={isAiThinking}
        >
          <Package size={13} />
          <span>{bm ? 'Apa patut dikemas?' : 'What to pack?'}</span>
        </button>

        <button
          type="button"
          className="triage-quick-btn"
          onClick={() => askAssistantDirectly('drive')}
          disabled={isAiThinking}
        >
          <Car size={13} />
          <span>{bm ? 'Boleh pandu?' : 'Can I drive?'}</span>
        </button>

        <button
          type="button"
          className="triage-quick-btn"
          onClick={() => askAssistantDirectly('power')}
          disabled={isAiThinking}
        >
          <Zap size={13} />
          <span>{bm ? 'Tutup suis utama?' : 'Shut off breaker?'}</span>
        </button>

        <button
          type="button"
          className="triage-quick-btn"
          onClick={() => askAssistantDirectly('trapped')}
          disabled={isAiThinking}
        >
          <MapPin size={13} />
          <span>{bm ? 'PPS terdekat?' : 'Nearest shelter?'}</span>
        </button>
      </div>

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
