import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../config';

export const AUTO_LOCK_DELAY = 2 * 60 * 1000; // 2 minutes

// Role → default route after PIN login
export const ROLE_HOME = {
  admin:   '/dashboard',
  manager: '/dashboard',
  cashier: '/',
  cook:    '/kitchen',
  kitchen: '/kitchen',
  waiter:  '/tables',
};

export default function PinLogin({ terminalToken, tenantName, onSuccess, onResetTerminal, onAdminBypass }) {
  const [pin, setPin]       = useState('');
  const [error, setError]   = useState('');
  const [shake, setShake]   = useState(false);
  const [loading, setLoading] = useState(false);
  const [attemptsLeft, setAttemptsLeft] = useState(null);
  const [lockedUntil, setLockedUntil]   = useState(null);
  const [countdown, setCountdown]       = useState(0);

  // Countdown timer when terminal is locked
  useEffect(() => {
    if (!lockedUntil) return;
    const tick = () => {
      const secs = Math.ceil((new Date(lockedUntil) - Date.now()) / 1000);
      if (secs <= 0) { setLockedUntil(null); setCountdown(0); setError(''); }
      else setCountdown(secs);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [lockedUntil]);

  // Keyboard support
  useEffect(() => {
    const onKey = (e) => {
      if (lockedUntil) return;
      if (e.key >= '0' && e.key <= '9') appendDigit(e.key);
      if (e.key === 'Backspace') removeDigit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, lockedUntil]);

  // Auto-submit when 4 digits entered
  useEffect(() => {
    if (pin.length === 4) submitPin(pin);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin]);

  const appendDigit = useCallback((d) => {
    setError('');
    setPin(prev => prev.length < 4 ? prev + d : prev);
  }, []);

  const removeDigit = useCallback(() => {
    setError('');
    setPin(prev => prev.slice(0, -1));
  }, []);

  const triggerShake = () => {
    setShake(true);
    setTimeout(() => setShake(false), 600);
  };

  const submitPin = async (currentPin) => {
    if (loading || currentPin.length !== 4) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await axios.post(`${API_BASE_URL}/auth/pin-login`, {
        pin:            currentPin,
        terminal_token: terminalToken,
      });
      setPin('');
      if (data.marketplace_token) {
        sessionStorage.setItem('marketplace_token', data.marketplace_token);
      }
      onSuccess(data.token, data.user);
    } catch (err) {
      const d = err.response?.data;
      setPin('');
      triggerShake();
      if (d?.locked_until) {
        setLockedUntil(d.locked_until);
        setError('Terminal locked due to too many attempts.');
      } else {
        setAttemptsLeft(d?.attempts_remaining ?? null);
        setError(d?.error || 'Invalid PIN');
      }
    } finally {
      setLoading(false);
    }
  };

  const Key = ({ label, value, action, muted }) => (
    <button
      onClick={() => action ? action() : appendDigit(value)}
      disabled={!!lockedUntil || loading}
      className={`h-16 rounded-2xl text-2xl font-semibold select-none transition-all active:scale-95
        ${muted
          ? 'bg-white/5 text-gray-500 border border-white/5 hover:bg-white/10'
          : 'bg-white/10 hover:bg-white/20 text-white border border-white/10'}
        disabled:opacity-30 disabled:cursor-not-allowed`}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-950 via-slate-900 to-gray-950
      flex flex-col items-center justify-center p-4 select-none">

      {/* Tenant name */}
      <h1 className="text-white text-2xl font-semibold mb-1">{tenantName || 'POS Terminal'}</h1>
      <p className="text-gray-500 text-sm mb-10">Enter your PIN to continue</p>

      {/* PIN dots */}
      <div className={`flex gap-5 mb-8 ${shake ? 'animate-shake' : ''}`}>
        {[0, 1, 2, 3].map(i => (
          <div
            key={i}
            className={`w-5 h-5 rounded-full border-2 transition-all duration-150
              ${i < pin.length
                ? 'bg-white border-white scale-125'
                : 'bg-transparent border-white/30'}`}
          />
        ))}
      </div>

      {/* Error / status */}
      <div className="h-6 mb-4 text-center">
        {lockedUntil ? (
          <p className="text-amber-400 text-sm font-medium">
            🔒 Locked — try again in {countdown}s
          </p>
        ) : error ? (
          <p className="text-red-400 text-sm">
            {error}
            {attemptsLeft !== null && attemptsLeft > 0 && (
              <span className="text-gray-500 ml-1">({attemptsLeft} attempt{attemptsLeft !== 1 ? 's' : ''} left)</span>
            )}
          </p>
        ) : loading ? (
          <p className="text-gray-500 text-sm">Checking…</p>
        ) : null}
      </div>

      {/* Numpad */}
      <div className="grid grid-cols-3 gap-3 w-full max-w-xs">
        {['1','2','3','4','5','6','7','8','9'].map(d => <Key key={d} label={d} value={d} />)}
        <Key label="⌫" action={removeDigit} muted />
        <Key label="0" value="0" />
        <Key label="·" action={() => {}} muted />
      </div>

      {/* Admin bypass — shown only in legacy (non-terminal) mode */}
      {onAdminBypass && (
        <button
          onClick={onAdminBypass}
          className="mt-8 text-blue-400 hover:text-blue-300 text-sm font-medium transition"
        >
          Sign in with password instead
        </button>
      )}

      {/* Reset terminal link — shown only in terminal mode */}
      {!onAdminBypass && (
        <button
          onClick={onResetTerminal}
          className="mt-12 text-gray-700 hover:text-gray-500 text-xs transition"
        >
          Reset terminal setup
        </button>
      )}

      <style>{`
        @keyframes shake {
          0%,100%{transform:translateX(0)}
          15%{transform:translateX(-8px)}
          30%{transform:translateX(8px)}
          45%{transform:translateX(-6px)}
          60%{transform:translateX(6px)}
          75%{transform:translateX(-3px)}
          90%{transform:translateX(3px)}
        }
        .animate-shake{animation:shake 0.6s ease-in-out}
      `}</style>
    </div>
  );
}
