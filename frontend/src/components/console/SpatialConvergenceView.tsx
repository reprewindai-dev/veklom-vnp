import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, ShieldCheck, Zap } from 'lucide-react';
import {
  BANDWIDTH_COMPARISON_ROWS,
  PACKET_LOSS_CALIBRATION_ROWS,
  POLYGLOT_LUT_RUNTIMES,
  SPATIAL_INFRA_ROWS,
} from '../../data/spatialSpec';
import {
  DEFAULT_LUT_CONFIG,
  LUT_GUARD_BYTES,
  SPATIAL_NODE_COUNT,
  WIRE_BITMASK_BYTES,
  WIRE_DELTAS_BYTES,
  WIRE_FRAME_BYTES,
  WIRE_HEADER_BYTES,
  applyExternalImpulse,
  buildLut48,
  computeUncertaintyFence,
  createSpatialTwinCluster,
  formatHexSlice,
  stepSpatialTwinCluster,
  unpackSpatialFrame120,
  type FalsificationResult,
  type FalsificationScenarioId,
  type Lut48EvaluationResult,
  type PacketLossPresetId,
  type UncertaintyFenceMetrics,
  type UnpackedDelta,
} from '../../utils/spatialConvergence';
import type { ControlPlaneState } from '../../types/console';

interface SpatialConvergenceViewProps {
  onStateUpdated: (nextState: ControlPlaneState) => void;
}

interface TelemetryHudSnapshot {
  frameSeq: number;
  maxDriftMm: number;
  meanDriftMm: number;
  activeUpdates: number;
  fence: UncertaintyFenceMetrics;
  headerHex: string;
  bitmaskHex: string;
  deltaHexPreview: string;
  activeNodeSet: Set<number>;
  deltas: UnpackedDelta[];
}

type SpecMatrixTab = 'bandwidth' | 'fence' | 'polyglot' | 'infra';

const LOSS_PRESETS: { id: PacketLossPresetId; label: string; droppedFrames: number }[] = [
  { id: 'nominal_0ms', label: '0 ms Nominal', droppedFrames: 0 },
  { id: 'burst_50ms', label: '50 ms Burst', droppedFrames: 3 },
  { id: 'severe_166ms', label: '166 ms Severe', droppedFrames: 10 },
  { id: 'stalled_500ms', label: '500 ms Stalled', droppedFrames: 30 },
];

const FALSIFICATION_META: { id: FalsificationScenarioId; label: string; target: string }[] = [
  {
    id: 'burst_loss',
    label: 'Burst Packet Loss',
    target: '35 dropped frames · verifies drift stays inside Adaptive Uncertainty Fence',
  },
  {
    id: 'latency_jitter',
    label: 'Latency Jitter & Skew',
    target: '5–120 ms non-uniform delays · verifies smooth Kelvin-Voigt interpolation',
  },
  {
    id: 'network_partition',
    label: 'Network Partition',
    target: 'Isolated subnet · verifies 48-byte LUT denies unpermitted transitions',
  },
  {
    id: 'packet_permutation',
    label: 'Packet Permutation',
    target: 'Out-of-order frames · verifies zero-allocation parser drops stale seqs',
  },
];

function extractHudSnapshot(
  cluster: ReturnType<typeof createSpatialTwinCluster>,
  fenceOverride?: UncertaintyFenceMetrics,
): TelemetryHudSnapshot {
  const fence = fenceOverride ?? computeUncertaintyFence(cluster.droppedFrames);
  const parsed = unpackSpatialFrame120(cluster.wireFrame, 0);
  const activeNodeSet = new Set<number>(parsed.activeNodeIndices);
  return {
    frameSeq: cluster.frameSeq,
    maxDriftMm: cluster.maxDriftMm,
    meanDriftMm: cluster.meanDriftMm,
    activeUpdates: cluster.activeUpdatesInFrame,
    fence,
    headerHex: formatHexSlice(cluster.wireFrame, 0, WIRE_HEADER_BYTES),
    bitmaskHex: formatHexSlice(
      cluster.wireFrame,
      WIRE_HEADER_BYTES,
      WIRE_HEADER_BYTES + WIRE_BITMASK_BYTES,
    ),
    deltaHexPreview: formatHexSlice(
      cluster.wireFrame,
      WIRE_HEADER_BYTES + WIRE_BITMASK_BYTES,
      WIRE_HEADER_BYTES + WIRE_BITMASK_BYTES + 24,
    ),
    activeNodeSet,
    deltas: parsed.deltas.slice(0, 6),
  };
}

function initSeededCluster() {
  const initial = createSpatialTwinCluster(20260622);
  applyExternalImpulse(initial, 120);
  stepSpatialTwinCluster(initial, { dropPacket: false });
  return initial;
}

export default function SpatialConvergenceView({ onStateUpdated }: SpatialConvergenceViewProps) {
  const [seededCluster] = useState(initSeededCluster);
  const clusterRef = useRef(seededCluster);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const yawRef = useRef<number>(0.45);
  const isPlayingRef = useRef<boolean>(true);
  const lossPresetRef = useRef<PacketLossPresetId>('nominal_0ms');

  const [isPlaying, setIsPlaying] = useState(true);
  const [lossPreset, setLossPreset] = useState<PacketLossPresetId>('nominal_0ms');
  const [hud, setHud] = useState<TelemetryHudSnapshot>(() => extractHudSnapshot(seededCluster));
  const [specTab, setSpecTab] = useState<SpecMatrixTab>('bandwidth');

  // 48-Byte LUT Guard & Single-Use Permit Workbench State
  const lutBuffer = useMemo(() => buildLut48(DEFAULT_LUT_CONFIG), []);
  const [permitId, setPermitId] = useState('prm_vnp_0001');
  const [evalNodeId, setEvalNodeId] = useState('12');
  const [evalX, setEvalX] = useState('180');
  const [evalY, setEvalY] = useState('-110');
  const [evalZ, setEvalZ] = useState('65');
  const [evalVel, setEvalVel] = useState('420');
  const [evalAccel, setEvalAccel] = useState('850');
  const [evalFence, setEvalFence] = useState('2.45');
  const [leaseValid, setLeaseValid] = useState(true);
  const [previousDegraded, setPreviousDegraded] = useState(false);
  const [submittingLut, setSubmittingLut] = useState(false);
  const [lutFeedback, setLutFeedback] = useState<{
    statusCode: number;
    replayed: boolean;
    consumedPermitsCount: number;
    evaluation: Lut48EvaluationResult;
  } | null>(null);

  // Chaos Falsification Harness State
  const [runningScenario, setRunningScenario] = useState<string | null>(null);
  const [falsificationResults, setFalsificationResults] = useState<Record<string, FalsificationResult>>({});
  const [falsificationFeedback, setFalsificationFeedback] = useState<string | null>(null);

  const paintCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const cluster = clusterRef.current;
    if (!canvas || !cluster) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle deep grid floor
    ctx.fillStyle = '#090B0E';
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.52;
    const scale = Math.min(w, h) * 0.00034;
    const yaw = yawRef.current;
    const pitch = 0.42;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const project = (x: number, y: number, z: number) => {
      const rx = x * cosY - z * sinY;
      const rz = x * sinY + z * cosY;
      const ry = y * cosP - rz * sinP;
      const depth = y * sinP + rz * cosP;
      const persp = 1 / (1 + depth * 0.00032);
      return {
        sx: cx + rx * scale * persp,
        sy: cy - ry * scale * persp,
        persp,
        depth,
      };
    };

    // Draw workspace containment reticle (from 48-byte LUT spatial bounds)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    const ringRadius = 920;
    ctx.beginPath();
    for (let s = 0; s <= 48; s += 1) {
      const a = (s / 48) * Math.PI * 2;
      const p = project(Math.cos(a) * ringRadius, -260, Math.sin(a) * ringRadius);
      if (s === 0) ctx.moveTo(p.sx, p.sy);
      else ctx.lineTo(p.sx, p.sy);
    }
    ctx.stroke();

    // Axes ticks
    const origin = project(0, 0, 0);
    const xEnd = project(1050, 0, 0);
    const yEnd = project(0, 750, 0);
    const zEnd = project(0, 0, 1050);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.beginPath();
    ctx.moveTo(origin.sx, origin.sy);
    ctx.lineTo(xEnd.sx, xEnd.sy);
    ctx.moveTo(origin.sx, origin.sy);
    ctx.lineTo(yEnd.sx, yEnd.sy);
    ctx.moveTo(origin.sx, origin.sy);
    ctx.lineTo(zEnd.sx, zEnd.sy);
    ctx.stroke();

    const fence = computeUncertaintyFence(cluster.droppedFrames);
    const fencePx = Math.max(4, Math.min(46, fence.fenceRadiusMm * 1.45));

    // Read active node bitmask directly from the 120-byte wire frame (bytes 8..23)
    const wire = cluster.wireFrame;
    for (let i = 0; i < cluster.nodeCount; i += 1) {
      const b = i * 3;
      const twinProj = project(cluster.twinPos[b], cluster.twinPos[b + 1], cluster.twinPos[b + 2]);
      const actualProj = project(
        cluster.actualPos[b],
        cluster.actualPos[b + 1],
        cluster.actualPos[b + 2],
      );
      const isPriorityActive = (wire[WIRE_HEADER_BYTES + (i >> 3)] & (1 << (i & 7))) !== 0;

      // Draw Adaptive Uncertainty Fence halo around sampled nodes during packet loss
      if (cluster.droppedFrames > 0 && i % 8 === 0) {
        ctx.strokeStyle = fence.degraded
          ? 'rgba(244, 63, 94, 0.42)'
          : 'rgba(255, 184, 0, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(twinProj.sx, twinProj.sy, fencePx * twinProj.persp, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw error vector between physical host node and Kelvin-Voigt twin when diverging
      if (cluster.driftMm[i] > cluster.epsilonThresholdMm) {
        ctx.strokeStyle = fence.degraded
          ? 'rgba(244, 63, 94, 0.65)'
          : 'rgba(255, 184, 0, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(twinProj.sx, twinProj.sy);
        ctx.lineTo(actualProj.sx, actualProj.sy);
        ctx.stroke();
      }

      // Node dot
      const r = isPriorityActive ? 3.2 * twinProj.persp : 2.1 * twinProj.persp;
      if (fence.degraded) {
        ctx.fillStyle = isPriorityActive ? '#FB7185' : 'rgba(244, 63, 94, 0.72)';
      } else if (isPriorityActive) {
        ctx.fillStyle = '#FFB800';
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
      }
      ctx.beginPath();
      ctx.arc(twinProj.sx, twinProj.sy, Math.max(1.5, r), 0, Math.PI * 2);
      ctx.fill();
    }

    // Minimal corner HUD painted directly on canvas (zero DOM reflows)
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(
      `120 NODES @ 60 HZ · SEQ #${cluster.frameSeq} · FRAME ${WIRE_FRAME_BYTES}B`,
      14,
      22,
    );
    ctx.fillStyle = fence.degraded ? '#FB7185' : '#FFB800';
    ctx.fillText(
      `R_fence ${fence.fenceRadiusMm.toFixed(2)} mm · ${fence.status.toUpperCase()}`,
      14,
      h - 14,
    );
  }, []);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    lossPresetRef.current = lossPreset;
  }, [lossPreset]);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let frameId = 0;
    let lastHudSync = performance.now();

    const tick = (now: number) => {
      const cluster = clusterRef.current;
      if (cluster && isPlayingRef.current) {
        const preset = LOSS_PRESETS.find((p) => p.id === lossPresetRef.current) ?? LOSS_PRESETS[0];
        const shouldDrop = preset.droppedFrames > 0;
        if (shouldDrop) {
          // Hold droppedFrames at least at the selected packet-loss severity ceiling
          cluster.droppedFrames = Math.max(cluster.droppedFrames, preset.droppedFrames - 1);
        }
        const metrics = stepSpatialTwinCluster(cluster, {
          dropPacket: shouldDrop,
          disturbanceScale: shouldDrop ? 0.55 : 0.9,
        });
        if (shouldDrop && cluster.droppedFrames > preset.droppedFrames) {
          cluster.droppedFrames = preset.droppedFrames;
        }
        if (!prefersReducedMotion) {
          yawRef.current += 0.0045;
        }

        // Throttle React HUD readout updates to ~5 Hz so 60 Hz simulation never blocks React
        if (now - lastHudSync >= 200) {
          lastHudSync = now;
          const calibratedFence = computeUncertaintyFence(
            shouldDrop ? preset.droppedFrames : cluster.droppedFrames,
          );
          setHud(
            extractHudSnapshot(cluster, {
              ...calibratedFence,
              degraded: metrics.degraded || calibratedFence.degraded,
            }),
          );
        }
      }

      paintCanvas();
      frameId = requestAnimationFrame(tick);
    };

    paintCanvas();
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [paintCanvas]);

  const handleSelectLossPreset = (presetId: PacketLossPresetId) => {
    setLossPreset(presetId);
    lossPresetRef.current = presetId;
    const preset = LOSS_PRESETS.find((p) => p.id === presetId) ?? LOSS_PRESETS[0];
    const cluster = clusterRef.current;
    if (!cluster) return;

    if (preset.droppedFrames === 0) {
      cluster.droppedFrames = 0;
      const metrics = stepSpatialTwinCluster(cluster, { dropPacket: false });
      setHud(extractHudSnapshot(cluster, metrics));
    } else {
      cluster.droppedFrames = preset.droppedFrames - 1;
      stepSpatialTwinCluster(cluster, { dropPacket: true, disturbanceScale: 0.6 });
      cluster.droppedFrames = preset.droppedFrames;
      const calibrated = computeUncertaintyFence(preset.droppedFrames);
      cluster.degraded = calibrated.degraded;
      setHud(extractHudSnapshot(cluster, calibrated));
    }
    setEvalFence(computeUncertaintyFence(preset.droppedFrames).fenceRadiusMm.toFixed(2));
    paintCanvas();
  };

  const handleApplyImpulse = () => {
    const cluster = clusterRef.current;
    if (!cluster) return;
    applyExternalImpulse(cluster, 185);
    const metrics = stepSpatialTwinCluster(cluster, {
      dropPacket: lossPresetRef.current !== 'nominal_0ms',
    });
    setHud(extractHudSnapshot(cluster, metrics));
    paintCanvas();
  };

  const handleResetCluster = () => {
    const fresh = createSpatialTwinCluster(20260622);
    applyExternalImpulse(fresh, 110);
    stepSpatialTwinCluster(fresh, { dropPacket: false });
    clusterRef.current = fresh;
    setLossPreset('nominal_0ms');
    lossPresetRef.current = 'nominal_0ms';
    setEvalFence('0.10');
    setHud(extractHudSnapshot(fresh));
    paintCanvas();
  };

  const generateFreshPermit = () => {
    const suffix = Math.random().toString(16).slice(2, 8);
    setPermitId(`prm_vnp_${suffix}`);
  };

  const handleEvaluateLut = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingLut(true);
    try {
      const response = await fetch('/api/v1/spatial/lut-evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          permitId,
          nodeId: Number(evalNodeId),
          xMm: Number(evalX),
          yMm: Number(evalY),
          zMm: Number(evalZ),
          velMmS: Number(evalVel),
          accelMmS2: Number(evalAccel),
          fenceRadiusMm: Number(evalFence),
          leaseInvariantValid: leaseValid,
          previousDegraded,
        }),
      });
      const payload = await response.json();
      if (payload.state) onStateUpdated(payload.state);
      if (payload.evaluation) {
        setLutFeedback({
          statusCode: response.status,
          replayed: Boolean(payload.replayed),
          consumedPermitsCount: Number(payload.consumedPermitsCount ?? 0),
          evaluation: payload.evaluation as Lut48EvaluationResult,
        });
      }
    } catch {
      // Transient local middleware error
    } finally {
      setSubmittingLut(false);
    }
  };

  const handleRunFalsification = async (scenario: FalsificationScenarioId | 'all') => {
    setRunningScenario(scenario);
    setFalsificationFeedback(null);
    try {
      const response = await fetch('/api/v1/spatial/falsification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario }),
      });
      const payload = await response.json();
      if (payload.state) onStateUpdated(payload.state);
      if (Array.isArray(payload.results)) {
        const nextMap: Record<string, FalsificationResult> = { ...falsificationResults };
        for (const item of payload.results as FalsificationResult[]) {
          nextMap[item.id] = item;
        }
        setFalsificationResults(nextMap);
        const passCount = (payload.results as FalsificationResult[]).filter((r) => r.passed).length;
        setFalsificationFeedback(
          `Verified ${passCount}/${payload.results.length} deterministic chaos scenarios (<= ${WIRE_FRAME_BYTES}B wire bound, audit record committed).`,
        );
      }
    } catch {
      setFalsificationFeedback('Network error running chaos falsification harness.');
    } finally {
      setRunningScenario(null);
    }
  };

  const lutRegion0Hex = formatHexSlice(lutBuffer, 0, 16);
  const lutRegion1Hex = formatHexSlice(lutBuffer, 16, 32);
  const lutRegion2Hex = formatHexSlice(lutBuffer, 32, 48);

  return (
    <div className="space-y-8">
      {/* Top KPI Summary Strip */}
      <section aria-label="Spatial telemetry invariants" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">Per-Frame Wire Budget</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white">
            {WIRE_FRAME_BYTES} B <span className="text-sm text-slate-500 font-normal">/ {WIRE_FRAME_BYTES} B</span>
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono">
            &le; 7.2 KB/s @ 60 Hz · 8B + 16B + 96B
          </div>
        </div>

        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">Synchronized Spatial Twin</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#FFB800]">
            {SPATIAL_NODE_COUNT} <span className="text-sm text-slate-400 font-normal">3D nodes</span>
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
            {hud.activeUpdates} priority deltas · max drift {hud.maxDriftMm.toFixed(2)} mm
          </div>
        </div>

        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">Adaptive Uncertainty Fence</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums ${
              hud.fence.degraded ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {hud.fence.fenceRadiusMm.toFixed(2)} mm
          </div>
          <div className="text-xs text-slate-400 mt-1.5 font-mono">
            {hud.fence.status} · {hud.fence.deltaTLossMs} ms loss
          </div>
        </div>

        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">Zero-LLM Safety Guard</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white">
            {LUT_GUARD_BYTES} B <span className="text-sm text-slate-500 font-normal">O(1) LUT</span>
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono">
            Rust · WASI · TS · Python parity
          </div>
        </div>
      </section>

      {/* Primary Split: 3D Kelvin-Voigt Spatial Twin Canvas + 120-Byte Binary Frame Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left 7 Cols: 120-Node Kelvin-Voigt Twin & Adaptive Uncertainty Fence */}
        <section className="xl:col-span-7 surface-panel p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#20232B] pb-4">
            <div>
              <h2 className="text-lg font-bold text-white">
                Kelvin-Voigt Physics Twin &amp; Adaptive Uncertainty Fence
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Deterministic 60 Hz visco-elastic propagation for 120 spatial nodes (LOCAL_SESSION simulation). Priority deltas transmit only when error exceeds &epsilon;; packet loss expands R_fence until Safe Degraded Mode activates.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0">
              LOCAL_SESSION · 0 Heap / Frame
            </span>
          </div>

          <div className="rounded-lg overflow-hidden border border-[#20232B] bg-[#090B0E]">
            <canvas
              ref={canvasRef}
              width={720}
              height={340}
              data-testid="spatial-twin-canvas"
              aria-label="120-node Kelvin-Voigt 3D spatial twin and Adaptive Uncertainty Fence viewport"
              className="w-full h-[300px] sm:h-[340px] block"
            />
          </div>

          {/* Controls & Packet-Loss Injection Bar */}
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying ? 'Pause Twin' : 'Resume Twin'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleApplyImpulse}
                  className="btn-amber text-xs py-1.5 px-3"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Apply Impulse</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetCluster}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>

              <div className="text-xs font-mono text-slate-400 tabular-nums">
                Mean drift {hud.meanDriftMm.toFixed(2)} mm · Max {hud.maxDriftMm.toFixed(2)} mm
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1D2028]">
              <span className="text-xs text-slate-400">Packet Loss Condition (&Delta;t_loss)</span>
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0B0D11] border border-[#20232B]">
                {LOSS_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectLossPreset(preset.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-mono cursor-pointer whitespace-nowrap ${
                      lossPreset === preset.id
                        ? preset.id === 'stalled_500ms'
                          ? 'bg-rose-500 text-white font-semibold'
                          : 'bg-[#FFB800] text-[#140F00] font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right 5 Cols: 120-Byte Binary Wire Frame Layout & Live Bitmask */}
        <section className="xl:col-span-5 surface-panel p-6 flex flex-col justify-between gap-4">
          <div className="border-b border-[#20232B] pb-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-white">120-Byte Wire Frame Inspector</h2>
              <span className="text-xs font-mono text-[#FFB800] tabular-nums">
                seq #{hud.frameSeq}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              eBPF-aligned 120-byte packet layout: 8-byte header, 16-byte active node bitmask (120 bits), and 96 bytes of fixed-point priority deltas.
            </p>
          </div>

          {/* Proportional 120-byte segment map */}
          <div className="space-y-2">
            <div className="flex w-full h-3 rounded overflow-hidden border border-[#20232B]">
              <div className="bg-sky-400/80" style={{ width: '6.67%' }} title="Bytes 0-7: Header (8 B)" />
              <div className="bg-[#FFB800]" style={{ width: '13.33%' }} title="Bytes 8-23: Active Bitmask (16 B)" />
              <div className="bg-emerald-500/70" style={{ width: '80%' }} title="Bytes 24-119: Quantized Deltas (96 B)" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
              <span>
                <span className="text-sky-400">0–7</span> Header (8 B)
              </span>
              <span>
                <span className="text-[#FFB800]">8–23</span> Bitmask (16 B)
              </span>
              <span>
                <span className="text-emerald-400">24–119</span> Deltas ({WIRE_DELTAS_BYTES} B)
              </span>
            </div>
          </div>

          {/* 120-Node Bitmask Matrix (15 x 8) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">Active Node Bitmask (120 bits)</span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {hud.activeNodeSet.size} / 16 slots active
              </span>
            </div>
            <div
              className="grid grid-cols-15 gap-1 p-2.5 rounded-lg bg-[#090B0E] border border-[#1E2129]"
              aria-label="120-node active telemetry bitmask grid"
            >
              {Array.from({ length: SPATIAL_NODE_COUNT }, (_, idx) => {
                const active = hud.activeNodeSet.has(idx);
                return (
                  <div
                    key={idx}
                    title={`Node #${idx}: ${active ? 'Delta queued in frame' : 'Kelvin-Voigt twin nominal'}`}
                    className={`h-2.5 rounded-[2px] ${
                      active ? 'bg-[#FFB800]' : 'bg-[#1A1D24]'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Live Hex Segments */}
          <div className="space-y-2 text-[11px] font-mono">
            <div className="surface-subtle px-3 py-2 space-y-1">
              <div className="text-sky-400">Header [0..7] (8 B)</div>
              <div className="text-slate-200 break-all">{hud.headerHex}</div>
            </div>
            <div className="surface-subtle px-3 py-2 space-y-1">
              <div className="text-[#FFB800]">Active Bitmask [8..23] (16 B)</div>
              <div className="text-slate-200 break-all">{hud.bitmaskHex}</div>
            </div>
            <div className="surface-subtle px-3 py-2 space-y-1">
              <div className="text-emerald-400">Quantized Deltas [24..47 preview of 96 B]</div>
              <div className="text-slate-300 break-all">{hud.deltaHexPreview} …</div>
            </div>
          </div>

          {/* Decoded Priority Deltas Preview */}
          <div className="border-t border-[#1D2028] pt-3">
            <div className="text-xs text-slate-400 mb-2">Top Packed Priority Deltas (0.1 mm Int16)</div>
            {hud.deltas.length === 0 ? (
              <div className="text-xs text-slate-500 font-mono">
                Zero delta traffic required — twin trajectory within &epsilon; tolerance.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono tabular-nums">
                {hud.deltas.map((d) => (
                  <div
                    key={d.nodeIndex}
                    className="flex items-center justify-between px-2.5 py-1 rounded bg-[#090B0E] border border-[#1D2028]"
                  >
                    <span className="text-[#FFB800]">n{d.nodeIndex}</span>
                    <span className="text-slate-300">
                      {d.dxMm >= 0 ? '+' : ''}
                      {d.dxMm.toFixed(1)}, {d.dyMm >= 0 ? '+' : ''}
                      {d.dyMm.toFixed(1)}, {d.dzMm >= 0 ? '+' : ''}
                      {d.dzMm.toFixed(1)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Zero-LLM 48-Byte LUT Guard & Single-Use Permit Workbench */}
      <section className="surface-panel p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#FFB800] mt-1 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-white">
                Zero-LLM 48-Byte LUT Guard &amp; Single-Use Permit Evaluator
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Incoming Action &rarr; Permit Verification &rarr; 48-Byte LUT Bitwise Check &rarr; Ledger Hash Commitment &rarr; State Execution. Re-submitting a consumed permit triggers HTTP 409 replay rejection.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
            Uint8Array(48) · O(1) Bitwise · LOCAL_SESSION
          </span>
        </div>

        {/* 3-Region 48-Byte Memory Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs font-mono">
          <div className="surface-subtle p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sky-400 font-semibold">Bytes 0–15 · Spatial Bounds</span>
              <span className="text-slate-500">16 B</span>
            </div>
            <div className="text-slate-400 text-[11px] truncate">
              X/Y [&minus;1200..1200] · Z [&minus;900..900] mm
            </div>
            <div className="text-[11px] text-slate-300 break-all bg-[#090B0E] p-2 rounded border border-[#1E2129]">
              {lutRegion0Hex}
            </div>
          </div>

          <div className="surface-subtle p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[#FFB800] font-semibold">Bytes 16–31 · Kinematic Limits</span>
              <span className="text-slate-500">16 B</span>
            </div>
            <div className="text-slate-400 text-[11px] truncate">
              v &le; 2400 mm/s · a &le; 6500 · R &le; 28 mm
            </div>
            <div className="text-[11px] text-slate-300 break-all bg-[#090B0E] p-2 rounded border border-[#1E2129]">
              {lutRegion1Hex}
            </div>
          </div>

          <div className="surface-subtle p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-emerald-400 font-semibold">Bytes 32–47 · Hysteresis &amp; Flags</span>
              <span className="text-slate-500">16 B</span>
            </div>
            <div className="text-slate-400 text-[11px] truncate">
              Hysteresis 4 mm · Single-use · Fail-closed
            </div>
            <div className="text-[11px] text-slate-300 break-all bg-[#090B0E] p-2 rounded border border-[#1E2129]">
              {lutRegion2Hex}
            </div>
          </div>
        </div>

        {/* Interactive LUT Evaluation Form */}
        <form onSubmit={handleEvaluateLut} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">Single-Use Permit ID</span>
              <button
                type="button"
                onClick={generateFreshPermit}
                className="text-[11px] font-mono text-[#FFB800] hover:underline cursor-pointer"
              >
                New Permit
              </button>
            </div>
            <input
              type="text"
              aria-label="Single-Use Permit ID"
              value={permitId}
              onChange={(e) => setPermitId(e.target.value)}
              className="console-input font-mono"
              required
            />
          </div>

          <label className="md:col-span-1 block space-y-1">
            <span className="text-xs text-slate-400">Node</span>
            <input
              type="number"
              min={0}
              max={119}
              value={evalNodeId}
              onChange={(e) => setEvalNodeId(e.target.value)}
              className="console-input font-mono tabular-nums"
              required
            />
          </label>

          <label className="md:col-span-2 block space-y-1">
            <span className="text-xs text-slate-400">X (mm)</span>
            <input
              type="number"
              aria-label="Spatial X (mm)"
              value={evalX}
              onChange={(e) => setEvalX(e.target.value)}
              className="console-input font-mono tabular-nums"
              required
            />
          </label>

          <label className="md:col-span-2 block space-y-1">
            <span className="text-xs text-slate-400">Y (mm)</span>
            <input
              type="number"
              aria-label="Spatial Y (mm)"
              value={evalY}
              onChange={(e) => setEvalY(e.target.value)}
              className="console-input font-mono tabular-nums"
              required
            />
          </label>

          <label className="md:col-span-2 block space-y-1">
            <span className="text-xs text-slate-400">Z (mm)</span>
            <input
              type="number"
              aria-label="Spatial Z (mm)"
              value={evalZ}
              onChange={(e) => setEvalZ(e.target.value)}
              className="console-input font-mono tabular-nums"
              required
            />
          </label>

          <label className="md:col-span-2 block space-y-1">
            <span className="text-xs text-slate-400">Fence R (mm)</span>
            <input
              type="number"
              step="0.05"
              aria-label="Fence Radius (mm)"
              value={evalFence}
              onChange={(e) => setEvalFence(e.target.value)}
              className="console-input font-mono tabular-nums"
              required
            />
          </label>

          <label className="md:col-span-2 block space-y-1">
            <span className="text-xs text-slate-400">Velocity (mm/s)</span>
            <input
              type="number"
              value={evalVel}
              onChange={(e) => setEvalVel(e.target.value)}
              className="console-input font-mono tabular-nums"
              required
            />
          </label>

          <label className="md:col-span-2 block space-y-1">
            <span className="text-xs text-slate-400">Accel (mm/s²)</span>
            <input
              type="number"
              value={evalAccel}
              onChange={(e) => setEvalAccel(e.target.value)}
              className="console-input font-mono tabular-nums"
              required
            />
          </label>

          <div className="md:col-span-5 flex flex-wrap items-center gap-4 pb-2">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={leaseValid}
                onChange={(e) => setLeaseValid(e.target.checked)}
                className="accent-[#FFB800] w-4 h-4 rounded"
              />
              Lease invariant valid
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={previousDegraded}
                onChange={(e) => setPreviousDegraded(e.target.checked)}
                className="accent-[#FFB800] w-4 h-4 rounded"
              />
              Prior degraded (hysteresis exit &le; 24 mm)
            </label>
          </div>

          <div className="md:col-span-3">
            <button type="submit" disabled={submittingLut} className="btn-amber w-full">
              {submittingLut ? 'Checking 48B LUT...' : 'Evaluate 48B LUT & Permit'}
            </button>
          </div>
        </form>

        {lutFeedback && (
          <div
            role="status"
            className={`text-xs px-4 py-3 rounded-lg border font-mono space-y-1 ${
              lutFeedback.evaluation.approved
                ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {lutFeedback.evaluation.code} · HTTP {lutFeedback.statusCode}
                {lutFeedback.replayed ? ' · REPLAY BLOCKED' : ''}
              </span>
              <span className="text-slate-400">
                mask 0x{lutFeedback.evaluation.violationMask.toString(16).padStart(2, '0')} · {lutFeedback.evaluation.bytesChecked}B checked · {lutFeedback.consumedPermitsCount} permits consumed
              </span>
            </div>
            <div className="text-slate-200 font-sans">{lutFeedback.evaluation.reason}</div>
          </div>
        )}
      </section>

      {/* Automated Chaos Falsification Suite */}
      <section className="surface-panel p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#20232B] pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Automated Chaos Falsification Harness</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Executes deterministic fault-injection protocols against the Kelvin-Voigt twin, 120-byte zero-allocation parser, and 48-byte LUT guard, committing signed evidence to the session audit log.
            </p>
          </div>
          <button
            type="button"
            disabled={runningScenario !== null}
            onClick={() => handleRunFalsification('all')}
            className="btn-amber text-xs py-2 px-4 whitespace-nowrap shrink-0"
          >
            {runningScenario === 'all' ? 'Running 4 Scenarios...' : 'Run Full Falsification Suite'}
          </button>
        </div>

        {falsificationFeedback && (
          <div
            role="status"
            className="text-xs px-3.5 py-2.5 rounded-lg border bg-emerald-950/30 border-emerald-500/30 text-emerald-300"
          >
            {falsificationFeedback}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {FALSIFICATION_META.map((item) => {
            const result = falsificationResults[item.id];
            return (
              <div key={item.id} className="surface-subtle p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-white">{item.label}</h3>
                    <span
                      className={`text-xs font-mono font-semibold ${
                        !result
                          ? 'text-slate-500'
                          : result.passed
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {!result ? 'NOT RUN' : result.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">{item.target}</p>
                </div>

                {result && (
                  <div className="space-y-2 border-t border-[#1E2129] pt-2.5">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-300">
                      <span>Frames: {result.framesEvaluated}</span>
                      <span>Wire: {result.maxWireBytes} B</span>
                      <span>Peak Fence: {result.peakFenceMm.toFixed(2)} mm</span>
                      {result.lutDenials > 0 && <span>LUT Denials: {result.lutDenials}</span>}
                      {result.rejectedFrames > 0 && <span>Dropped: {result.rejectedFrames}</span>}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{result.summary}</p>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={runningScenario !== null}
                    onClick={() => handleRunFalsification(item.id)}
                    className="btn-secondary text-xs py-1 px-3"
                  >
                    {runningScenario === item.id ? 'Running...' : 'Run Scenario'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Architecture Specification & Parity Matrices */}
      <section className="surface-panel p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#20232B] pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Spatial Convergence Specifications &amp; Parity</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Benchmark wire budgets, calibrated Adaptive Uncertainty Fence bands, polyglot 48-byte LUT runtime parity, and Coolify / BYOS / CAPPO deployment infrastructure.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0B0D11] border border-[#20232B] shrink-0">
            {(
              [
                ['bandwidth', 'Wire & Bandwidth'],
                ['fence', 'Adaptive Fence'],
                ['polyglot', 'Polyglot 48B LUT'],
                ['infra', 'Infrastructure'],
              ] as [SpecMatrixTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSpecTab(id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                  specTab === id
                    ? 'bg-[#FFB800] text-[#140F00]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {specTab === 'bandwidth' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Architecture Attribute</th>
                  <th className="py-2.5 pr-4 font-medium">Legacy JSON Polling Paradigm</th>
                  <th className="py-2.5 font-medium">Veklom Nexus Protocol (VNP)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {BANDWIDTH_COMPARISON_ROWS.map((row) => (
                  <tr key={row.attribute} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-medium text-white whitespace-nowrap">{row.attribute}</td>
                    <td className="py-3 pr-4 text-slate-400">{row.legacyJson}</td>
                    <td className="py-3 font-mono text-[#FFB800]">{row.vnpBinary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {specTab === 'fence' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Packet Loss (&Delta;t_loss)</th>
                  <th className="py-2.5 pr-4 font-medium">Loss Count @ 60 Hz</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Positional Drift</th>
                  <th className="py-2.5 pr-4 font-medium">Uncertainty Fence (R_fence)</th>
                  <th className="py-2.5 font-medium">Safety Operational Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {PACKET_LOSS_CALIBRATION_ROWS.map((row) => (
                  <tr key={row.presetId} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-medium text-white whitespace-nowrap">{row.condition}</td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-slate-300">{row.lossLabel}</td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-right text-slate-200">{row.driftBound}</td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-[#FFB800]">{row.fenceRadius}</td>
                    <td
                      className={`py-3 font-mono font-semibold ${
                        row.presetId === 'stalled_500ms' ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {row.operationalStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {specTab === 'polyglot' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Runtime</th>
                  <th className="py-2.5 pr-4 font-medium">Target Platform</th>
                  <th className="py-2.5 pr-4 font-medium">Implementation</th>
                  <th className="py-2.5 pr-4 font-medium">Memory Allocations</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Exec Time</th>
                  <th className="py-2.5 font-medium text-right">Bitwise Determinism</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {POLYGLOT_LUT_RUNTIMES.map((row) => (
                  <tr key={row.runtime} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-mono font-semibold text-[#FFB800]">{row.runtime}</td>
                    <td className="py-3 pr-4 text-white">{row.platform}</td>
                    <td className="py-3 pr-4 font-mono text-slate-300">{row.implementation}</td>
                    <td className="py-3 pr-4 text-slate-300">{row.allocations}</td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-right text-white">{row.execTime}</td>
                    <td className="py-3 font-mono text-right text-emerald-400">{row.determinism}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {specTab === 'infra' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Infrastructure Component</th>
                  <th className="py-2.5 pr-4 font-medium">Functional Role</th>
                  <th className="py-2.5 pr-4 font-medium">Optimization Target</th>
                  <th className="py-2.5 font-medium">Failure Mode &amp; Recovery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {SPATIAL_INFRA_ROWS.map((row) => (
                  <tr key={row.component} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-medium text-white whitespace-nowrap">{row.component}</td>
                    <td className="py-3 pr-4 text-slate-300 whitespace-nowrap">{row.role}</td>
                    <td className="py-3 pr-4 text-slate-300">{row.optimization}</td>
                    <td className="py-3 text-[#FFB800]">{row.failureRecovery}</td>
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
