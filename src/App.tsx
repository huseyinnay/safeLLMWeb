import { useEffect, useState } from 'react';
import { fetchCurrentUser, logoutUser } from './api/client';
import { LoginScreen } from './components/LoginScreen';
import type { User } from './types/auth';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let mounted = true;
    fetchCurrentUser()
      .then((u) => {
        if (mounted) setUser(u);
      })
      .catch(() => {
        if (mounted) setUser(null);
      })
      .finally(() => {
        if (mounted) setCheckingSession(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleLogout = async () => {
    try {
      await logoutUser();
    } finally {
      setUser(null);
    }
  };

  if (checkingSession) {
    return (
      <div className="auth-shell">
        <div className="status-pill">
          <span className="status-dot" />
          OTURUM DOĞRULANIYOR...
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen onAuthenticated={setUser} />;
  }

  return (
    <div className="auth-shell">
      <div className="auth-grid-backdrop" />
      <div className="session-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.35rem' }}>Hoş geldin, {user.display_name}</h2>
            <p style={{ margin: '0.25rem 0 0', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
              Güvenli oturum başarıyla doğrulandı.
            </p>
          </div>
          <span className="role-badge">{user.role}</span>
        </div>

        <div className="meta-grid">
          <div className="meta-row">
            <span>Kullanıcı Adı</span>
            <code>@{user.username}</code>
          </div>
          <div className="meta-row">
            <span>Kriptografik Kullanıcı ID (AAD)</span>
            <code>{user.id}</code>
          </div>
          <div className="meta-row">
            <span>Oturum Koruması</span>
            <code>HttpOnly Cookie + SHA-256</code>
          </div>
        </div>

        <button type="button" className="logout-btn" onClick={handleLogout}>
          Güvenli Çıkış Yap
        </button>
      </div>
    </div>
  );
}
