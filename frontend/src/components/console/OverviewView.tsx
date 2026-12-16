import React, { lazy, Suspense } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { PROBE_REGIONS } from '../../data/architectureSpec';
import type {
  ConsoleTabId,
  ControlPlaneState,
  VerificationStackItem,
  VnpPublicManifest,
} from '../../types/console';

const NetworkTopologyPanel = lazy(() => import('../NetworkTopologyPanel'));

interface OverviewViewProps {
  manifest: VnpPublicManifest | null;
  verificationStack: VerificationStackItem[];
  controlState: ControlPlaneState | null;
  onNavigate: (tab: ConsoleTabId) => void;
}

function statusTone(status: string): string {
  const lower = status.toLowerCase();
  if (lower.includes('disconnected') || lower.includes('fail') || lower.includes('offline')) {
    return 'text-rose-400';
  }
  if (lower.includes('live') || lower.includes('connected')) return 'text-emerald-400';
  if (lower.includes('auth') || lower.includes('partial') || lower.includes('config')) {
    return 'text-amber-400';
  }
  return 'text-rose-400';
}

export default function OverviewView({
  manifest,
  verificationStack,
  controlState,
  onNavigate,
}: OverviewViewProps) {
  const activeNodes = manifest?.topology?.active_nodes ?? 0;
  const expectedNodes = manifest?.topology?.expected_nodes || 5;
  const registeredNodes = manifest?.topology?.registered_nodes ?? 0;
  const probeEvents = controlState?.probeEvents ?? [];
  const openIncidents = (controlState?.incidents ?? []).filter((i) => i.status !== 'RESOLVED').length;
  const leaderboard = controlState?.leaderboard ?? [];

  return (
    <div className="space-y-8">
      {/* KPI Strip — strict truth-first counters */}
      <section aria-label="Protocol summary metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">BYOS Mesh Nodes</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white">
            {activeNodes} <span className="text-sm font-normal text-slate-500">/ {expectedNodes}</span>
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {registeredNodes} registered · {manifest?.data_mode === 'live' ? 'VERIFIED_LIVE' : 'UNVERIFIED'}
          </div>
        </div>

        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">Signed Probe Envelopes</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white">
            {probeEvents.length}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {probeEvents.length > 0 ? 'LOCAL_SESSION · SHA-256 signed' : 'Unmeasured · Awaiting ingest'}
          </div>
        </div>

        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">Active Incidents</div>
          <div className={`text-2xl font-bold font-mono tabular-nums ${openIncidents > 0 ? 'text-rose-400' : 'text-white'}`}>
            {openIncidents}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {openIncidents > 0 ? 'Requires operator triage' : 'No open SLA breaches'}
          </div>
        </div>

        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">Active Route Policy</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#FFB800]">
            v{controlState?.routePolicy.version ?? 1}
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono truncate">
            {controlState?.routePolicy.policyHash ? `hash:${controlState.routePolicy.policyHash}` : 'CONFIGURED'}
          </div>
        </div>
      </section>

      {/* Control Plane vs Data Plane Split + Verification Stack */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 surface-panel p-6 flex flex-col justify-between gap-6">
          <div className="space-y-2">
            <div className="text-xs text-slate-400">
              VNP Methodology v1.0 · Separation of Concerns
            </div>
            <h2 className="text-xl font-bold text-white tracking-tight">
              Control Plane &amp; Data Plane Fabric
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed max-w-2xl">
              VNP isolates slow-moving governance, onboarding, scoring, billing, and dispute resolution in the
              control plane from millisecond-sensitive telemetry ingest, Redis-cached route beacons, and SDK
              decisions in the data plane.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#20232B]">
            <div className="space-y-2 pt-3">
              <div className="text-sm font-semibold text-white">Control Plane</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Owns provider registration, signed route policies, scoring windows, permissioned validator quorum,
                append-only ledger accounting, and incident review backed by PostgreSQL.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('architecture')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#FFB800] hover:text-[#FFC733] pt-1 cursor-pointer"
              >
                Inspect 16-table schema &amp; services <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-2 pt-3 md:border-l md:border-[#20232B] md:pl-4">
              <div className="text-sm font-semibold text-white">Data Plane</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Executes five-region Cloudflare Worker probes, validates signed ingest envelopes, publishes hot
                route snapshots via Redis, and emits billable usage events with low latency.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('telemetry')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#FFB800] hover:text-[#FFC733] pt-1 cursor-pointer"
              >
                Submit signed probe evidence <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 5-Region Probe Footprint Table */}
          <div className="pt-4 border-t border-[#20232B]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">Five-Region Probe Worker Footprint</h3>
              <span className="text-xs text-slate-500">Cloudflare Workers Cron · TARGET</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#20232B] text-slate-500">
                    <th className="py-2 pr-4 font-medium">Region</th>
                    <th className="py-2 pr-4 font-medium">Code</th>
                    <th className="py-2 pr-4 font-medium text-right">Session Probes</th>
                    <th className="py-2 font-medium text-right">Latest Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1D24]">
                  {PROBE_REGIONS.map((region) => {
                    const regionalProbes = probeEvents.filter((e) => e.region === region.id);
                    const latest = regionalProbes[0];
                    return (
                      <tr key={region.id} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 pr-4 text-slate-200 font-medium whitespace-nowrap">{region.label}</td>
                        <td className="py-2.5 pr-4 font-mono text-slate-400 whitespace-nowrap">{region.id}</td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums text-right text-slate-300">
                          {regionalProbes.length}
                        </td>
                        <td className="py-2.5 font-mono tabular-nums text-right text-slate-400">
                          {latest ? `${latest.totalLatencyMs.toFixed(1)} ms` : 'Unmeasured'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* VNP v1.0 Verification Stack — directly hydrated from /api/vnp.json */}
        <div className="xl:col-span-5 surface-panel p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-lg font-bold text-white">VNP v1.0 Verification Stack</h2>
              <span className="text-xs font-mono text-slate-500">/api/vnp.json</span>
            </div>
            <p className="text-xs text-slate-400 mb-5">
              Derived directly from backend evidence. Unconnected subsystems remain conservatively reported.
            </p>

            <div className="divide-y divide-[#1D2028] border-t border-b border-[#1D2028]">
              {verificationStack.map((item) => (
                <div key={item.section} className="py-3 flex items-center justify-between gap-4 text-sm">
                  <span className="text-slate-200">{item.section}</span>
                  <span className={`font-mono text-xs font-medium whitespace-nowrap ${statusTone(item.status)}`}>
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Performance Leaderboard Snapshot (from SQL trigger logic) */}
          <div className="pt-2">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-white">Performance Leaderboard</h3>
              <span className="text-xs text-slate-500">
                {leaderboard.length > 0 ? 'LOCAL_SESSION' : 'Unmeasured'}
              </span>
            </div>
            {leaderboard.length === 0 ? (
              <div className="surface-subtle p-4 text-xs text-slate-400 flex items-center justify-between gap-3">
                <span>No measured APIs yet. Ingest a signed probe envelope to trigger deterministic ranking.</span>
                <button
                  type="button"
                  onClick={() => onNavigate('telemetry')}
                  className="btn-secondary text-xs py-1.5 px-3 shrink-0"
                >
                  Ingest Probe
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#1D2028] surface-subtle px-3">
                {leaderboard.slice(0, 4).map((row) => (
                  <div key={row.providerId} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="text-slate-200 font-medium truncate">
                        #{row.rankIndex} {row.apiName}
                      </div>
                      <div className="text-slate-500 font-mono truncate">
                        p99 {row.p99LatencyMs}ms · {row.uptimePercent}% uptime · {row.bestPerformingRegion}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums font-semibold text-[#FFB800] shrink-0">
                      {row.compositeScore.toFixed(1)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Embedded Live BYOS Topology Surface (interactive, full width) */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Live BYOS Gateway &amp; Settlement Topology</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Proxies /api/v1/beacon/topology and /api/v1/x402/config without inventing nodes or ledger volume.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">BACKEND VIEW · STRICT MODE</span>
        </div>

        <Suspense fallback={<div className="h-[520px] rounded-xl bg-[#0D0F13] animate-pulse" />}>
          <NetworkTopologyPanel />
        </Suspense>
      </section>
    </div>
  );
}
