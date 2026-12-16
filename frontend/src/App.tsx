import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  Box,
  Compass,
  CreditCard,
  Layers,
  Menu,
  Radio,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import OverviewView from './components/console/OverviewView';
import TelemetryEvidenceView from './components/console/TelemetryEvidenceView';
import SpatialConvergenceView from './components/console/SpatialConvergenceView';
import RouteBeaconView from './components/console/RouteBeaconView';
import BillingLedgerView from './components/console/BillingLedgerView';
import GovernanceView from './components/console/GovernanceView';
import ArchitectureView from './components/console/ArchitectureView';
import type {
  ConsoleTabId,
  ControlPlaneState,
  VerificationStackItem,
  VnpPublicManifest,
} from './types/console';

const FALLBACK_VERIFICATION_STACK: VerificationStackItem[] = [
  { section: 'Physical measurements', status: 'Disconnected' },
  { section: 'Signed telemetry', status: 'Disconnected' },
  { section: 'Route beacons', status: 'Disconnected' },
  { section: 'Robust scoring', status: 'Disconnected' },
  { section: 'x402 settlement evidence', status: 'Disconnected' },
  { section: 'PGL audit trails', status: 'Disconnected' },
  { section: 'Agent/runtime enforcement', status: 'Auth Required' },
];

const NAV_ITEMS: { id: ConsoleTabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview & Topology', icon: Activity },
  { id: 'telemetry', label: 'Telemetry & Evidence', icon: Radio },
  { id: 'spatial', label: 'Spatial Twin & LUT', icon: Box },
  { id: 'beacon', label: 'Route Beacon & SDK', icon: Compass },
  { id: 'billing', label: 'Billing & Ledger', icon: CreditCard },
  { id: 'governance', label: 'Validators & Audits', icon: ShieldCheck },
  { id: 'architecture', label: 'Architecture & Schema', icon: Layers },
];

const VEKLOM_URL = 'https://veklom.com';

export default function App() {
  const [activeTab, setActiveTab] = useState<ConsoleTabId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [manifest, setManifest] = useState<VnpPublicManifest | null>(null);
  const [verificationStack, setVerificationStack] = useState<VerificationStackItem[]>(
    FALLBACK_VERIFICATION_STACK,
  );
  const [controlState, setControlState] = useState<ControlPlaneState | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchConsoleSnapshot = useCallback(async () => {
    const [manifestRes, stateRes] = await Promise.all([
      fetch('/api/vnp.json', { cache: 'no-store', headers: { Accept: 'application/json' } }),
      fetch('/api/v1/control/state', { cache: 'no-store', headers: { Accept: 'application/json' } }),
    ]);

    const nextManifest = manifestRes.ok
      ? ((await manifestRes.json()) as VnpPublicManifest)
      : null;
    const nextState = stateRes.ok
      ? ((await stateRes.json()) as ControlPlaneState)
      : null;

    return { nextManifest, nextState };
  }, []);

  const loadConsoleData = useCallback(async () => {
    setRefreshing(true);
    try {
      const { nextManifest, nextState } = await fetchConsoleSnapshot();
      if (nextManifest) {
        setManifest(nextManifest);
        if (nextManifest.verification_stack?.length) {
          setVerificationStack(nextManifest.verification_stack);
        }
      }
      if (nextState) {
        setControlState(nextState);
      }
    } catch {
      // Preserve conservative fallback statuses if local bridge is temporarily unavailable.
    } finally {
      setRefreshing(false);
    }
  }, [fetchConsoleSnapshot]);

  useEffect(() => {
    let cancelled = false;
    fetchConsoleSnapshot()
      .then(({ nextManifest, nextState }) => {
        if (cancelled) return;
        if (nextManifest) {
          setManifest(nextManifest);
          if (nextManifest.verification_stack?.length) {
            setVerificationStack(nextManifest.verification_stack);
          }
        }
        if (nextState) {
          setControlState(nextState);
        }
      })
      .catch(() => {
        // Keep conservative fallback statuses.
      });
    return () => {
      cancelled = true;
    };
  }, [fetchConsoleSnapshot]);

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];
  const openIncidents = (controlState?.incidents ?? []).filter((i) => i.status !== 'RESOLVED').length;
  const recentAudit = (controlState?.auditLogs ?? []).slice(0, 5);

  const selectTab = (tab: ConsoleTabId) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#F4F5F7] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar (260px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[264px] lg:shrink-0 border-r border-[#20232B] bg-[#0D0F13] sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-[#20232B]">
          <div className="w-7 h-7 rounded-md bg-[#FFB800] flex items-center justify-center shrink-0">
            <span className="font-bold text-[#140F00] text-sm leading-none">V</span>
          </div>
          <span className="font-bold tracking-tight text-sm text-white whitespace-nowrap">
            Veklom Nexus Protocol
          </span>
        </div>

        <nav aria-label="Operator Console sections" className="p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#FFB800]/12 text-[#FFB800] font-medium'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.03]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'governance' && openIncidents > 0 && (
                  <span className="font-mono text-xs tabular-nums text-rose-400">
                    {openIncidents}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Truthful Session Evidence & Audit Feed */}
        <div className="mt-auto p-4 border-t border-[#20232B] space-y-3 overflow-y-auto scroll-thin max-h-[42vh]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">Evidence &amp; Audit Feed</span>
            <span className="font-mono text-[11px] text-slate-500">
              {manifest?.data_mode === 'live' ? 'LIVE' : 'STRICT'}
            </span>
          </div>
          <div className="space-y-2.5">
            {recentAudit.length === 0 ? (
              <p className="text-xs text-slate-500">Awaiting signed probe or operator events.</p>
            ) : (
              recentAudit.map((entry) => (
                <div key={entry.id} className="pb-2.5 border-b border-[#1A1D24] last:border-b-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-[#FFB800] truncate">{entry.action}</span>
                    <span className="text-slate-600 shrink-0">{entry.hashPayload.slice(0, 6)}</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-snug line-clamp-2">{entry.summary}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-[#0D0F13] border-r border-[#20232B] flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#20232B]">
              <span className="font-bold text-sm text-white">Veklom Nexus Protocol</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile Console sections" className="p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm cursor-pointer ${
                      active
                        ? 'bg-[#FFB800]/12 text-[#FFB800] font-medium'
                        : 'text-slate-300 hover:bg-white/[0.04]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, 1-2 clean single-line actions on right */}
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-[#20232B] bg-[#0A0B0E]/90 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-white cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">Operator Console</span>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-white truncate">{activeNav.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={loadConsoleData}
              disabled={refreshing}
              className="btn-secondary py-2 px-3 text-xs whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Sync Evidence</span>
            </button>
            <a
              href={`${VEKLOM_URL}/vnp/docs`}
              target="_blank"
              rel="noreferrer"
              className="btn-amber py-2 px-3.5 text-xs whitespace-nowrap shrink-0 hidden sm:inline-flex"
            >
              Docs Hub
            </a>
          </div>
        </header>

        {/* Active View Canvas */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-[1360px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              manifest={manifest}
              verificationStack={verificationStack}
              controlState={controlState}
              onNavigate={selectTab}
            />
          )}
          {activeTab === 'telemetry' && (
            <TelemetryEvidenceView
              controlState={controlState}
              onStateUpdated={setControlState}
            />
          )}
          {activeTab === 'spatial' && (
            <SpatialConvergenceView onStateUpdated={setControlState} />
          )}
          {activeTab === 'beacon' && (
            <RouteBeaconView
              controlState={controlState}
              onStateUpdated={setControlState}
            />
          )}
          {activeTab === 'billing' && (
            <BillingLedgerView
              controlState={controlState}
              onStateUpdated={setControlState}
            />
          )}
          {activeTab === 'governance' && (
            <GovernanceView
              controlState={controlState}
              onStateUpdated={setControlState}
            />
          )}
          {activeTab === 'architecture' && <ArchitectureView onNavigate={selectTab} />}
        </main>

        {/* Quiet Footer */}
        <footer className="px-4 sm:px-6 lg:px-8 py-5 border-t border-[#1B1E25] text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>Veklom Nexus Protocol · Methodology v1.0</span>
          <div className="flex items-center gap-5">
            <a href={`${VEKLOM_URL}/vnp/methodology`} target="_blank" rel="noreferrer" className="hover:text-slate-300 transition-colors">
              Methodology
            </a>
            <a href="https://github.com/reprewindai-dev/veklom-vnp" target="_blank" rel="noreferrer" className="hover:text-slate-300 transition-colors">
              GitHub
            </a>
            <a href="mailto:support@veklom.com" className="hover:text-slate-300 transition-colors">
              support@veklom.com
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
