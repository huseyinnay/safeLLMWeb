import { useEffect, useState } from 'react';
import { fetchCurrentUser, logoutUser } from './api/client';
import { ChatWorkspace } from './components/ChatWorkspace';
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
    <ChatWorkspace
      user={user}
      onLogout={handleLogout}
      onSessionExpired={() => setUser(null)}
    />
  );
}
