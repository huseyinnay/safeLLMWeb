import { useEffect, useState, type FormEvent } from 'react';
import { fetchHealth, loginUser, registerUser } from '../api/client';
import type { HealthStatus, User } from '../types/auth';

interface LoginScreenProps {
  onAuthenticated: (user: User) => void;
}

type AuthMode = 'login' | 'register';

export function LoginScreen({ onAuthenticated }: LoginScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [gatewayOnline, setGatewayOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const h = await fetchHealth();
        if (active) {
          setHealth(h);
          setGatewayOnline(h.status === 'ok');
        }
      } catch {
        if (active) {
          setGatewayOnline(false);
        }
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUser = username.trim().toLowerCase();
    if (cleanUser.length < 3) {
      setError('Kullanıcı adı en az 3 karakter olmalıdır.');
      return;
    }
    if (password.length < 8) {
      setError('Parola en az 8 karakter olmalıdır.');
      return;
    }

    setSubmitting(true);
    try {
      const user =
        mode === 'login'
          ? await loginUser(cleanUser, password)
          : await registerUser(cleanUser, displayName.trim() || cleanUser, password);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kimlik doğrulama başarısız oldu.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-grid-backdrop" />

      <div className="auth-layout">
        {/* Sol Panel: Marka & Zero-Egress Güvenlik Özeti */}
        <section className="brand-panel">
          <div className="status-pill">
            <span className={`status-dot${gatewayOnline === false ? ' offline' : ''}`} />
            {gatewayOnline === null && 'ZERO-EGRESS GATEWAY KONTROL EDİLİYOR...'}
            {gatewayOnline === true && 'ZERO-EGRESS GATEWAY: AKTİF (4/4 KATMAN)'}
            {gatewayOnline === false && 'GATEWAY BAĞLANTISI BEKLENİYOR'}
          </div>

          <div className="brand-logo-row">
            <div className="shield-badge" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="M9 12l2 2 4-4" />
              </svg>
            </div>
            <h1 className="brand-title">
              Safe<span>LLM</span>
            </h1>
          </div>

          <p className="brand-tagline">
            Verilerinizin dış ağa tek bir paket bile çıkarmadığı, kullanıcı bazlı{' '}
            <strong>AES-256-GCM</strong> şifreli hafıza ve çok turlu özel yapay zeka çalışma alanı.
          </p>

          <div className="security-spec-list">
            <div className="security-spec-item">
              <span className="security-spec-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </span>
              <div>
                <strong>Kriptografik Kişi İzolasyonu (AAD)</strong>
                <span>Her kullanıcı yalnızca kendi şifreli sohbet geçmişini ve kalıcı hafızasını çözebilir.</span>
              </div>
            </div>

            <div className="security-spec-item">
              <span className="security-spec-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
              </span>
              <div>
                <strong>Sıfır-Dış-Ağ Unix Soket Mimarisi</strong>
                <span>Çıkarım motoru, hafıza ve sohbet servisleri dış ağdan tamamen kopuk çalışır.</span>
              </div>
            </div>

            <div className="security-spec-item">
              <span className="security-spec-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="8.5" cy="7" r="4" />
                  <polyline points="17 11 19 13 23 9" />
                </svg>
              </span>
              <div>
                <strong>Rol Tabanlı Erişim (User / Admin) & Denetim</strong>
                <span>HttpOnly oturum koruması, brute-force kilidi ve değiştirilemez Admin Audit Log.</span>
              </div>
            </div>
          </div>
        </section>

        {/* Sağ Panel: Yeşil & Siyah Giriş / Kayıt Kartı */}
        <section className="auth-card" aria-label="Kimlik Doğrulama">
          <div className="mode-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`mode-tab${mode === 'login' ? ' active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Giriş Yap
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`mode-tab${mode === 'register' ? ' active' : ''}`}
              onClick={() => switchMode('register')}
            >
              Hesap Oluştur
            </button>
          </div>

          <h2 className="card-heading">
            {mode === 'login' ? 'Güvenli Oturum Aç' : 'Yeni Kullanıcı Oluştur'}
          </h2>
          <p className="card-subheading">
            {mode === 'login'
              ? 'Şifreli sohbetlerinize ve kişisel hafızanıza erişmek için giriş yapın.'
              : 'Kendinize izole hafıza ve sohbet alanı açmak için hesap oluşturun.'}
          </p>

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="field-group">
              <label className="field-label" htmlFor="username">
                Kullanıcı Adı
              </label>
              <div className="input-wrap">
                <span className="input-icon" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                </span>
                <input
                  id="username"
                  className="text-input"
                  type="text"
                  autoComplete="username"
                  placeholder="ornek: ali"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
            </div>

            {mode === 'register' && (
              <div className="field-group">
                <label className="field-label" htmlFor="displayName">
                  Görünen Ad <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(isteğe bağlı)</span>
                </label>
                <div className="input-wrap">
                  <span className="input-icon" aria-hidden="true">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <line x1="7" y1="9" x2="17" y2="9" />
                      <line x1="7" y1="13" x2="13" y2="13" />
                    </svg>
                  </span>
                  <input
                    id="displayName"
                    className="text-input"
                    type="text"
                    autoComplete="name"
                    placeholder="ornek: Ali Yılmaz"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    disabled={submitting}
                  />
                </div>
              </div>
            )}

            <div className="field-group">
              <label className="field-label" htmlFor="password">
                Parola
              </label>
              <div className="input-wrap">
                <span className="input-icon" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </span>
                <input
                  id="password"
                  className="text-input with-trailing"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  required
                />
                <button
                  type="button"
                  className="pw-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Parolayı gizle' : 'Parolayı göster'}
                >
                  {showPassword ? (
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
              {mode === 'register' && (
                <span className="field-hint">En az 8 karakter (PBKDF2-HMAC-SHA256 ile korunur).</span>
              )}
            </div>

            {error && (
              <div className="error-banner" role="alert">
                {error}
              </div>
            )}

            <button className="submit-btn" type="submit" disabled={submitting}>
              {submitting
                ? mode === 'login'
                  ? 'Doğrulanıyor...'
                  : 'Hesap Oluşturuluyor...'
                : mode === 'login'
                  ? 'Oturum Aç'
                  : 'Hesap Oluştur ve Başla'}
            </button>
          </form>

          <div className="card-footer-note">
            <span>PROMPT LOGGING: {health?.prompt_logging?.toUpperCase() ?? 'DISABLED'}</span>
            <span>AES-256-GCM</span>
          </div>
        </section>
      </div>
    </div>
  );
}
