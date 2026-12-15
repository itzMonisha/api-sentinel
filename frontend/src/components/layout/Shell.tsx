import React, { useEffect, useState } from 'react';
import {
  Shield,
  LayoutDashboard,
  FolderKanban,
  Network,
  PlayCircle,
  ShieldAlert,
  AlertOctagon,
  MessageSquareText,
  Settings,
  Activity,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  Bell,
  Key,
  ShieldCheck,
  Menu,
  X
} from 'lucide-react';
import { NavigationTab, SystemHealthData, User } from '../../types';
import { ApiClient } from '../../services/apiClient';
import { StatusBadge } from '../common/StatusBadge';
import { AuthModal } from '../common/AuthModal';

interface ShellProps {
  currentTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
  children: React.ReactNode;
}

const TAB_TITLES: Record<NavigationTab, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Executive Telemetry & Health',
    subtitle: 'System-wide health telemetry, endpoint inventory and test results',
  },
  projects: {
    title: 'Projects Registry',
    subtitle: 'Multi-tenant workspaces, isolation scopes and API collections',
  },
  endpoints: {
    title: 'Endpoints & Health History',
    subtitle: 'API operation catalog, OpenAPI specs and live probe diagnostics',
  },
  'test-runs': {
    title: 'Test Suites & Runs',
    subtitle: 'Automated contract assertion workflows and regression history',
  },
  'security-scans': {
    title: 'Security Scans',
    subtitle: 'OWASP API Security Top 10 automated audits and remediation',
  },
  incidents: {
    title: 'Incidents & Alerts',
    subtitle: 'Outage tracking, threshold-based health monitoring and alerts',
  },
  assistant: {
    title: 'Developer Assistant',
    subtitle: 'Project-scoped operational chat, retrieved memory and read-only tools',
  },
  settings: {
    title: 'Account & Settings',
    subtitle: 'Authentication, credentials, token rotation and security invariants',
  },
};

export const Shell: React.FC<ShellProps> = ({
  currentTab,
  onSelectTab,
  children,
}) => {
  const [health, setHealth] = useState<SystemHealthData | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const fetchHealth = async () => {
    try {
      setHealthLoading(true);
      setHealthError(null);
      const res = await ApiClient.getHealth();
      setHealth(res.data);
    } catch (err: unknown) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : 'Backend unreachable');
    } finally {
      setHealthLoading(false);
    }
  };

  const fetchUser = async () => {
    try {
      const u = await ApiClient.getCurrentUser();
      setCurrentUser(u);
    } catch {
      // ignore unauthenticated session
    }
  };

  useEffect(() => {
    fetchHealth();
    fetchUser();
    const interval = setInterval(fetchHealth, 30000); // 30s heartbeat probe
    const unsub = ApiClient.onAuthChange((u) => {
      setCurrentUser(u);
    });
    return () => {
      clearInterval(interval);
      unsub();
    };
  }, []);

  const navItems = [
    { id: 'dashboard' as NavigationTab, label: 'Overview Dashboard', icon: LayoutDashboard },
    { id: 'projects' as NavigationTab, label: 'Projects Registry', icon: FolderKanban },
    { id: 'endpoints' as NavigationTab, label: 'Endpoints & Health History', icon: Network },
    { id: 'test-runs' as NavigationTab, label: 'Test Suites & Runs', icon: PlayCircle },
    { id: 'security-scans' as NavigationTab, label: 'Security Scans', icon: ShieldAlert },
    { id: 'incidents' as NavigationTab, label: 'Incidents & Alerts', icon: AlertOctagon },
    { id: 'assistant' as NavigationTab, label: 'Developer Assistant', icon: MessageSquareText },
    { id: 'settings' as NavigationTab, label: 'Account & Settings', icon: Settings },
  ];

  const currentMeta = TAB_TITLES[currentTab] || {
    title: currentTab.replace('-', ' '),
    subtitle: 'API Sentinel Platform',
  };

  const handleSelectNav = (tab: NavigationTab) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  const renderNavContent = () => (
    <>
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 bg-white">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-sm shadow-blue-500/20 shrink-0">
            <Shield className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm tracking-tight text-slate-900">API SENTINEL</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 font-semibold border border-blue-200">
                v0.1
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-medium truncate">Observability & Security</p>
          </div>
        </div>
        {/* Mobile close button */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden text-slate-400 hover:text-slate-600 p-1 rounded-md"
          aria-label="Close mobile navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* User Account / Workspace Summary */}
      <div className="p-3 border-b border-slate-200">
        <button
          type="button"
          onClick={() => handleSelectNav('settings')}
          className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 hover:border-slate-300 transition-all flex items-center justify-between text-left group"
          title="Click to view account and settings"
        >
          <div className="truncate flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-blue-100 border border-blue-200 flex items-center justify-center text-blue-700 font-mono text-xs font-bold shrink-0">
              {currentUser?.fullName ? currentUser.fullName.charAt(0).toUpperCase() : 'D'}
            </div>
            <div className="truncate min-w-0">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block truncate">
                {currentUser?.role || 'DEVELOPER'}
              </span>
              <span className="text-xs font-medium text-slate-900 truncate block">
                {currentUser?.fullName || 'Lead Developer'}
              </span>
            </div>
          </div>
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Active Session" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto" aria-label="Main Navigation">
        <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
          Platform
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-blue-50 text-blue-700 font-semibold border border-blue-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon className={`w-4 h-4 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </div>
              {isActive && <ChevronRight className="w-3.5 h-3.5 text-blue-600" />}
            </button>
          );
        })}
      </nav>

      {/* Backend Heartbeat Status Footer */}
      <div className="p-3.5 border-t border-slate-200 bg-slate-50/70">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5 text-xs font-mono text-slate-600">
            <Activity className="w-3.5 h-3.5 text-blue-600" />
            <span className="font-medium">Core Engine</span>
          </div>
          <button
            type="button"
            onClick={fetchHealth}
            disabled={healthLoading}
            title="Ping Backend Health"
            className="text-slate-400 hover:text-slate-600 transition-colors p-1 rounded hover:bg-slate-200/50"
            aria-label="Refresh backend health"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin text-blue-600' : ''}`} />
          </button>
        </div>

        <div className="flex items-center justify-between">
          {health ? (
            <>
              <StatusBadge status={health.status} size="sm" />
              <span className="text-[11px] font-mono text-slate-500 uppercase font-semibold">
                {health.environment}
              </span>
            </>
          ) : (
            <span className="text-[11px] font-mono text-rose-600 flex items-center gap-1.5 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
              {healthLoading ? 'Connecting...' : 'Engine Offline'}
            </span>
          )}
        </div>
      </div>
    </>
  );

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 text-slate-900">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:flex w-64 bg-white border-r border-slate-200 flex-col shrink-0 select-none">
        {renderNavContent()}
      </aside>

      {/* Mobile Sidebar Overlay Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[80vw] bg-white border-r border-slate-200 flex flex-col h-full shadow-2xl z-10 animate-fadeIn">
            {renderNavContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-slate-50">
        {/* Compact Top Header */}
        <header className="h-16 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8 flex items-center justify-between shrink-0 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            {/* Mobile menu toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Breadcrumb path */}
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-medium text-slate-500 hidden sm:inline">API Sentinel</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="text-sm font-semibold text-slate-900 tracking-tight truncate">
                {currentMeta.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Zero Trust Status Pill */}
            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-mono font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Zero-Trust Enforced</span>
            </div>

            {/* Alert Center Action */}
            <button
              type="button"
              onClick={() => handleSelectNav('incidents')}
              className="p-2 rounded-md border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors relative"
              title="Alert Center & Incidents"
              aria-label="Alert Center & Incidents"
            >
              <Bell className="w-4 h-4 text-amber-500" />
            </button>

            {/* Authenticate Action */}
            <button
              type="button"
              onClick={() => setIsAuthModalOpen(true)}
              className="btn-secondary text-xs font-mono"
              title="Manage Authentication Session"
            >
              <Key className="w-3.5 h-3.5 text-blue-600" />
              <span className="max-w-[140px] truncate">{currentUser ? currentUser.email : 'Authenticate'}</span>
            </button>

            {/* Swagger Docs External Link */}
            <a
              href="/swagger-ui.html"
              target="_blank"
              rel="noreferrer"
              className="btn-secondary text-xs font-mono hidden sm:inline-flex"
              title="Open OpenAPI & Swagger documentation"
            >
              <span>API Docs</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </a>
          </div>
        </header>

        {/* Scrollable Content Body */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          {healthError && (
            <div className="mb-6 p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-mono flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                <span>Backend connection warning: {healthError}</span>
              </div>
              <button
                type="button"
                onClick={fetchHealth}
                className="underline hover:text-rose-900 font-semibold shrink-0"
              >
                Reconnect
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={fetchUser}
      />
    </div>
  );
};

export default Shell;
