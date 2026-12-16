import React, { useDeferredValue, useState } from 'react';
import { ArrowUpRight, Check, Copy, Search, ShieldAlert, ShieldCheck, Terminal } from 'lucide-react';
import {
  CORE_SERVICES,
  EVENT_FLOW_STEPS,
  HARDENING_CHECKLIST_ITEMS,
  K8S_WORKLOADS,
  KEY_RISKS,
  RELIABILITY_CONTROLS,
  ROADMAP_PHASES,
  RUST_DB_SNIPPET,
  RUST_SQLX_POOL_CONFIG,
  SCHEMA_TABLES,
  SECURITY_HARDENING_MATRIX,
  SQLX_CLI_COMMANDS,
  SQL_MIGRATION_SNIPPET,
  TABLE_UI_MAPPINGS,
  type HardeningChecklistDomain,
} from '../../data/architectureSpec';
import type { ConsoleTabId } from '../../types/console';

interface ArchitectureViewProps {
  onNavigate?: (tab: ConsoleTabId) => void;
}

const CHECKLIST_FILTERS: ('ALL' | HardeningChecklistDomain)[] = [
  'ALL',
  'src/db.rs',
  'SQL Schema & RLS',
  'x402 & Ledger',
  'SSE & Audit',
];

export default function ArchitectureView({ onNavigate }: ArchitectureViewProps) {
  const [planeFilter, setPlaneFilter] = useState<'ALL' | 'Control Plane' | 'Data Plane'>('ALL');
  const [checklistDomain, setChecklistDomain] = useState<'ALL' | HardeningChecklistDomain>('ALL');
  const [tableQuery, setTableQuery] = useState('');
  const deferredTableQuery = useDeferredValue(tableQuery);
  const [domainFilter, setDomainFilter] = useState<string>('ALL');
  const [codeTab, setCodeTab] = useState<'sql' | 'rust'>('sql');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [copiedChecklistId, setCopiedChecklistId] = useState<string | null>(null);

  const filteredChecklist = HARDENING_CHECKLIST_ITEMS.filter(
    (item) => checklistDomain === 'ALL' || item.domain === checklistDomain,
  );
  const enforcedCount = HARDENING_CHECKLIST_ITEMS.filter(
    (item) => item.status === 'ENFORCED_IN_CONSOLE',
  ).length;

  const filteredServices = CORE_SERVICES.filter(
    (s) => planeFilter === 'ALL' || s.plane === planeFilter,
  );

  const filteredTables = SCHEMA_TABLES.filter((t) => {
    const matchesDomain = domainFilter === 'ALL' || t.domain === domainFilter;
    const q = deferredTableQuery.trim().toLowerCase();
    const matchesQuery =
      !q || t.table.toLowerCase().includes(q) || t.purpose.toLowerCase().includes(q);
    return matchesDomain && matchesQuery;
  });

  const activeSnippet = codeTab === 'sql' ? SQL_MIGRATION_SNIPPET : RUST_DB_SNIPPET;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(activeSnippet);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyChecklist = async (id: string, snippet: string) => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedChecklistId(id);
      setTimeout(() => setCopiedChecklistId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-8">
      {/* Concrete Hardening Checklist (src/db.rs & 20260622000000_init_vnp_schema.sql) */}
      <section className="surface-panel p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#20232B] pb-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#FFB800] mt-1 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-white">
                Concrete Hardening Checklist (src/db.rs &amp; 20260622000000_init_vnp_schema.sql)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Actionable migration rules, PgBouncer 1.24+ SQLx safeguards, atomic nonce/budget guards, and SSE sequence reconciliation. {enforcedCount} of {HARDENING_CHECKLIST_ITEMS.length} controls are live-testable in this console.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0B0D11] border border-[#20232B] shrink-0">
            {CHECKLIST_FILTERS.map((domain) => (
              <button
                key={domain}
                type="button"
                onClick={() => setChecklistDomain(domain)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                  checklistDomain === domain
                    ? 'bg-[#FFB800] text-[#140F00]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {domain === 'ALL' ? `All (${HARDENING_CHECKLIST_ITEMS.length})` : domain}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredChecklist.map((item) => {
            const isCopied = copiedChecklistId === item.id;
            return (
              <article key={item.id} className="surface-subtle p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-slate-400">
                      {item.domain} · <span className="text-[#FFB800]">{item.fileTarget}</span>
                    </span>
                    <span
                      className={
                        item.status === 'ENFORCED_IN_CONSOLE'
                          ? 'text-emerald-400 font-semibold'
                          : 'text-amber-300'
                      }
                    >
                      {item.status}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.rationale}</p>
                </div>

                <div className="space-y-2.5">
                  <pre className="p-3 rounded-md bg-[#090B0E] border border-[#1E2129] text-[11px] font-mono text-slate-200 overflow-x-auto scroll-thin leading-relaxed">
                    <code>{item.snippet}</code>
                  </pre>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyChecklist(item.id, item.snippet)}
                      className="btn-secondary text-xs py-1 px-2.5"
                    >
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{isCopied ? 'Copied' : 'Copy Snippet'}</span>
                    </button>
                    {onNavigate && item.targetTab !== 'architecture' && (
                      <button
                        type="button"
                        onClick={() => onNavigate(item.targetTab)}
                        className="btn-secondary text-xs py-1 px-2.5 text-[#FFB800]"
                      >
                        <span>Test Live</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Database Engine ↔ React Console System Integration Map */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Database Engine ↔ Console Integration Map</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Direct alignment between PostgreSQL migration tables (SQLx + Tokio engine) and live interactive panels in the Operator Console.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap">6 core tables mapped</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#20232B] text-slate-500">
                <th className="py-2.5 pr-4 font-medium">PostgreSQL Table</th>
                <th className="py-2.5 pr-4 font-medium">Console Panel</th>
                <th className="py-2.5 pr-4 font-medium">Indexed Fields</th>
                <th className="py-2.5 pr-4 font-medium">Live Connection</th>
                <th className="py-2.5 font-medium text-right">Navigate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1D24]">
              {TABLE_UI_MAPPINGS.map((row) => (
                <tr key={row.table} className="hover:bg-white/[0.02]">
                  <td className="py-3 pr-4 font-mono text-[#FFB800] whitespace-nowrap">{row.table}</td>
                  <td className="py-3 pr-4 font-medium text-white whitespace-nowrap">{row.panelLabel}</td>
                  <td className="py-3 pr-4 font-mono text-slate-400">{row.fields}</td>
                  <td className="py-3 pr-4 text-slate-300 leading-relaxed">{row.connection}</td>
                  <td className="py-3 text-right whitespace-nowrap">
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate(row.targetTab)}
                        className="btn-secondary text-xs py-1 px-2.5"
                      >
                        <span>Open Panel</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Production Hardening & Cross-Layer Security Matrix */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-4">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-[#FFB800] mt-1 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-white">Production Hardening Playbook (7 Stack Controls)</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Cross-layer failure modes across SQLx + PgBouncer, PostgreSQL RLS, x402 v2 settlement races, quantile aggregation, leaderboard locks, and hash-chained audit logs.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap">7 controls codified</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#20232B] text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Stack Layer</th>
                <th className="py-2.5 pr-4 font-medium">Production Failure Mode</th>
                <th className="py-2.5 pr-4 font-medium">Hardened Control</th>
                <th className="py-2.5 font-medium text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1D24]">
              {SECURITY_HARDENING_MATRIX.map((item) => (
                <tr key={item.component} className="hover:bg-white/[0.02]">
                  <td className="py-3 pr-4 font-mono text-[#FFB800] whitespace-nowrap">{item.component}</td>
                  <td className="py-3 pr-4 text-rose-300/90 leading-relaxed">{item.vulnerability}</td>
                  <td className="py-3 pr-4 text-slate-200 leading-relaxed">{item.fix}</td>
                  <td className="py-3 text-right whitespace-nowrap">
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate(item.targetTab)}
                        className="btn-secondary text-xs py-1 px-2.5"
                      >
                        <span>View</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {/* Core Services & Deployment Layers */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#20232B] pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Logical Service Architecture</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Eight core services deployed across Edge Execution (Cloudflare Workers), Regional Application (Kubernetes), and Shared State (PostgreSQL, Redis, Object Storage).
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0D11] border border-[#20232B]">
            {(['ALL', 'Control Plane', 'Data Plane'] as const).map((plane) => (
              <button
                key={plane}
                type="button"
                onClick={() => setPlaneFilter(plane)}
                className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                  planeFilter === plane
                    ? 'bg-[#FFB800] text-[#140F00]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {plane === 'ALL' ? 'All Services (8)' : plane}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#20232B] text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Service</th>
                <th className="py-2.5 pr-4 font-medium">Plane / Layer</th>
                <th className="py-2.5 pr-4 font-medium">Responsibility</th>
                <th className="py-2.5 font-medium">Production Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1D24]">
              {filteredServices.map((svc) => (
                <tr key={svc.name} className="hover:bg-white/[0.02]">
                  <td className="py-3 pr-4 font-medium text-white whitespace-nowrap">{svc.name}</td>
                  <td className="py-3 pr-4 text-slate-400 whitespace-nowrap">
                    <span className={svc.plane === 'Data Plane' ? 'text-[#FFB800]' : 'text-slate-300'}>
                      {svc.plane}
                    </span>
                    {' · '}
                    <span>{svc.layer}</span>
                  </td>
                  <td className="py-3 pr-4 text-slate-300">{svc.responsibility}</td>
                  <td className="py-3 text-slate-400">{svc.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 16-Table Relational Data Model Explorer */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#20232B] pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">PostgreSQL Relational Data Model (16 Tables)</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Time- and region-partitioned telemetry paired with transactional prepaid balances, append-only settlement entries, and Redis route projections.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={tableQuery}
                onChange={(e) => setTableQuery(e.target.value)}
                placeholder="Filter tables..."
                aria-label="Filter database tables"
                className="console-input pl-8 py-1.5 text-xs w-48"
              />
            </div>
            <select
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value)}
              aria-label="Filter tables by domain"
              className="console-input py-1.5 text-xs w-auto"
            >
              <option value="ALL">All Domains</option>
              <option value="Provider & Telemetry">Provider &amp; Telemetry</option>
              <option value="Routing">Routing</option>
              <option value="Commercial & Ledger">Commercial &amp; Ledger</option>
              <option value="Validators & Audit">Validators &amp; Audit</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#20232B] text-slate-500">
                <th className="py-2 pr-4 font-medium">Table</th>
                <th className="py-2 pr-4 font-medium">Domain</th>
                <th className="py-2 pr-4 font-medium">Storage / Partitioning</th>
                <th className="py-2 font-medium">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1D24]">
              {filteredTables.map((row) => (
                <tr key={row.table} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 pr-4 font-mono text-[#FFB800] whitespace-nowrap">{row.table}</td>
                  <td className="py-2.5 pr-4 text-slate-300 whitespace-nowrap">{row.domain}</td>
                  <td className="py-2.5 pr-4 text-slate-400 whitespace-nowrap">{row.partitioning}</td>
                  <td className="py-2.5 text-slate-300">{row.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* SQL Migration & Rust SQLx Connection Engine */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 surface-panel p-6 space-y-4">
          <div className="border-b border-[#20232B] pb-4">
            <h2 className="text-base font-bold text-white">Rust SQLx Pool Specification</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Async PostgreSQL pooling parameters from DbStore::initialize() with embedded compile-time migrations and SELECT 1 health verification.
            </p>
          </div>

          <div className="divide-y divide-[#1D2028]">
            {RUST_SQLX_POOL_CONFIG.map((cfg) => (
              <div key={cfg.param} className="py-3 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="text-slate-200">{cfg.param}</span>
                  <span className="text-[#FFB800] tabular-nums">{cfg.value}</span>
                </div>
                <div className="text-xs text-slate-400">{cfg.purpose}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="xl:col-span-7 surface-panel p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#20232B] pb-4">
            <div>
              <h2 className="text-base font-bold text-white">Migration &amp; Engine Reference</h2>
              <p className="text-xs text-slate-400">
                Inspect canonical SQL schema (20260622000000_init_vnp_schema.sql) and Rust SQLx DbStore (db.rs).
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0D11] border border-[#20232B]">
              <button
                type="button"
                onClick={() => setCodeTab('sql')}
                className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  codeTab === 'sql' ? 'bg-[#FFB800] text-[#140F00]' : 'text-slate-400 hover:text-white'
                }`}
              >
                SQL Migration
              </button>
              <button
                type="button"
                onClick={() => setCodeTab('rust')}
                className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  codeTab === 'rust' ? 'bg-[#FFB800] text-[#140F00]' : 'text-slate-400 hover:text-white'
                }`}
              >
                Rust SQLx (db.rs)
              </button>
            </div>
          </div>

          <div className="relative">
            <pre className="p-4 rounded-lg bg-[#090B0E] border border-[#1E2129] text-xs font-mono text-slate-200 overflow-x-auto max-h-[340px] scroll-thin leading-relaxed">
              <code>{activeSnippet}</code>
            </pre>
            <button
              type="button"
              onClick={handleCopyCode}
              aria-label="Copy schema or engine reference"
              className="btn-secondary absolute top-3 right-3 py-1.5 px-2.5 text-xs"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* SQLx CLI Migration Manager & Offline Compilation Guide */}
      <section className="surface-panel p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-4">
          <div className="flex items-start gap-2.5">
            <Terminal className="w-4 h-4 text-[#FFB800] mt-1 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-white">SQLx CLI Migration &amp; Offline CI Runbook</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Standard sqlx-cli commands for managing _sqlx_migrations and generating sqlx-data.json for SQLX_OFFLINE=true static CI verification.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap">sqlx-cli · postgres</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {SQLX_CLI_COMMANDS.map((item) => {
            const isCopied = copiedCmd === item.command;
            return (
              <div key={item.title} className="surface-subtle p-4 space-y-2.5 flex flex-col justify-between">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{item.title}</span>
                    <span className="text-[11px] font-mono text-[#FFB800]">{item.step}</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.purpose}</p>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-md bg-[#090B0E] border border-[#1E2129] px-3 py-2">
                  <code className="text-xs font-mono text-slate-200 overflow-x-auto whitespace-nowrap scroll-thin">
                    {item.command}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyCommand(item.command)}
                    aria-label={`Copy ${item.title} command`}
                    className="text-slate-400 hover:text-white shrink-0 p-1 cursor-pointer"
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Kubernetes autoscaling/v2 HPA & Reliability Controls */}
      <section className="surface-panel p-6 space-y-5">
        <div className="border-b border-[#20232B] pb-4">
          <h2 className="text-lg font-bold text-white">Kubernetes Autoscaling &amp; Reliability Design</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Horizontal Pod Autoscalers use autoscaling/v2 with queue depth and stream lag treated as first-class signals alongside CPU and memory.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#20232B] text-slate-500">
                <th className="py-2 pr-4 font-medium">Workload</th>
                <th className="py-2 pr-4 font-medium">Scaling Signals</th>
                <th className="py-2 pr-4 font-medium">Resilience Policy</th>
                <th className="py-2 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1D24]">
              {K8S_WORKLOADS.map((w) => (
                <tr key={w.workload} className="hover:bg-white/[0.02]">
                  <td className="py-3 pr-4 font-medium text-white whitespace-nowrap">{w.workload}</td>
                  <td className="py-3 pr-4 font-mono text-slate-300">{w.scalingSignals}</td>
                  <td className="py-3 pr-4 text-slate-300">{w.pdbPolicy}</td>
                  <td className="py-3 text-slate-400">{w.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-[#20232B]">
          {RELIABILITY_CONTROLS.map((ctrl) => (
            <div key={ctrl} className="surface-subtle p-3.5 text-xs text-slate-300 leading-relaxed">
              {ctrl}
            </div>
          ))}
        </div>
      </section>

      {/* Six-Step Event Flow */}
      <section className="surface-panel p-6 space-y-4">
        <div className="border-b border-[#20232B] pb-4">
          <h2 className="text-lg font-bold text-white">End-to-End Protocol Event Flow</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {EVENT_FLOW_STEPS.map((item) => (
            <div key={item.step} className="surface-subtle p-4 space-y-2">
              <div className="text-xs font-mono text-[#FFB800]">
                {item.step}. {item.title}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Delivery Roadmap & Key Risks */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 surface-panel p-6 space-y-4">
          <div className="border-b border-[#20232B] pb-4">
            <h2 className="text-base font-bold text-white">Staged Delivery Roadmap</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              First production slice focuses on five-region probe workers, central ingest API, PostgreSQL + Redis, Route Beacon, Enterprise SDK, Stripe billing, and Operator Console.
            </p>
          </div>
          <div className="divide-y divide-[#1D2028]">
            {ROADMAP_PHASES.map((phase) => (
              <div key={phase.phase} className="py-3.5 space-y-1.5">
                <div className="text-sm font-semibold text-white">
                  <span className="font-mono text-[#FFB800] mr-2">{phase.phase}</span>
                  {phase.title}
                </div>
                <ul className="space-y-1 text-xs text-slate-400">
                  {phase.deliverables.map((d) => (
                    <li key={d}>· {d}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="xl:col-span-5 surface-panel p-6 space-y-4">
          <div className="border-b border-[#20232B] pb-4">
            <h2 className="text-base font-bold text-white">Architectural Risk Mitigations</h2>
          </div>
          <div className="divide-y divide-[#1D2028]">
            {KEY_RISKS.map((item) => (
              <div key={item.risk} className="py-3.5 space-y-1">
                <div className="text-sm font-medium text-white">{item.risk}</div>
                <div className="text-xs text-rose-400">Impact: {item.impact}</div>
                <div className="text-xs text-slate-400 leading-relaxed">Mitigation: {item.mitigation}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
