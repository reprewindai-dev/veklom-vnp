import React, { useEffect, useRef, useState } from 'react';
import { PROBE_REGIONS } from '../../data/architectureSpec';
import type { ControlPlaneState, ProbeRegionId, SignedProbeEnvelope } from '../../types/console';

const RING_BUFFER_CAPACITY = 64;
const EMPTY_PROBES: SignedProbeEnvelope[] = [];

interface TelemetryEvidenceViewProps {
  controlState: ControlPlaneState | null;
  onStateUpdated: (nextState: ControlPlaneState) => void;
}

export default function TelemetryEvidenceView({
  controlState,
  onStateUpdated,
}: TelemetryEvidenceViewProps) {
  const providers = controlState?.providers ?? [];
  const probeEvents = controlState?.probeEvents ?? EMPTY_PROBES;
  const leaderboard = controlState?.leaderboard ?? [];

  // Probe Envelope Form State
  const [selectedProviderId, setSelectedProviderId] = useState<string>(providers[0]?.id ?? 'prov_veklom_core');
  const [probeRegion, setProbeRegion] = useState<ProbeRegionId>('us-east');
  const [workerId, setWorkerId] = useState('cf-worker-us-east-01');
  const [dnsMs, setDnsMs] = useState('11');
  const [tcpMs, setTcpMs] = useState('16');
  const [tlsMs, setTlsMs] = useState('24');
  const [ttfbMs, setTtfbMs] = useState('58');
  const [httpStatus, setHttpStatus] = useState('200');
  const [failureReason, setFailureReason] = useState('');
  const [probeFeedback, setProbeFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [submittingProbe, setSubmittingProbe] = useState(false);

  // Provider Onboarding Form State
  const [providerName, setProviderName] = useState('');
  const [apiName, setApiName] = useState('');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [authMethod, setAuthMethod] = useState<'signed-envelope' | 'mtls' | 'bearer'>('signed-envelope');
  const [slaLatencyMs, setSlaLatencyMs] = useState('220');
  const [priceClass, setPriceClass] = useState<'standard' | 'priority' | 'enterprise'>('enterprise');
  const [x402Compliant, setX402Compliant] = useState(false);
  const [selectedRegions, setSelectedRegions] = useState<ProbeRegionId[]>(['us-east', 'eu-west']);
  const [providerFeedback, setProviderFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [submittingProvider, setSubmittingProvider] = useState(false);

  const providerById = new Map(providers.map((p) => [p.id, p]));
  const chronologicalProbes = [...probeEvents].reverse().slice(-24);
  const activeProviderSla = providerById.get(selectedProviderId)?.slaLatencyMs ?? providers[0]?.slaLatencyMs ?? 250;

  // Pre-allocated Float32Array ring buffer painted via requestAnimationFrame (zero React reconciliation on bursts)
  const ringBufferRef = useRef<Float32Array>(new Float32Array(RING_BUFFER_CAPACITY));
  const ringCountRef = useRef<number>(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const buffer = ringBufferRef.current;
    const ordered = [...probeEvents].reverse().slice(-RING_BUFFER_CAPACITY);
    buffer.fill(0);
    for (let i = 0; i < ordered.length; i += 1) {
      buffer[i] = ordered[i].totalLatencyMs;
    }
    ringCountRef.current = ordered.length;

    const canvas = canvasRef.current;
    if (!canvas || ordered.length === 0) return;

    const frameId = requestAnimationFrame(() => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      let maxMs = Math.max(activeProviderSla * 1.15, 100);
      for (let i = 0; i < ringCountRef.current; i += 1) {
        if (buffer[i] > maxMs) maxMs = buffer[i];
      }

      // SLA ceiling line
      const slaY = h - 6 - (activeProviderSla / maxMs) * (h - 12);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, slaY);
      ctx.lineTo(w, slaY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ring-buffer bars
      const slotW = w / RING_BUFFER_CAPACITY;
      for (let i = 0; i < ringCountRef.current; i += 1) {
        const val = buffer[i];
        const barH = Math.max(2, (val / maxMs) * (h - 10));
        ctx.fillStyle = val > activeProviderSla ? '#F43F5E' : '#FFB800';
        ctx.fillRect(i * slotW + 1, h - barH - 2, Math.max(2, slotW - 2), barH);
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [probeEvents, activeProviderSla]);

  const toggleRegion = (region: ProbeRegionId) => {
    setSelectedRegions((prev) =>
      prev.includes(region) ? prev.filter((r) => r !== region) : [...prev, region],
    );
  };

  const handleIngestProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    setProbeFeedback(null);
    setSubmittingProbe(true);
    try {
      const response = await fetch('/api/v1/ingest/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: selectedProviderId || providers[0]?.id,
          region: probeRegion,
          workerId,
          dnsMs: Number(dnsMs),
          tcpMs: Number(tcpMs),
          tlsMs: Number(tlsMs),
          ttfbMs: Number(ttfbMs),
          httpStatus: Number(httpStatus),
          failureReason: failureReason.trim() || null,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setProbeFeedback({ type: 'error', text: payload.error || 'Failed to ingest probe envelope.' });
        return;
      }
      if (payload.state) onStateUpdated(payload.state);
      const incidentNote = payload.incident
        ? ` Auto-opened ${payload.incident.severity} incident (${payload.incident.id}).`
        : '';
      setProbeFeedback({
        type: 'ok',
        text: `Signed envelope ${payload.envelope.id} persisted (sha256:${payload.envelope.digestSha256.slice(0, 12)}).${incidentNote}`,
      });
      setFailureReason('');
    } catch {
      setProbeFeedback({ type: 'error', text: 'Network error communicating with Telemetry Ingest API.' });
    } finally {
      setSubmittingProbe(false);
    }
  };

  const handleRegisterProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setProviderFeedback(null);
    setSubmittingProvider(true);
    try {
      const response = await fetch('/api/v1/control/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerName,
          apiName,
          endpointUrl,
          regions: selectedRegions,
          authMethod,
          slaLatencyMs: Number(slaLatencyMs),
          priceClass,
          x402Compliant,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setProviderFeedback({ type: 'error', text: payload.error || 'Failed to register provider.' });
        return;
      }
      if (payload.state) onStateUpdated(payload.state);
      if (payload.provider?.id) setSelectedProviderId(payload.provider.id);
      setProviderFeedback({
        type: 'ok',
        text: `Registered ${payload.provider.apiName} (${payload.provider.apiDid}).`,
      });
      setProviderName('');
      setApiName('');
      setEndpointUrl('');
    } catch {
      setProviderFeedback({ type: 'error', text: 'Network error communicating with Control Plane API.' });
    } finally {
      setSubmittingProvider(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Signed Probe Event Envelope Submission */}
        <section className="xl:col-span-7 surface-panel p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-4">
            <div>
              <h2 className="text-lg font-bold text-white">Ingest Signed Probe Envelope</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Posts a 4-phase network timing envelope (DNS, TCP, TLS, TTFB) to /api/v1/ingest/probe, signs with SHA-256, and triggers SLA breach detection.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0">probe_events · LOCAL_SESSION</span>
          </div>

          <form onSubmit={handleIngestProbe} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Target API</span>
                <select
                  value={selectedProviderId}
                  onChange={(e) => setSelectedProviderId(e.target.value)}
                  className="console-input"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.apiName} (SLA {p.slaLatencyMs}ms)
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Probe Region</span>
                <select
                  value={probeRegion}
                  onChange={(e) => {
                    const next = e.target.value as ProbeRegionId;
                    setProbeRegion(next);
                    setWorkerId(`cf-worker-${next}-01`);
                  }}
                  className="console-input"
                >
                  {PROBE_REGIONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label} ({r.id})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">DNS (ms)</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={dnsMs}
                  onChange={(e) => setDnsMs(e.target.value)}
                  className="console-input font-mono tabular-nums"
                  required
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">TCP (ms)</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={tcpMs}
                  onChange={(e) => setTcpMs(e.target.value)}
                  className="console-input font-mono tabular-nums"
                  required
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">TLS (ms)</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={tlsMs}
                  onChange={(e) => setTlsMs(e.target.value)}
                  className="console-input font-mono tabular-nums"
                  required
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">TTFB (ms)</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={ttfbMs}
                  onChange={(e) => setTtfbMs(e.target.value)}
                  className="console-input font-mono tabular-nums"
                  required
                />
              </label>
              <label className="block space-y-1.5 col-span-2 sm:col-span-1">
                <span className="text-xs text-slate-400">HTTP Status</span>
                <input
                  type="number"
                  min={100}
                  max={599}
                  value={httpStatus}
                  onChange={(e) => setHttpStatus(e.target.value)}
                  className="console-input font-mono tabular-nums"
                  required
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Worker Identity</span>
                <input
                  type="text"
                  value={workerId}
                  onChange={(e) => setWorkerId(e.target.value)}
                  className="console-input font-mono"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Transport Failure Reason (optional)</span>
                <input
                  type="text"
                  value={failureReason}
                  onChange={(e) => setFailureReason(e.target.value)}
                  placeholder="Leave blank if healthy"
                  className="console-input"
                />
              </label>
            </div>

            {probeFeedback && (
              <div
                role="status"
                className={`text-xs px-3 py-2 rounded-lg border ${
                  probeFeedback.type === 'ok'
                    ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
                }`}
              >
                {probeFeedback.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                Total envelope latency:{' '}
                {(
                  (Number(dnsMs) || 0) +
                  (Number(tcpMs) || 0) +
                  (Number(tlsMs) || 0) +
                  (Number(ttfbMs) || 0)
                ).toFixed(1)}{' '}
                ms
              </div>
              <button type="submit" disabled={submittingProbe} className="btn-amber">
                {submittingProbe ? 'Signing Envelope...' : 'Sign & Ingest Probe'}
              </button>
            </div>
          </form>
        </section>

        {/* Provider Onboarding Form */}
        <section className="xl:col-span-5 surface-panel p-6 space-y-5">
          <div className="border-b border-[#20232B] pb-4">
            <h2 className="text-lg font-bold text-white">Provider Onboarding</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Registers a seller API in Control Plane API (providers / api_state) with regional probe targets and SLA ceiling.
            </p>
          </div>

          <form onSubmit={handleRegisterProvider} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Provider Name</span>
                <input
                  type="text"
                  value={providerName}
                  onChange={(e) => setProviderName(e.target.value)}
                  placeholder="e.g. Acme Inference"
                  className="console-input"
                  required
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">API Product Name</span>
                <input
                  type="text"
                  value={apiName}
                  onChange={(e) => setApiName(e.target.value)}
                  placeholder="e.g. Inference Router v2"
                  className="console-input"
                  required
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-slate-400">Health Check Endpoint URL</span>
              <input
                type="url"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder="https://api.provider.com/health"
                className="console-input font-mono"
                required
              />
            </label>

            <div className="grid grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Auth Shape</span>
                <select
                  value={authMethod}
                  onChange={(e) => setAuthMethod(e.target.value as 'signed-envelope' | 'mtls' | 'bearer')}
                  className="console-input"
                >
                  <option value="signed-envelope">Signed</option>
                  <option value="mtls">mTLS</option>
                  <option value="bearer">Bearer</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">SLA (ms)</span>
                <input
                  type="number"
                  min={10}
                  max={30000}
                  value={slaLatencyMs}
                  onChange={(e) => setSlaLatencyMs(e.target.value)}
                  className="console-input font-mono tabular-nums"
                  required
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Price Class</span>
                <select
                  value={priceClass}
                  onChange={(e) => setPriceClass(e.target.value as 'standard' | 'priority' | 'enterprise')}
                  className="console-input"
                >
                  <option value="standard">Standard</option>
                  <option value="priority">Priority</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </label>
            </div>

            <fieldset className="space-y-1.5">
              <legend className="text-xs text-slate-400">Scheduled Probe Regions</legend>
              <div className="flex flex-wrap gap-2">
                {PROBE_REGIONS.map((r) => {
                  const active = selectedRegions.includes(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => toggleRegion(r.id)}
                      aria-pressed={active}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FFB800]/15 text-[#FFB800] border border-[#FFB800]/40'
                          : 'bg-[#0B0D11] text-slate-400 border border-[#262A34] hover:text-slate-200'
                      }`}
                    >
                      {r.id}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={x402Compliant}
                onChange={(e) => setX402Compliant(e.target.checked)}
                className="accent-[#FFB800] w-4 h-4 rounded"
              />
              Verify x402 v2 wire compliance (PAYMENT-* headers, CAIP-2 eip155:8453)
            </label>

            {providerFeedback && (
              <div
                role="status"
                className={`text-xs px-3 py-2 rounded-lg border ${
                  providerFeedback.type === 'ok'
                    ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
                }`}
              >
                {providerFeedback.text}
              </div>
            )}

            <button type="submit" disabled={submittingProvider} className="btn-secondary w-full">
              {submittingProvider ? 'Registering...' : 'Register API Endpoint'}
            </button>
          </form>
        </section>
      </div>

      {/* Observed Regional Latency Drift Chart (regional_telemetry) */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-3">
          <div>
            <h2 className="text-base font-bold text-white">Observed Regional Latency Drift</h2>
            <p className="text-xs text-slate-400">
              Plots raw signed probe envelopes chronologically against the SLA ceiling (never averaging scalar percentiles across regions; multi-window rollups require mergeable t-digest / DDSketch sketches).
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
            {chronologicalProbes.length} observed samples · SLA {activeProviderSla}ms
          </span>
        </div>

        {chronologicalProbes.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            Unmeasured — ingest signed probe envelopes above to plot observed latency drift.
          </div>
        ) : (
          (() => {
            const chartW = 760;
            const chartH = 210;
            const padL = 48;
            const padR = 20;
            const padT = 18;
            const padB = 28;
            const innerW = chartW - padL - padR;
            const innerH = chartH - padT - padB;
            const maxVal = Math.max(
              activeProviderSla * 1.15,
              ...chronologicalProbes.map((p) => p.totalLatencyMs),
              100,
            );
            const yFor = (ms: number) => padT + innerH - (ms / maxVal) * innerH;
            const xFor = (idx: number) =>
              chronologicalProbes.length === 1
                ? padL + innerW / 2
                : padL + (idx / (chronologicalProbes.length - 1)) * innerW;

            const totalPoints = chronologicalProbes
              .map((p, idx) => `${xFor(idx).toFixed(1)},${yFor(p.totalLatencyMs).toFixed(1)}`)
              .join(' ');
            const ttfbPoints = chronologicalProbes
              .map((p, idx) => `${xFor(idx).toFixed(1)},${yFor(p.ttfbMs).toFixed(1)}`)
              .join(' ');
            const slaY = yFor(activeProviderSla);

            return (
              <div className="space-y-2">
                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    role="img"
                    aria-label="Observed regional latency drift chart"
                    className="w-full min-w-[540px] h-[210px]"
                  >
                    {[0, 0.5, 1].map((ratio) => {
                      const val = Math.round(maxVal * ratio);
                      const y = yFor(val);
                      return (
                        <g key={ratio}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={chartW - padR}
                            y2={y}
                            stroke="#1D2028"
                            strokeWidth="1"
                          />
                          <text
                            x={padL - 8}
                            y={y + 4}
                            textAnchor="end"
                            fill="#64748B"
                            fontSize="10"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {val}ms
                          </text>
                        </g>
                      );
                    })}

                    <line
                      x1={padL}
                      y1={slaY}
                      x2={chartW - padR}
                      y2={slaY}
                      stroke="#F43F5E"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={chartW - padR}
                      y={slaY - 5}
                      textAnchor="end"
                      fill="#FB7185"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      SLA {activeProviderSla}ms
                    </text>

                    {chronologicalProbes.length > 1 && (
                      <>
                        <polyline
                          fill="none"
                          stroke="#38BDF8"
                          strokeWidth="1.5"
                          strokeOpacity="0.85"
                          points={ttfbPoints}
                        />
                        <polyline
                          fill="none"
                          stroke="#FFB800"
                          strokeWidth="2.25"
                          points={totalPoints}
                        />
                      </>
                    )}

                    {chronologicalProbes.map((p, idx) => {
                      const cx = xFor(idx);
                      const cy = yFor(p.totalLatencyMs);
                      const breached = p.httpStatus >= 500 || p.totalLatencyMs > activeProviderSla;
                      return (
                        <g key={p.id}>
                          <circle
                            cx={cx}
                            cy={cy}
                            r="4"
                            fill={breached ? '#F43F5E' : '#FFB800'}
                            stroke="#0A0B0E"
                            strokeWidth="1.5"
                          >
                            <title>
                              {`${p.id} · ${p.region} · Total ${p.totalLatencyMs}ms (TTFB ${p.ttfbMs}ms) · HTTP ${p.httpStatus}`}
                            </title>
                          </circle>
                          <text
                            x={cx}
                            y={chartH - 8}
                            textAnchor="middle"
                            fill="#64748B"
                            fontSize="10"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            #{idx + 1}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-4 text-xs font-mono text-slate-400">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="text-[#FFB800]">— Total Latency (DNS+TCP+TLS+TTFB)</span>
                    <span className="text-sky-400">— TTFB Component</span>
                    <span className="text-rose-400">-- SLA Ceiling ({activeProviderSla}ms)</span>
                  </div>
                  <span className="text-slate-500">Float32Array({RING_BUFFER_CAPACITY}) · rAF canvas buffer</span>
                </div>
                <div className="surface-subtle p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-[11px] font-mono text-slate-400 space-y-0.5 shrink-0">
                    <div className="text-slate-200">Ring-Buffer Burst Strip</div>
                    <div className="tabular-nums text-slate-500">
                      {Math.min(probeEvents.length, RING_BUFFER_CAPACITY)} / {RING_BUFFER_CAPACITY} slots · latest {chronologicalProbes[chronologicalProbes.length - 1]?.totalLatencyMs}ms
                    </div>
                  </div>
                  <canvas
                    ref={canvasRef}
                    width={448}
                    height={44}
                    aria-label="Float32Array ring buffer latency strip"
                    className="w-full sm:w-[448px] h-[44px] rounded bg-[#090B0E] border border-[#1E2129]"
                  />
                </div>
              </div>
            );
          })()
        )}
      </section>

      {/* Deterministic Performance Leaderboard Table */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-3">
          <div>
            <h2 className="text-base font-bold text-white">Regional Telemetry &amp; Performance Leaderboard</h2>
            <p className="text-xs text-slate-400">
              Derived strictly from signed probe windows (filtering unverified peer ratings) and served via O(1) keyset cursor pagination over (composite_score DESC, api_id DESC).
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            {leaderboard.length} measured · {providers.length} registered
          </span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            No signed probe measurements ingested in this session. Submit a probe envelope above to populate p50/p95/p99 rankings.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Rank</th>
                  <th className="py-2.5 pr-4 font-medium">API &amp; DID</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Composite</th>
                  <th className="py-2.5 pr-4 font-medium text-right">p50 / p95 / p99</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Uptime</th>
                  <th className="py-2.5 pr-4 font-medium text-right">x402</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Samples</th>
                  <th className="py-2.5 font-medium text-right">Best Region</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {leaderboard.map((row) => {
                  const prov = providerById.get(row.providerId);
                  return (
                    <tr key={row.providerId} className="hover:bg-white/[0.02]">
                      <td className="py-3 pr-4 font-mono tabular-nums text-white font-semibold">
                        #{row.rankIndex}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="text-slate-100 font-medium">{row.apiName}</div>
                        <div className="text-slate-500 font-mono text-[11px]">{row.apiDid}</div>
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-right text-[#FFB800] font-semibold">
                        {row.compositeScore.toFixed(2)}
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-right text-slate-300">
                        {row.p50LatencyMs} / {row.p95LatencyMs} / {row.p99LatencyMs} ms
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-right text-emerald-400">
                        {row.uptimePercent.toFixed(2)}%
                      </td>
                      <td
                        className={`py-3 pr-4 font-mono text-right ${
                          prov?.x402Compliant ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {prov?.x402Compliant ? 'x402 v2' : 'Unverified'}
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-right text-slate-300">
                        {row.sampleCount}
                      </td>
                      <td className="py-3 font-mono text-right text-slate-300">
                        {row.bestPerformingRegion}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Immutable Signed Probe Envelopes Table */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#20232B] pb-3">
          <h2 className="text-base font-bold text-white">Immutable Signed Probe Envelopes</h2>
          <span className="text-xs font-mono text-slate-500">probe_events · {probeEvents.length} records</span>
        </div>

        {probeEvents.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            No signed probe envelopes recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Envelope ID</th>
                  <th className="py-2.5 pr-4 font-medium">API / Region</th>
                  <th className="py-2.5 pr-4 font-medium">Worker</th>
                  <th className="py-2.5 pr-4 font-medium text-right">DNS / TCP / TLS / TTFB</th>
                  <th className="py-2.5 pr-4 font-medium text-right">HTTP</th>
                  <th className="py-2.5 font-medium text-right">SHA-256 Digest</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {probeEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-mono text-slate-200">{ev.id}</td>
                    <td className="py-3 pr-4">
                      <div className="text-slate-200 font-medium">{ev.apiName}</div>
                      <div className="text-slate-500 font-mono">{ev.region}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-400">{ev.workerId}</td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-right text-slate-300">
                      {ev.dnsMs} / {ev.tcpMs} / {ev.tlsMs} / {ev.ttfbMs} ms ({ev.totalLatencyMs}ms)
                    </td>
                    <td
                      className={`py-3 pr-4 font-mono tabular-nums text-right font-semibold ${
                        ev.httpStatus >= 500 || ev.httpStatus === 429 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {ev.httpStatus}
                    </td>
                    <td className="py-3 font-mono text-right text-slate-400">
                      {ev.digestSha256.slice(0, 16)}…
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
