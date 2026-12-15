import React, { useEffect, useState } from 'react';
import {
  Sliders,
  Shield,
  Terminal,
  User as UserIcon,
  Key,
  LogOut,
  RefreshCw,
  CheckCircle,
  AlertCircle
} from 'lucide-react';
import { ApiClient } from '../services/apiClient';
import { SystemHealthData, User } from '../types';
import { AuthModal } from '../components/common/AuthModal';

export const SettingsPage: React.FC = () => {
  const [health, setHealth] = useState<SystemHealthData | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [refreshingToken, setRefreshingToken] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [isErrorNotice, setIsErrorNotice] = useState(false);

  const fetchProfile = async () => {
    try {
      const u = await ApiClient.getCurrentUser();
      setUser(u);
    } catch {
      setUser(null);
    }
  };

  useEffect(() => {
    ApiClient.getHealth().then(res => setHealth(res.data)).catch(() => {});
    fetchProfile();

    const unsub = ApiClient.onAuthChange((u) => {
      setUser(u);
    });
    return unsub;
  }, []);

  const handleRefreshToken = async () => {
    try {
      setRefreshingToken(true);
      setSessionNotice(null);
      setIsErrorNotice(false);
      await ApiClient.refreshToken();
      setSessionNotice('Session successfully renewed with rotated JWT tokens.');
      setTimeout(() => setSessionNotice(null), 4000);
      await fetchProfile();
    } catch (err: unknown) {
      setIsErrorNotice(true);
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setSessionNotice(`Token renewal failed: ${msg}. Please sign in again.`);
    } finally {
      setRefreshingToken(false);
    }
  };

  const handleLogout = async () => {
    await ApiClient.logout();
    setIsErrorNotice(false);
    setSessionNotice('Logged out of active session.');
    setUser(null);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <Sliders className="w-5 h-5 text-blue-600" />
          Account & Platform Configuration
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Identity management, token-based sessions, and platform-wide security invariants.
        </p>
      </div>

      {sessionNotice && (
        <div className={`p-3.5 rounded-lg border text-xs font-medium flex items-center gap-2 shadow-sm animate-fadeIn ${
          isErrorNotice
            ? 'bg-rose-50 border-rose-200 text-rose-800'
            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}>
          {isErrorNotice ? (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          ) : (
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span>{sessionNotice}</span>
        </div>
      )}

      {/* Account & Profile Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-slate-200 gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shadow-sm shrink-0">
              <UserIcon className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900">
                  {user ? user.fullName : 'Guest Session (Auto-Authenticated)'}
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-bold uppercase">
                  {user?.role || 'DEVELOPER'}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-mono mt-0.5">
                {user ? user.email : 'developer@apisentinel.dev'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setIsAuthModalOpen(true)}
              className="btn-secondary text-xs font-medium flex items-center gap-1.5"
            >
              <Key className="w-3.5 h-3.5 text-blue-600" />
              <span>{user ? 'Switch Account' : 'Sign In / Register'}</span>
            </button>
            {user && (
              <button
                type="button"
                onClick={handleLogout}
                className="btn-secondary text-xs font-medium text-rose-700 hover:bg-rose-50 border-rose-200 flex items-center gap-1.5"
                title="Log Out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log Out</span>
              </button>
            )}
          </div>
        </div>

        {/* Profile Attributes */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block mb-1 text-[11px] font-semibold uppercase tracking-wider">User Identifier</span>
            <span className="text-slate-800 font-mono text-xs truncate block" title={user?.id || '4c2a602a-c4f5-4a39-8dd5-7577e1574db9'}>
              {user?.id || '4c2a602a-c4f5-4a39-8dd5-7577e1574db9'}
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block mb-1 text-[11px] font-semibold uppercase tracking-wider">JWT Access Token</span>
            <span className="text-emerald-700 font-semibold font-mono text-xs flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Active (HMAC-SHA512)
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block mb-1 text-[11px] font-semibold uppercase tracking-wider">Token Rotation</span>
            <button
              type="button"
              onClick={handleRefreshToken}
              disabled={refreshingToken}
              className="text-blue-600 hover:text-blue-800 font-semibold text-xs flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingToken ? 'animate-spin' : ''}`} />
              <span>{refreshingToken ? 'Renewing...' : 'Renew Session Tokens'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Security Invariants Box */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Shield className="w-4 h-4 text-blue-600" />
          Autonomous Zero-Trust Security Controls (Enforced)
        </h3>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block mb-1 font-sans text-xs font-semibold">SSRF Destination Filter</span>
            <span className="text-emerald-700 font-semibold">BLOCKED: RFC 1918 / 3927 / 4193</span>
            <p className="text-[11px] text-slate-500 mt-1 font-sans">Loopback, link-local, and private cloud VPC IPs rejected.</p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block mb-1 font-sans text-xs font-semibold">DNS Rebinding Defense</span>
            <span className="text-emerald-700 font-semibold">ENABLED: Direct Socket Pinning</span>
            <p className="text-[11px] text-slate-500 mt-1 font-sans">Resolved IP is pinned before TCP connect to prevent rebinding.</p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block mb-1 font-sans text-xs font-semibold">HTTP Redirect Policy</span>
            <span className="text-slate-800 font-semibold">DISABLED by Default</span>
            <p className="text-[11px] text-slate-500 mt-1 font-sans">Prevents unexpected redirect chains to internal gateways.</p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block mb-1 font-sans text-xs font-semibold">Outbound Stream Cap</span>
            <span className="text-blue-700 font-semibold">5,242,880 Bytes (5 MB)</span>
            <p className="text-[11px] text-slate-500 mt-1 font-sans">Bounded memory buffer protects against zip bombs & infinite streams.</p>
          </div>
        </div>
      </div>

      {/* Backend Diagnostics */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Terminal className="w-4 h-4 text-blue-600" />
          Runtime Diagnostics & Architecture Profiles
        </h3>

        <div className="space-y-3 text-xs font-mono">
          <div className="flex items-center justify-between p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-600 font-sans font-medium">Spring Active Profile</span>
            <span className="text-blue-700 font-bold uppercase">{health?.environment || 'TEST'}</span>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-600 font-sans font-medium">Database Engine</span>
            <span className="text-slate-800 font-medium">{health?.components?.database?.databaseProductName || 'PostgreSQL Dialect'}</span>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-600 font-sans font-medium">Error Format Specification</span>
            <span className="text-slate-800 font-medium">RFC 7807 Problem Details (Machine Readable)</span>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-600 font-sans font-medium">Background Worker Threads</span>
            <span className="text-emerald-700 font-bold">8 Bounded Scheduler Workers</span>
          </div>
        </div>
      </div>

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={fetchProfile}
      />
    </div>
  );
};
