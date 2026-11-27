import React, { useState } from 'react';
import { api } from '../services/api';
import { Shield, Eye, EyeOff, Check, AlertCircle } from 'lucide-react';

interface AdminLoginProps {
  onLoginSuccess: () => void;
  onBack: () => void;
}

export default function AdminLogin({ onLoginSuccess, onBack }: AdminLoginProps) {
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username) {
      setError('Username ADMIN harus diisi.');
      return;
    }
    if (!pin) {
      setError('KODE PIN harus diisi.');
      return;
    }
    if (pin.length !== 6) {
      setError('PIN harus terdiri dari 6 digit angka.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await api.post('/api/auth/login', {
        username: username.trim(),
        pin: pin
      });

      if (response.success) {
        setSuccess(true);
        setTimeout(() => {
          onLoginSuccess();
        }, 1000);
      } else {
        setError('Username atau PIN salah.');
      }
    } catch (err: any) {
      setError('Username atau PIN salah.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0e0f12] text-[#f6f6f8] flex flex-col justify-center items-center p-6 select-none font-batica" style={{ fontFamily: "'Anybody', 'Batica Sans', sans-serif" }}>
      {/* Background radial overlay */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(37,208,164,0.05)_0%,transparent_70%)] pointer-events-none" />

      <div className="w-full max-w-md bg-[#131418] border border-white/10 rounded-2xl p-8 relative z-10 space-y-6 shadow-2xl">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 bg-[#25d0a4]/10 border border-[#25d0a4]/20 text-[#25d0a4] rounded-xl flex items-center justify-center mx-auto mb-4">
            <Shield className="w-5 h-5 animate-pulse" />
          </div>
          <h1 className="text-sm font-black uppercase tracking-[0.2em] text-[#25d0a4]">ALYA CMS GATE</h1>
          <p className="text-[10px] text-[#8e8f9b] uppercase font-bold tracking-wider">SILAKAN MASUK KE PORTAL MANAJEMEN PORTOFOLIO</p>
        </div>

        {/* Error Alert Banner */}
        {error && (
          <div className="p-4 bg-red-950/20 border border-red-500/20 text-red-400 rounded-xl text-[10px] uppercase font-bold tracking-wider flex items-center gap-3">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Success Alert Banner */}
        {success && (
          <div className="p-4 bg-emerald-950/20 border border-emerald-500/20 text-[#25d0a4] rounded-xl text-[10px] uppercase font-bold tracking-wider flex items-center gap-3">
            <Check className="w-5 h-5 flex-shrink-0 animate-bounce" />
            <span>Login Berhasil! Mengalihkan ke dashboard...</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-[10px] uppercase font-bold text-[#8e8f9b] mb-1.5">USERNAME ADMIN</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={isLoading || success}
              placeholder="ADMIN"
              className="w-full bg-[#0e0f12] border border-white/10 rounded-xl px-4 py-3.5 text-white focus:outline-none focus:border-[#25d0a4] text-xs transition duration-150"
            />
          </div>

          <div>
            <label className="block text-[10px] uppercase font-bold text-[#8e8f9b] mb-1.5">KODE PIN</label>
            <div className="relative">
              <input
                type={showPin ? 'text' : 'password'}
                required
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                disabled={isLoading || success}
                placeholder="••••••"
                className="w-full bg-[#0e0f12] border border-white/10 rounded-xl pl-4 pr-12 py-3.5 text-white focus:outline-none focus:border-[#25d0a4] text-xs transition duration-150 tracking-[0.25em]"
              />
              <button
                type="button"
                onClick={() => setShowPin(!showPin)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8e8f9b] hover:text-white transition"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading || success}
            className="w-full bg-[#25d0a4] hover:bg-[#25d0a4]/90 text-black py-4 rounded-xl font-black uppercase tracking-wider text-[11px] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isLoading ? (
              <span className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin"></span>
            ) : (
              <span>MASUK KE CONTROL PANEL</span>
            )}
          </button>
        </form>

        <div className="text-center pt-2">
          <button
            onClick={onBack}
            className="text-[10px] uppercase font-bold text-[#8e8f9b] hover:text-white transition cursor-pointer"
          >
            ← KEMBALI KE PORTFOLIO UTAMA
          </button>
        </div>
      </div>
    </div>
  );
}
