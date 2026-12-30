import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  ApiRequestError,
  adminSwitchModel,
  deleteAllMyMemories,
  deleteAllMySessions,
  deleteMyMemory,
  deleteMySession,
  fetchModels,
  fetchMyMemories,
  fetchMySessions,
  fetchSessionMessages,
  streamChatMessage,
} from '../api/client';
import type { User } from '../types/auth';
import type { ChatMessage, ChatSession, MemoryItem } from '../types/chat';
import type { ModelCatalog } from '../types/models';
import { MessageContent } from './MessageContent';
import { ModelSelector } from './ModelSelector';

interface ChatWorkspaceProps {
  user: User;
  onLogout: () => Promise<void>;
  onSessionExpired: () => void;
  onOpenAdmin?: () => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  profile: 'Profil',
  work: 'İş & Teknik',
  preference: 'Tercih',
  goal: 'Hedef',
  general: 'Genel',
};

const STARTER_PROMPTS = [
  {
    title: 'Kişisel Hafızayı Test Et',
    desc: 'Kendini tanıt; arka planda şifreli hafızaya kaydedilsin.',
    prompt: 'Merhaba! Ben Go ve TypeScript ile güvenli sistemler geliştiriyorum, filtre kahve severim. Bana kısaca merhaba de.',
  },
  {
    title: 'Hafıza Hatırlama (pgvector)',
    desc: 'Sistemin senin hakkında öğrendiği bilgileri sorgula.',
    prompt: 'Şu ana kadar benim hakkımda hangi bilgileri hatırlıyorsun? Maddeler halinde özetle.',
  },
  {
    title: 'Mimari & Güvenlik Analizi',
    desc: 'Sıfır-dış-ağ mikroservis güvenliği üzerine teknik soru sor.',
    prompt: 'Go ile yazılmış bir mikroserviste bellek ve ağ güvenliğini sertleştirmek için en kritik 4 adımı örneklerle açıkla.',
  },
];

function formatRelativeDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = Date.now();
  const diffMin = Math.floor((now - d.getTime()) / 60000);
  if (diffMin < 1) return 'az önce';
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} sa önce`;
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' });
}

export function ChatWorkspace({ user, onLogout, onSessionExpired, onOpenAdmin }: ChatWorkspaceProps) {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [memoryDrawerOpen, setMemoryDrawerOpen] = useState(() => window.innerWidth > 1120);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastMemoriesUsed, setLastMemoriesUsed] = useState<number | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<number | null>(null);
  const [modelCatalog, setModelCatalog] = useState<ModelCatalog | null>(null);

  const isSwitchingModel =
    modelCatalog?.engine_state === 'switching' || modelCatalog?.engine_state === 'starting';

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const extractTimerRef = useRef<number | null>(null);

  const handleApiError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiRequestError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : fallback);
    },
    [onSessionExpired],
  );

  const loadSessions = useCallback(async () => {
    try {
      const list = await fetchMySessions(50);
      setSessions(list);
    } catch (err) {
      handleApiError(err, 'Sohbet oturumları yüklenemedi.');
    }
  }, [handleApiError]);

  const loadMemories = useCallback(async () => {
    try {
      const list = await fetchMyMemories(100);
      setMemories(list);
    } catch (err) {
      handleApiError(err, 'Kişisel hafıza kayıtları yüklenemedi.');
    }
  }, [handleApiError]);

  const loadModels = useCallback(async () => {
    try {
      const cat = await fetchModels();
      setModelCatalog(cat);
    } catch {
      // Model catalog endpoint optional if engine is restarting
    }
  }, []);

  useEffect(() => {
    void loadSessions();
    void loadMemories();
    void loadModels();
    return () => {
      abortRef.current?.abort();
      if (extractTimerRef.current !== null) {
        window.clearTimeout(extractTimerRef.current);
      }
    };
  }, [loadSessions, loadMemories, loadModels]);

  // Poll engine model status while a model swap is in progress so loading banner clears automatically.
  useEffect(() => {
    if (!isSwitchingModel) return;
    const id = window.setInterval(() => {
      void loadModels();
    }, 1200);
    return () => window.clearInterval(id);
  }, [isSwitchingModel, loadModels]);

  const handleSelectModel = async (filename: string) => {
    if (streaming) {
      abortRef.current?.abort();
    }
    setError(null);
    setModelCatalog((prev) =>
      prev
        ? {
            ...prev,
            engine_state: 'switching',
            target_model: filename,
          }
        : prev,
    );
    try {
      await adminSwitchModel(filename);
      void loadModels();
    } catch (err) {
      handleApiError(err, 'Model değiştirme isteği başlatılamadı.');
      void loadModels();
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: streaming ? 'auto' : 'smooth' });
  }, [messages, streaming]);

  const selectSession = async (sessionId: string) => {
    if (streaming) return;
    setError(null);
    setActiveSessionId(sessionId);
    setMobileSidebarOpen(false);
    setLoadingMessages(true);
    try {
      const history = await fetchSessionMessages(sessionId, 200);
      setMessages(history);
      setLastMemoriesUsed(null);
    } catch (err) {
      handleApiError(err, 'Oturum mesajları yüklenemedi.');
    } finally {
      setLoadingMessages(false);
    }
  };

  const startNewChat = () => {
    if (streaming) {
      abortRef.current?.abort();
    }
    setActiveSessionId(null);
    setMessages([]);
    setLastMemoriesUsed(null);
    setError(null);
    setMobileSidebarOpen(false);
    textareaRef.current?.focus();
  };

  const handleDeleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteMySession(sessionId);
      setSessions((prev) => prev.filter((s) => s.session_id !== sessionId));
      if (activeSessionId === sessionId) {
        setActiveSessionId(null);
        setMessages([]);
      }
    } catch (err) {
      handleApiError(err, 'Oturum silinemedi.');
    }
  };

  const handleClearAllSessions = async () => {
    if (sessions.length === 0) return;
    if (!window.confirm('Tüm şifreli sohbet geçmişinizi kalıcı olarak silmek istediğinize emin misiniz?')) {
      return;
    }
    try {
      await deleteAllMySessions();
      setSessions([]);
      setActiveSessionId(null);
      setMessages([]);
    } catch (err) {
      handleApiError(err, 'Sohbet geçmişi temizlenemedi.');
    }
  };

  const handleDeleteMemory = async (memoryId: number) => {
    try {
      await deleteMyMemory(memoryId);
      setMemories((prev) => prev.filter((m) => m.id !== memoryId));
    } catch (err) {
      handleApiError(err, 'Hafıza kaydı silinemedi.');
    }
  };

  const handleClearAllMemories = async () => {
    if (memories.length === 0) return;
    if (!window.confirm('Sistemin hakkınızda öğrendiği tüm kalıcı hafıza kayıtlarını silmek istiyor musunuz?')) {
      return;
    }
    try {
      await deleteAllMyMemories();
      setMemories([]);
    } catch (err) {
      handleApiError(err, 'Hafıza kayıtları silinemedi.');
    }
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || streaming || isSwitchingModel) return;

    setError(null);
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    const nowIso = new Date().toISOString();
    const tempUserId = -Date.now();
    const tempAssistantId = tempUserId - 1;
    const currentSid = activeSessionId ?? '';

    const userMsg: ChatMessage = {
      id: tempUserId,
      session_id: currentSid,
      user_id: user.id,
      role: 'user',
      content: text,
      created_at: nowIso,
    };
    const assistantMsg: ChatMessage = {
      id: tempAssistantId,
      session_id: currentSid,
      user_id: user.id,
      role: 'assistant',
      content: '',
      created_at: nowIso,
      streaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamChatMessage({
        sessionId: activeSessionId ?? undefined,
        message: text,
        signal: controller.signal,
        onMeta: (meta) => {
          if (meta.session_id) {
            setActiveSessionId(meta.session_id);
            setSessions((prev) => {
              const exists = prev.some((s) => s.session_id === meta.session_id);
              if (exists) {
                return prev.map((s) =>
                  s.session_id === meta.session_id ? { ...s, updated_at: new Date().toISOString() } : s,
                );
              }
              const title = text.length > 56 ? `${text.slice(0, 56)}...` : text;
              return [
                {
                  session_id: meta.session_id,
                  user_id: user.id,
                  title,
                  created_at: nowIso,
                  updated_at: nowIso,
                },
                ...prev,
              ];
            });
          }
          if (typeof meta.memories_used === 'number') {
            setLastMemoriesUsed(meta.memories_used);
          }
        },
        onDelta: (delta) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAssistantId ? { ...m, content: m.content + delta } : m)),
          );
        },
        onDone: (done) => {
          if (typeof done.memories_used === 'number') {
            setLastMemoriesUsed(done.memories_used);
          }
          void loadSessions();
          // Background fact extraction takes ~2-3.5s on safeLLMMemoryDatabase; refresh automatically!
          if (extractTimerRef.current !== null) {
            window.clearTimeout(extractTimerRef.current);
          }
          extractTimerRef.current = window.setTimeout(() => {
            void loadMemories();
          }, 3600);
        },
      });
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        // User intentionally stopped generation
      } else {
        handleApiError(err, 'Sohbet yanıtı alınırken bir hata oluştu.');
        // Remove empty assistant placeholder if stream failed before any token arrived
        setMessages((prev) =>
          prev.filter((m) => !(m.id === tempAssistantId && m.content.trim() === '')),
        );
      }
    } finally {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempAssistantId ? { ...m, streaming: false } : m)),
      );
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const handleTextareaChange = (val: string) => {
    setInput(val);
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
    }
  };

  const copyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedMsgId(msg.id);
      window.setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const activeSession = sessions.find((s) => s.session_id === activeSessionId);
  const avatarInitial = (user.display_name || user.username || 'U').trim().charAt(0).toUpperCase();

  return (
    <div className="workspace-shell">
      {/* 1. Sol Panel: Şifreli Oturum Listesi */}
      <aside className={`sidebar-left${mobileSidebarOpen ? '' : ' hidden-mobile'}`}>
        <div className="sidebar-brand-header">
          <div className="sidebar-brand-left">
            <div className="mini-shield" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="M9 12l2 2 4-4" />
              </svg>
            </div>
            <span className="sidebar-brand-title">
              Safe<span>LLM</span>
            </span>
          </div>

          {user.role === 'admin' && onOpenAdmin && (
            <button type="button" className="drawer-toggle-btn" onClick={onOpenAdmin} title="Yönetici Paneli">
              Admin
            </button>
          )}
        </div>

        <div className="sidebar-new-wrap">
          <button type="button" className="new-chat-btn" onClick={startNewChat}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Yeni Şifreli Sohbet
          </button>
        </div>

        <div className="sidebar-section-label">
          <span>Oturumlarım ({sessions.length})</span>
          {sessions.length > 0 && (
            <button type="button" className="clear-link-btn" onClick={handleClearAllSessions}>
              Tümünü Sil
            </button>
          )}
        </div>

        <div className="session-list">
          {sessions.length === 0 ? (
            <div className="session-empty">
              Henüz kayıtlı sohbet oturumunuz yok. Yeni bir mesaj gönderdiğinizde AES-256-GCM ile şifrelenerek burada listelenir.
            </div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.session_id}
                role="button"
                tabIndex={0}
                className={`session-item${s.session_id === activeSessionId ? ' active' : ''}`}
                onClick={() => void selectSession(s.session_id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') void selectSession(s.session_id);
                }}
              >
                <div className="session-item-body">
                  <div className="session-item-title">{s.title || 'Yeni Sohbet'}</div>
                  <div className="session-item-time">{formatRelativeDate(s.updated_at)}</div>
                </div>
                <button
                  type="button"
                  className="session-delete-btn"
                  title="Oturumu sil"
                  aria-label="Oturumu sil"
                  onClick={(e) => void handleDeleteSession(s.session_id, e)}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                    <path d="M10 11v6M14 11v6" />
                  </svg>
                </button>
              </div>
            ))
          )}
        </div>

        <div className="sidebar-user-footer">
          <div className="user-chip">
            <div className="user-avatar">{avatarInitial}</div>
            <div className="user-meta">
              <div className="user-display">{user.display_name}</div>
              <div className="user-handle-row">
                <span className="user-handle">@{user.username}</span>
                <span className="mini-role-tag">{user.role}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="icon-action-btn"
            title="Güvenli Çıkış Yap"
            aria-label="Güvenli Çıkış Yap"
            onClick={() => void onLogout()}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </button>
        </div>
      </aside>

      {/* 2. Orta Panel: Canlı SSE Sohbet Alanı */}
      <main className="chat-main">
        <header className="chat-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-action-btn"
              onClick={() => setMobileSidebarOpen((v) => !v)}
              aria-label="Menüyü aç/kapat"
              style={{ display: window.innerWidth <= 780 ? 'inline-flex' : 'none' }}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <h2 className="topbar-title">{activeSession?.title ?? 'Yeni Şifreli Oturum'}</h2>
            <span className="enc-pill">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              AES-256-GCM • AAD
            </span>
          </div>

          <div className="topbar-right">
            <ModelSelector
              catalog={modelCatalog}
              isAdmin={user.role === 'admin'}
              onSelectModel={(f) => void handleSelectModel(f)}
            />

            {lastMemoriesUsed !== null && (
              <span className="telemetry-badge" title="Bu yanıtta pgvector benzerlik aramasıyla eşleşen kişisel hafıza sayısı">
                pgvector: <strong>{lastMemoriesUsed}</strong> hafıza
              </span>
            )}

            <button
              type="button"
              className={`drawer-toggle-btn${memoryDrawerOpen ? ' active' : ''}`}
              onClick={() => setMemoryDrawerOpen((v) => !v)}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <ellipse cx="12" cy="5" rx="9" ry="3" />
                <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
                <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
              </svg>
              Hafızam
              <span className="count-pill">{memories.length}</span>
            </button>
          </div>
        </header>

        <section className="messages-viewport">
          {loadingMessages ? (
            <div className="empty-chat-hero">
              <div className="status-pill" style={{ margin: '0 auto' }}>
                <span className="status-dot" />
                ŞİFRELİ MESAJLAR ÇÖZÜLÜYOR...
              </div>
            </div>
          ) : messages.length === 0 ? (
            <div className="empty-chat-hero">
              <div className="hero-icon" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="M9 12l2 2 4-4" />
                </svg>
              </div>
              <h2>Merhaba {user.display_name}, nasıl yardımcı olabilirim?</h2>
              <p>
                Bu oturumdaki tüm mesajlar yalnızca sizin kullanıcı kimliğinize (AAD) kilitli olarak şifrelenir ve{' '}
                <strong>pgvector</strong> kişisel hafızanızla zenginleştirilir.
              </p>

              <div className="starter-grid">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    className="starter-card"
                    onClick={() => void sendMessage(item.prompt)}
                  >
                    <strong>{item.title}</strong>
                    <span>{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="messages-inner">
              {messages.map((msg) => (
                <article key={msg.id} className={`msg-row ${msg.role}`}>
                  <div className="msg-header">
                    {msg.role === 'assistant' && <span className="msg-role-dot" />}
                    <span>{msg.role === 'user' ? `@${user.username}` : 'SafeLLM Engine'}</span>
                  </div>

                  <div className="msg-bubble">
                    {msg.role === 'user' ? (
                      msg.content
                    ) : msg.content === '' && msg.streaming ? (
                      <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}>
                        Yanıt üretiliyor
                        <span className="stream-cursor" />
                      </span>
                    ) : (
                      <MessageContent content={msg.content} streaming={msg.streaming} />
                    )}
                  </div>

                  {msg.role === 'assistant' && !msg.streaming && msg.content && (
                    <div className="msg-actions">
                      <button type="button" className="msg-copy-btn" onClick={() => void copyMessage(msg)}>
                        {copiedMsgId === msg.id ? '✓ Kopyalandı' : 'Kopyala'}
                      </button>
                    </div>
                  )}
                </article>
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}
        </section>

        <footer className="composer-dock">
          <div className="composer-inner">
            {isSwitchingModel && (
              <div className="switching-banner" role="status">
                <span className="model-spinner" aria-hidden="true" />
                <span>
                  Model değiştiriliyor: eski model kapatılıyor,{' '}
                  <strong>{modelCatalog?.target_model || modelCatalog?.active_model}</strong> GPU/RAM&apos;e yükleniyor...
                </span>
              </div>
            )}

            {error && (
              <div className="chat-error-strip" role="alert">
                <span>{error}</span>
                <button
                  type="button"
                  className="clear-link-btn"
                  style={{ color: 'var(--danger-text)', fontWeight: 700 }}
                  onClick={() => setError(null)}
                >
                  Kapat
                </button>
              </div>
            )}

            <form className="composer-box" onSubmit={handleFormSubmit}>
              <textarea
                ref={textareaRef}
                className="composer-textarea"
                rows={1}
                placeholder="Mesajınızı yazın... (Göndermek için Enter, alt satır için Shift+Enter)"
                value={input}
                onChange={(e) => handleTextareaChange(e.target.value)}
                onKeyDown={handleKeyDown}
              />

              {streaming ? (
                <button
                  type="button"
                  className="stop-btn"
                  onClick={() => abortRef.current?.abort()}
                  title="Yanıt üretimini durdur"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="4" y="4" width="16" height="16" rx="2" />
                  </svg>
                  Durdur
                </button>
              ) : (
                <button type="submit" className="send-btn" disabled={!input.trim() || isSwitchingModel}>
                  Gönder
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                    <line x1="22" y1="2" x2="11" y2="13" />
                    <polygon points="22 2 15 22 11 13 2 9 22 2" />
                  </svg>
                </button>
              )}
            </form>

            <div className="composer-footnote">
              <span>ZERO-EGRESS • PROMPT LOGGING: DISABLED</span>
              <span>Eşzamanlı limit: maks. 3 aktif soru</span>
            </div>
          </div>
        </footer>
      </main>

      {/* 3. Sağ Panel: Kullanıcının Kendi Kalıcı Şifreli Hafızası */}
      {memoryDrawerOpen && (
        <aside className="memory-drawer" aria-label="Kişisel Hafıza Kasası">
          <div className="memory-drawer-header">
            <div className="memory-drawer-title">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2a9 9 0 0 0-9 9c0 3.6 2.1 6.7 5.2 8.1L9 22h6l.8-2.9C18.9 17.7 21 14.6 21 11a9 9 0 0 0-9-9z" />
              </svg>
              Kişisel Hafızam ({memories.length})
            </div>

            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <button
                type="button"
                className="icon-action-btn"
                title="Hafızayı yenile"
                onClick={() => void loadMemories()}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="23 4 23 10 17 10" />
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                </svg>
              </button>
              <button
                type="button"
                className="icon-action-btn"
                title="Paneli kapat"
                onClick={() => setMemoryDrawerOpen(false)}
              >
                ✕
              </button>
            </div>
          </div>

          <div className="memory-drawer-desc">
            Sohbette paylaştığınız kalıcı bilgiler arka planda otomatik çıkarılır, <strong>AES-256-GCM</strong> ile şifrelenir ve yalnızca sizin oturumlarınıza enjekte edilir.
          </div>

          <div className="memory-list">
            {memories.length === 0 ? (
              <div className="session-empty">
                Henüz hakkınızda öğrenilmiş bir kalıcı hafıza kaydı yok. Sohbette kendinizden veya tercihlerinizden bahsettiğinizde burada görünür.
              </div>
            ) : (
              memories.map((mem) => (
                <div key={mem.id} className="memory-card">
                  <div className="memory-card-top">
                    <span className="cat-badge">{CATEGORY_LABELS[mem.category] ?? mem.category}</span>
                    <button
                      type="button"
                      className="memory-del-btn"
                      title="Bu hafıza kaydını sil"
                      onClick={() => void handleDeleteMemory(mem.id)}
                    >
                      ✕
                    </button>
                  </div>
                  <div className="memory-fact-text">{mem.fact}</div>
                </div>
              ))
            )}
          </div>

          {memories.length > 0 && (
            <div className="memory-drawer-footer">
              <button type="button" className="danger-outline-btn" onClick={handleClearAllMemories}>
                Tüm Kişisel Hafızamı Temizle
              </button>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
