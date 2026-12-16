import React, { useState } from 'react';
import { Check, Copy, Play } from 'lucide-react';
import type { ControlPlaneState, RoutePolicyWeights } from '../../types/console';

interface RouteBeaconViewProps {
  controlState: ControlPlaneState | null;
  onStateUpdated: (nextState: ControlPlaneState) => void;
}

interface EndpointCheckResult {
  endpoint: string;
  status: number | null;
  latencyMs: number;
  ok: boolean;
}

const DIAGNOSTIC_ENDPOINTS = [
  '/health',
  '/ready',
  '/protocol.json',
  '/api/vnp.json',
  '/api/v1/beacon/topology',
  '/api/v1/x402/config',
];

export default function RouteBeaconView({
  controlState,
  onStateUpdated,
}: RouteBeaconViewProps) {
  const activePolicy = controlState?.routePolicy;

  const [policyName, setPolicyName] = useState(activePolicy?.name ?? 'default-enterprise-failover');
  const [weights, setWeights] = useState<RoutePolicyWeights>(
    activePolicy?.weights ?? {
      p99Latency: 35,
      uptimeConfidence: 35,
      priceEligibility: 15,
      securityPosture: 15,
    },
  );
  const [minUptimePct, setMinUptimePct] = useState(String(activePolicy?.minUptimePct ?? 99.9));
  const [maxLatencyMs, setMaxLatencyMs] = useState(String(activePolicy?.maxLatencyMs ?? 250));
  const [failoverEnabled, setFailoverEnabled] = useState(activePolicy?.failoverEnabled ?? true);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [sdkLang, setSdkLang] = useState<'python' | 'typescript'>('python');
  const [copiedSdk, setCopiedSdk] = useState(false);

  const [checks, setChecks] = useState<EndpointCheckResult[]>([]);
  const [runningChecks, setRunningChecks] = useState(false);

  const totalRaw =
    weights.p99Latency +
    weights.uptimeConfidence +
    weights.priceEligibility +
    weights.securityPosture;

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    try {
      const response = await fetch('/api/v1/beacon/policy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: policyName,
          weights,
          minUptimePct: Number(minUptimePct),
          maxLatencyMs: Number(maxLatencyMs),
          failoverEnabled,
        }),
      });
      const payload = await response.json();
      if (response.ok && payload.state) {
        onStateUpdated(payload.state);
        if (payload.policy) {
          setPolicyName(payload.policy.name);
          setWeights(payload.policy.weights);
          setMinUptimePct(String(payload.policy.minUptimePct));
          setMaxLatencyMs(String(payload.policy.maxLatencyMs));
          setFailoverEnabled(payload.policy.failoverEnabled);
        }
        setSaveMessage(
          `Published policy v${payload.policy.version} (hash:${payload.policy.policyHash}). Weights normalized to 100%.`,
        );
      } else {
        setSaveMessage(payload.error || 'Could not save policy.');
      }
    } catch {
      setSaveMessage('Network error while publishing route policy.');
    } finally {
      setSaving(false);
    }
  };

  const runDiagnostics = async () => {
    setRunningChecks(true);
    const results: EndpointCheckResult[] = [];
    for (const endpoint of DIAGNOSTIC_ENDPOINTS) {
      const started = performance.now();
      try {
        const res = await fetch(endpoint, { cache: 'no-store' });
        results.push({
          endpoint,
          status: res.status,
          latencyMs: Math.round(performance.now() - started),
          ok: res.ok,
        });
      } catch {
        results.push({
          endpoint,
          status: null,
          latencyMs: Math.round(performance.now() - started),
          ok: false,
        });
      }
    }
    setChecks(results);
    setRunningChecks(false);
  };

  const version = activePolicy?.version ?? 1;
  const policyHash = activePolicy?.policyHash ?? 'unhashed';

  const pythonSnippet = `from veklom_vnp import RouteBeaconClient, RoutePolicy

client = RouteBeaconClient(
    beacon_url="https://api.veklom.com/api/v1/beacon/topology",
    policy=RoutePolicy(
        name="${policyName}",
        version=${version},
        policy_hash="${policyHash}",
        weights={
            "p99_latency": ${weights.p99Latency},
            "uptime_confidence": ${weights.uptimeConfidence},
            "price_eligibility": ${weights.priceEligibility},
            "security_posture": ${weights.securityPosture},
        },
        min_uptime_pct=${minUptimePct},
        max_latency_ms=${maxLatencyMs},
        failover_enabled=${failoverEnabled ? 'True' : 'False'},
    ),
    local_cache_ttl_sec=15,
)

decision = client.select_route(region="us-east")
client.emit_usage_event(route_id=decision.route_id, status_code=200)`;

  const tsSnippet = `import { RouteBeaconClient } from "@veklom/vnp-sdk";

const client = new RouteBeaconClient({
  beaconUrl: "https://api.veklom.com/api/v1/beacon/topology",
  localCacheTtlMs: 15_000,
  policy: {
    name: "${policyName}",
    version: ${version},
    policyHash: "${policyHash}",
    weights: {
      p99Latency: ${weights.p99Latency},
      uptimeConfidence: ${weights.uptimeConfidence},
      priceEligibility: ${weights.priceEligibility},
      securityPosture: ${weights.securityPosture},
    },
    minUptimePct: ${minUptimePct},
    maxLatencyMs: ${maxLatencyMs},
    failoverEnabled: ${failoverEnabled},
  },
});

const route = await client.selectRoute({ region: "us-east" });
await client.emitUsageEvent({ routeId: route.id, statusCode: 200 });`;

  const activeSnippet = sdkLang === 'python' ? pythonSnippet : tsSnippet;

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(activeSnippet);
      setCopiedSdk(true);
      setTimeout(() => setCopiedSdk(false), 1800);
    } catch {
      // Clipboard unavailable in restricted frame
    }
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Weighted Policy Surface Editor */}
        <section className="xl:col-span-6 surface-panel p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-[#20232B] pb-4">
            <div>
              <h2 className="text-lg font-bold text-white">Weighted Route Policy Surface</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Interactive weights compile into a versioned, hashed policy definition consumed by the Route Beacon and Enterprise SDK.
              </p>
            </div>
            <span className="text-xs font-mono text-[#FFB800]">v{version}</span>
          </div>

          <form onSubmit={handleSavePolicy} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-400">Policy Identifier</span>
              <input
                type="text"
                value={policyName}
                onChange={(e) => setPolicyName(e.target.value)}
                className="console-input font-mono"
                required
              />
            </label>

            <div className="space-y-4 pt-1">
              {(
                [
                  ['p99Latency', 'p99 Latency Weight'],
                  ['uptimeConfidence', 'Uptime Confidence Weight'],
                  ['priceEligibility', 'Price Eligibility Weight'],
                  ['securityPosture', 'Security Posture Weight'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor={`weight-${key}`} className="text-slate-300">
                      {label}
                    </label>
                    <span className="font-mono tabular-nums text-white">{weights[key]}%</span>
                  </div>
                  <input
                    id={`weight-${key}`}
                    type="range"
                    min={0}
                    max={100}
                    value={weights[key]}
                    onChange={(e) =>
                      setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                    }
                    className="w-full accent-[#FFB800] cursor-pointer"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#20232B]">
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Minimum Uptime Threshold (%)</span>
                <input
                  type="number"
                  min={90}
                  max={100}
                  step="0.05"
                  value={minUptimePct}
                  onChange={(e) => setMinUptimePct(e.target.value)}
                  className="console-input font-mono tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Maximum Latency Ceiling (ms)</span>
                <input
                  type="number"
                  min={20}
                  max={10000}
                  value={maxLatencyMs}
                  onChange={(e) => setMaxLatencyMs(e.target.value)}
                  className="console-input font-mono tabular-nums"
                />
              </label>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={failoverEnabled}
                onChange={(e) => setFailoverEnabled(e.target.checked)}
                className="accent-[#FFB800] w-4 h-4 rounded"
              />
              Enable policy-aware circuit breaker &amp; automatic regional failover
            </label>

            {saveMessage && (
              <div
                role="status"
                className="text-xs px-3 py-2 rounded-lg border bg-emerald-950/30 border-emerald-500/30 text-emerald-300"
              >
                {saveMessage}
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                Raw total: {totalRaw}% (auto-normalized on publish)
              </span>
              <button type="submit" disabled={saving} className="btn-amber">
                {saving ? 'Publishing...' : 'Publish Policy Version'}
              </button>
            </div>
          </form>
        </section>

        {/* Enterprise SDK Generator */}
        <section className="xl:col-span-6 surface-panel p-6 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#20232B] pb-4">
              <div>
                <h2 className="text-lg font-bold text-white">Enterprise Routing SDK</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Synchronized with policy v{version} · short-TTL local health cache &amp; usage emission.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0D11] border border-[#20232B]">
                <button
                  type="button"
                  onClick={() => setSdkLang('python')}
                  className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    sdkLang === 'python' ? 'bg-[#FFB800] text-[#140F00]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Python
                </button>
                <button
                  type="button"
                  onClick={() => setSdkLang('typescript')}
                  className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    sdkLang === 'typescript' ? 'bg-[#FFB800] text-[#140F00]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  TypeScript
                </button>
              </div>
            </div>

            <div className="relative">
              <pre className="p-4 rounded-lg bg-[#090B0E] border border-[#1E2129] text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
                <code>{activeSnippet}</code>
              </pre>
              <button
                type="button"
                onClick={copySnippet}
                aria-label="Copy SDK code"
                className="btn-secondary absolute top-3 right-3 py-1.5 px-2.5 text-xs"
              >
                {copiedSdk ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSdk ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-[#20232B] text-xs">
            <div>
              <div className="text-slate-500">Cache Strategy</div>
              <div className="text-slate-200 font-medium mt-0.5">Redis + 15s Local TTL</div>
            </div>
            <div>
              <div className="text-slate-500">Request Envelopes</div>
              <div className="text-slate-200 font-medium mt-0.5">Optional Ed25519 Signed</div>
            </div>
            <div>
              <div className="text-slate-500">Policy Hash</div>
              <div className="text-slate-200 font-mono mt-0.5">{policyHash}</div>
            </div>
          </div>
        </section>
      </div>

      {/* Live Control & Beacon Endpoint Diagnostics */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#20232B] pb-4">
          <div>
            <h2 className="text-base font-bold text-white">Live Endpoint Diagnostics</h2>
            <p className="text-xs text-slate-400">
              Executes real HTTP requests against the active local Node bridge and proxied BYOS routes.
            </p>
          </div>
          <button
            type="button"
            onClick={runDiagnostics}
            disabled={runningChecks}
            className="btn-secondary"
          >
            <Play className="w-3.5 h-3.5 text-[#FFB800]" />
            <span>{runningChecks ? 'Running Checks...' : 'Run Live Endpoint Check'}</span>
          </button>
        </div>

        {checks.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            Click &ldquo;Run Live Endpoint Check&rdquo; to measure live response codes and round-trip latency for all six VNP endpoints.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2 pr-4 font-medium">Endpoint</th>
                  <th className="py-2 pr-4 font-medium text-right">HTTP Status</th>
                  <th className="py-2 pr-4 font-medium text-right">Measured RTT</th>
                  <th className="py-2 font-medium text-right">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {checks.map((item) => (
                  <tr key={item.endpoint}>
                    <td className="py-2.5 pr-4 font-mono text-slate-200">{item.endpoint}</td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-right text-slate-300">
                      {item.status ?? 'ERR'}
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-right text-slate-300">
                      {item.latencyMs} ms
                    </td>
                    <td className={`py-2.5 font-mono text-right ${item.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {item.ok ? 'VERIFIED_LIVE' : 'FAILED'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
