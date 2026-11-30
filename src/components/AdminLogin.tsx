import React, { useState } from 'react';
import { api } from '../services/api';
import { Eye, EyeOff } from 'lucide-react';

interface AdminLoginProps {
  onLoginSuccess: () => void;
  onBack: () => void;
}

export default function AdminLogin({ onLoginSuccess, onBack }: AdminLoginProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await api.login(cleanUser, password);
      if (response?.success && response?.data?.token) {
        onLoginSuccess();
      } else {
        setError(response?.message || 'Username atau password tidak valid.');
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal melakukan autentikasi dengan server.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="adm-shell">
      <div className="adm-login-page">
        <div className="adm-login-card">
          <div style={{ marginBottom: 24 }}>
            <div className="adm-logo" style={{ marginBottom: 10 }}>
              Admin <i>Panel</i>
            </div>
            <h1 style={{ fontSize: 'clamp(1.6rem, 3vw, 2.2rem)', margin: '0 0 6px', fontWeight: 850, fontStretch: '135%', letterSpacing: '-.03em', lineHeight: 1.05 }}>
              Masuk Admin
            </h1>
            <p className="adm-sub" style={{ margin: 0 }}>
              Autentikasi akun admin yang terhubung ke REST API produksi.
            </p>
          </div>

          {error && (
            <div
              className="adm-note"
              style={{
                borderColor: 'var(--coral)',
                color: 'var(--coral)',
                padding: '12px 16px',
                marginBottom: 18,
                fontSize: '.8rem',
              }}
              role="alert"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <label className="adm-f">
              <span>Username</span>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isLoading}
                placeholder="Masukkan username"
              />
            </label>

            <label className="adm-f">
              <span>Password</span>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLoading}
                  placeholder="••••••••"
                  style={{ paddingRight: '3em' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  style={{
                    position: 'absolute',
                    right: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 0,
                    color: 'var(--muted)',
                    cursor: 'pointer',
                    padding: 4,
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>

            <div className="adm-acts" style={{ marginTop: 22, flexDirection: 'column', alignItems: 'stretch' }}>
              <button type="submit" className="adm-btn m" disabled={isLoading} style={{ width: '100%' }}>
                {isLoading ? 'Memverifikasi...' : 'Masuk ke Control Panel'}
              </button>
              <button
                type="button"
                className="adm-btn o"
                onClick={onBack}
                disabled={isLoading}
                style={{ width: '100%' }}
              >
                ← Kembali ke Situs
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
