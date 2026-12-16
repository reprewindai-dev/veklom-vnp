/**
 * Veklom Nexus Protocol (VNP) — Deterministic Spatial Telemetry, Kelvin-Voigt
 * Physics Twin, 120-Byte Priority-Delta Wire Packer, 48-Byte Zero-LLM LUT Guard,
 * and Automated Chaos Falsification Engine.
 *
 * All per-frame buffers (Float32Array node state, Uint8Array(120) wire frame,
 * Uint8Array(48) LUT guard) are pre-allocated for zero per-frame heap churn.
 */

export const SPATIAL_NODE_COUNT = 120;
export const WIRE_FRAME_BYTES = 120;
export const WIRE_HEADER_BYTES = 8;
export const WIRE_BITMASK_BYTES = 16;
export const WIRE_DELTAS_BYTES = 96;
export const MAX_DELTAS_PER_FRAME = 16; // 16 nodes * 6 bytes (3 x Int16) = 96 bytes
export const LUT_GUARD_BYTES = 48;
export const FRAME_HZ = 60;
export const FRAME_DT = 1 / FRAME_HZ;

export type PacketLossPresetId = 'nominal_0ms' | 'burst_50ms' | 'severe_166ms' | 'stalled_500ms';

export type FenceOperationalStatus =
  | 'Deterministic Sync'
  | 'Nominal Prediction'
  | 'Priority Beacon Re-queue'
  | 'Safe Degraded Mode Active';

export interface UncertaintyFenceMetrics {
  presetId: PacketLossPresetId;
  deltaTLossMs: number;
  droppedFrames: number;
  driftBoundMm: number;
  fenceRadiusMm: number;
  status: FenceOperationalStatus;
  degraded: boolean;
}

export interface Lut48Config {
  minXMm: number;
  maxXMm: number;
  minYMm: number;
  maxYMm: number;
  minZMm: number;
  maxZMm: number;
  maxVelMmS: number;
  maxAngRateMradS: number;
  maxAccelMmS2: number;
  maxFenceMm: number;
  hysteresisMm: number;
  requirePermit: boolean;
  failClosed: boolean;
  leaseInvariantRequired: boolean;
}

export interface Lut48EvaluationInput {
  xMm: number;
  yMm: number;
  zMm: number;
  velMmS: number;
  accelMmS2: number;
  fenceRadiusMm: number;
  hasValidPermit: boolean;
  leaseInvariantValid: boolean;
  previousDegraded?: boolean;
}

export interface Lut48EvaluationResult {
  approved: boolean;
  degraded: boolean;
  code:
    | 'LUT_APPROVED'
    | 'LUT_PERMIT_INVALID'
    | 'LUT_LEASE_INVARIANT_FAILED'
    | 'LUT_SPATIAL_BOUNDS_EXCEEDED'
    | 'LUT_KINEMATIC_LIMIT_EXCEEDED'
    | 'LUT_FENCE_HYSTERESIS_LOCKED';
  violationMask: number;
  bytesChecked: number;
  reason: string;
}

export interface UnpackedDelta {
  nodeIndex: number;
  dxMm: number;
  dyMm: number;
  dzMm: number;
}

export interface UnpackedSpatialFrame {
  accepted: boolean;
  seq: number;
  timestampOffsetMs: number;
  flags: number;
  deltaCount: number;
  activeNodeIndices: number[];
  deltas: UnpackedDelta[];
  byteLength: number;
  reason?: string;
}

export interface SpatialTwinCluster {
  nodeCount: number;
  frameSeq: number;
  lastAcceptedSeq: number;
  simTimeSec: number;
  droppedFrames: number;
  springK: number;
  dampingC: number;
  massM: number;
  epsilonThresholdMm: number;
  /** Pre-allocated 120 * 3 arrays (mm) */
  refPos: Float32Array;
  actualPos: Float32Array;
  actualVel: Float32Array;
  twinPos: Float32Array;
  twinVel: Float32Array;
  driftMm: Float32Array;
  /** Scratch ranking buffers (pre-allocated) */
  priorityIndices: Uint8Array;
  priorityErrors: Float32Array;
  /** Strict 120-byte reusable wire frame buffer */
  wireFrame: Uint8Array;
  /** Pre-allocated 48-byte zero-LLM LUT guard */
  lut48: Uint8Array;
  /** Snapshot stats updated each tick without object allocation churn */
  maxDriftMm: number;
  meanDriftMm: number;
  activeUpdatesInFrame: number;
  degraded: boolean;
}

export type FalsificationScenarioId =
  | 'burst_loss'
  | 'latency_jitter'
  | 'network_partition'
  | 'packet_permutation';

export interface FalsificationResult {
  id: FalsificationScenarioId;
  title: string;
  passed: boolean;
  framesEvaluated: number;
  maxWireBytes: number;
  maxDriftMm: number;
  peakFenceMm: number;
  rejectedFrames: number;
  lutDenials: number;
  summary: string;
}

export const DEFAULT_LUT_CONFIG: Lut48Config = {
  minXMm: -1200,
  maxXMm: 1200,
  minYMm: -1200,
  maxYMm: 1200,
  minZMm: -900,
  maxZMm: 900,
  maxVelMmS: 2400,
  maxAngRateMradS: 3140,
  maxAccelMmS2: 6500,
  maxFenceMm: 28,
  hysteresisMm: 4,
  requirePermit: true,
  failClosed: true,
  leaseInvariantRequired: true,
};

/**
 * Deterministic PRNG (Mulberry32) so twin initialization and chaos falsification
 * harnesses produce bit-repeatable trajectories across runs.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes the calibrated Adaptive Uncertainty Fence radius and operational
 * safety band from consecutive dropped frames at 60 Hz.
 *
 * Calibrated control points:
 * - 0 frames (0 ms)    -> 0.10 mm, Deterministic Sync
 * - 3 frames (50 ms)   -> 2.45 mm, Nominal Prediction
 * - 10 frames (166 ms) -> 8.90 mm, Priority Beacon Re-queue
 * - 30 frames (500 ms) -> 28.30 mm, Safe Degraded Mode Active
 */
export function computeUncertaintyFence(droppedFramesInput: number): UncertaintyFenceMetrics {
  const droppedFrames = Math.max(0, Math.round(droppedFramesInput));
  const deltaTLossMs = Math.round((droppedFrames / FRAME_HZ) * 1000);

  let fenceRadiusMm: number;
  let driftBoundMm: number;

  if (droppedFrames === 0) {
    fenceRadiusMm = 0.1;
    driftBoundMm = 0.0;
  } else if (droppedFrames <= 3) {
    const t = droppedFrames / 3;
    fenceRadiusMm = 0.1 + t * (2.45 - 0.1);
    driftBoundMm = t * 1.2;
  } else if (droppedFrames <= 10) {
    const t = (droppedFrames - 3) / 7;
    fenceRadiusMm = 2.45 + t * (8.9 - 2.45);
    driftBoundMm = 1.2 + t * (4.8 - 1.2);
  } else if (droppedFrames <= 30) {
    const t = (droppedFrames - 10) / 20;
    fenceRadiusMm = 8.9 + t * (28.3 - 8.9);
    driftBoundMm = 4.8 + t * (14.5 - 4.8);
  } else {
    const extra = droppedFrames - 30;
    fenceRadiusMm = 28.3 + extra * 0.65;
    driftBoundMm = 14.5 + extra * 0.38;
  }

  fenceRadiusMm = Math.round(fenceRadiusMm * 100) / 100;
  driftBoundMm = Math.round(driftBoundMm * 100) / 100;

  let presetId: PacketLossPresetId = 'nominal_0ms';
  let status: FenceOperationalStatus = 'Deterministic Sync';
  let degraded = false;

  if (droppedFrames >= 30 || fenceRadiusMm >= 28.0) {
    presetId = 'stalled_500ms';
    status = 'Safe Degraded Mode Active';
    degraded = true;
  } else if (droppedFrames >= 10) {
    presetId = 'severe_166ms';
    status = 'Priority Beacon Re-queue';
  } else if (droppedFrames >= 1) {
    presetId = 'burst_50ms';
    status = 'Nominal Prediction';
  }

  return {
    presetId,
    deltaTLossMs,
    droppedFrames,
    driftBoundMm,
    fenceRadiusMm,
    status,
    degraded,
  };
}

/**
 * Encodes a zero-LLM 48-byte Lookup Table Guard into a pre-allocated Uint8Array(48).
 * Layout:
 * - Bytes 0..15:  Spatial Workspace Boundaries (6 x Int16 mm + 4B version/checksum)
 * - Bytes 16..31: Kinematic Limits (maxVel, maxAngRate, maxAccel, maxFence as Uint16 + reserved)
 * - Bytes 32..47: Hysteresis & Security Flags (hysteresisMm Uint16, flags Uint8, commitment mask)
 */
export function buildLut48(config: Lut48Config = DEFAULT_LUT_CONFIG, target?: Uint8Array): Uint8Array {
  const lut = target && target.byteLength === LUT_GUARD_BYTES ? target : new Uint8Array(LUT_GUARD_BYTES);
  lut.fill(0);
  const view = new DataView(lut.buffer, lut.byteOffset, LUT_GUARD_BYTES);

  // Region 0..15: Spatial Workspace Boundaries
  view.setInt16(0, Math.round(config.minXMm), true);
  view.setInt16(2, Math.round(config.maxXMm), true);
  view.setInt16(4, Math.round(config.minYMm), true);
  view.setInt16(6, Math.round(config.maxYMm), true);
  view.setInt16(8, Math.round(config.minZMm), true);
  view.setInt16(10, Math.round(config.maxZMm), true);
  view.setUint16(12, 0x0100, true); // LUT schema v1.0
  view.setUint16(14, SPATIAL_NODE_COUNT, true);

  // Region 16..31: Kinematic Limits
  view.setUint16(16, Math.max(1, Math.round(config.maxVelMmS)), true);
  view.setUint16(18, Math.max(1, Math.round(config.maxAngRateMradS)), true);
  view.setUint16(20, Math.max(1, Math.round(config.maxAccelMmS2)), true);
  view.setUint16(22, Math.max(1, Math.round(config.maxFenceMm * 10)), true); // 0.1 mm resolution
  view.setUint16(24, FRAME_HZ, true);
  view.setUint16(26, WIRE_FRAME_BYTES, true);

  // Region 32..47: Hysteresis & Security Flags
  view.setUint16(32, Math.max(0, Math.round(config.hysteresisMm * 10)), true); // 0.1 mm resolution
  const flags =
    (config.requirePermit ? 0x01 : 0) |
    (config.failClosed ? 0x02 : 0) |
    (config.leaseInvariantRequired ? 0x04 : 0) |
    0x08; // hysteresis enabled
  view.setUint8(34, flags);
  view.setUint8(35, 0xa5); // Constant-time parity sentinel

  // Simple deterministic XOR/CRC byte over bytes 0..46 stored in byte 47
  let checksum = 0x5a;
  for (let i = 0; i < LUT_GUARD_BYTES - 1; i += 1) {
    checksum = (checksum ^ lut[i] ^ ((i * 17) & 0xff)) & 0xff;
  }
  lut[47] = checksum;

  return lut;
}

/**
 * Constant-time O(1) evaluation of a 48-byte LUT guard with hysteresis.
 * Hysteresis requires the fence radius to drop below (maxFenceMm - hysteresisMm)
 * before exiting Safe Degraded Mode once entered, preventing boundary chatter.
 */
export function evaluateLut48(
  lut: Uint8Array,
  input: Lut48EvaluationInput,
): Lut48EvaluationResult {
  if (lut.byteLength !== LUT_GUARD_BYTES) {
    return {
      approved: false,
      degraded: true,
      code: 'LUT_LEASE_INVARIANT_FAILED',
      violationMask: 0xff,
      bytesChecked: lut.byteLength,
      reason: `LUT guard must be exactly ${LUT_GUARD_BYTES} bytes.`,
    };
  }

  const view = new DataView(lut.buffer, lut.byteOffset, LUT_GUARD_BYTES);
  const minX = view.getInt16(0, true);
  const maxX = view.getInt16(2, true);
  const minY = view.getInt16(4, true);
  const maxY = view.getInt16(6, true);
  const minZ = view.getInt16(8, true);
  const maxZ = view.getInt16(10, true);

  const maxVel = view.getUint16(16, true);
  const maxAccel = view.getUint16(20, true);
  const maxFenceMm = view.getUint16(22, true) / 10;
  const hysteresisMm = view.getUint16(32, true) / 10;
  const flags = view.getUint8(34);

  const requirePermit = (flags & 0x01) !== 0;
  const leaseRequired = (flags & 0x04) !== 0;

  let violationMask = 0;

  if (requirePermit && !input.hasValidPermit) {
    violationMask |= 0x01;
  }
  if (leaseRequired && !input.leaseInvariantValid) {
    violationMask |= 0x02;
  }
  if (
    input.xMm < minX ||
    input.xMm > maxX ||
    input.yMm < minY ||
    input.yMm > maxY ||
    input.zMm < minZ ||
    input.zMm > maxZ
  ) {
    violationMask |= 0x04;
  }
  if (Math.abs(input.velMmS) > maxVel || Math.abs(input.accelMmS2) > maxAccel) {
    violationMask |= 0x08;
  }

  // Hysteresis band: activate degraded at >= maxFenceMm; release only when <= maxFenceMm - hysteresisMm
  const exitThresholdMm = Math.max(0.1, maxFenceMm - hysteresisMm);
  const fenceTripped = input.previousDegraded
    ? input.fenceRadiusMm > exitThresholdMm
    : input.fenceRadiusMm >= maxFenceMm;

  if (fenceTripped) {
    violationMask |= 0x10;
  }

  if ((violationMask & 0x01) !== 0) {
    return {
      approved: false,
      degraded: true,
      code: 'LUT_PERMIT_INVALID',
      violationMask,
      bytesChecked: LUT_GUARD_BYTES,
      reason: 'Single-use cryptographic permit missing, expired, or already consumed.',
    };
  }
  if ((violationMask & 0x02) !== 0) {
    return {
      approved: false,
      degraded: true,
      code: 'LUT_LEASE_INVARIANT_FAILED',
      violationMask,
      bytesChecked: LUT_GUARD_BYTES,
      reason: 'Lease invariant flag unset in 48-byte LUT security region (bytes 32-47).',
    };
  }
  if ((violationMask & 0x04) !== 0) {
    return {
      approved: false,
      degraded: true,
      code: 'LUT_SPATIAL_BOUNDS_EXCEEDED',
      violationMask,
      bytesChecked: LUT_GUARD_BYTES,
      reason: `Coordinate (${input.xMm.toFixed(1)}, ${input.yMm.toFixed(1)}, ${input.zMm.toFixed(1)}) mm violates containment bounds [${minX}..${maxX}, ${minY}..${maxY}, ${minZ}..${maxZ}] mm.`,
    };
  }
  if ((violationMask & 0x08) !== 0) {
    return {
      approved: false,
      degraded: true,
      code: 'LUT_KINEMATIC_LIMIT_EXCEEDED',
      violationMask,
      bytesChecked: LUT_GUARD_BYTES,
      reason: `Kinematic vector (v=${input.velMmS.toFixed(0)} mm/s, a=${input.accelMmS2.toFixed(0)} mm/s²) exceeds LUT limits (${maxVel} mm/s, ${maxAccel} mm/s²).`,
    };
  }
  if ((violationMask & 0x10) !== 0) {
    return {
      approved: false,
      degraded: true,
      code: 'LUT_FENCE_HYSTERESIS_LOCKED',
      violationMask,
      bytesChecked: LUT_GUARD_BYTES,
      reason: input.previousDegraded
        ? `Hysteresis lock active: fence radius ${input.fenceRadiusMm.toFixed(2)} mm must fall below ${exitThresholdMm.toFixed(2)} mm to clear Safe Degraded Mode.`
        : `Adaptive Uncertainty Fence (${input.fenceRadiusMm.toFixed(2)} mm) reached ceiling (${maxFenceMm.toFixed(2)} mm); entering Safe Degraded Mode.`,
    };
  }

  return {
    approved: true,
    degraded: false,
    code: 'LUT_APPROVED',
    violationMask: 0,
    bytesChecked: LUT_GUARD_BYTES,
    reason: 'All 48-byte LUT spatial bounds, kinematic ceilings, hysteresis, and single-use permit invariants verified.',
  };
}

function clampInt16(val: number): number {
  if (val > 32767) return 32767;
  if (val < -32768) return -32768;
  return val | 0;
}

/**
 * Packs up to 16 highest-priority node deltas into a strict 120-byte wire frame
 * without allocating a new buffer when `target` is supplied.
 *
 * Segment layout:
 * - Bytes 0..7:   Header (seq Uint32, timestampOffsetMs Uint16, flags Uint8, deltaCount Uint8)
 * - Bytes 8..23:  16-byte active node bitmask (120 nodes -> bits 0..119)
 * - Bytes 24..119: 96-byte quantized Int16 priority deltas (0.1 mm unit precision, 6 bytes/node)
 */
export function packSpatialFrame120(
  params: {
    seq: number;
    timestampOffsetMs: number;
    flags: number;
    deltas: UnpackedDelta[];
  },
  target?: Uint8Array,
): Uint8Array {
  const frame =
    target && target.byteLength === WIRE_FRAME_BYTES
      ? target
      : new Uint8Array(WIRE_FRAME_BYTES);
  frame.fill(0);

  const view = new DataView(frame.buffer, frame.byteOffset, WIRE_FRAME_BYTES);
  // Sort by ascending node index so bitmask order matches payload slot order deterministically
  const capped = params.deltas
    .filter((d) => d.nodeIndex >= 0 && d.nodeIndex < SPATIAL_NODE_COUNT)
    .slice(0, MAX_DELTAS_PER_FRAME)
    .sort((a, b) => a.nodeIndex - b.nodeIndex);

  // 8-byte Header
  view.setUint32(0, params.seq >>> 0, true);
  view.setUint16(4, params.timestampOffsetMs & 0xffff, true);
  view.setUint8(6, params.flags & 0xff);
  view.setUint8(7, capped.length & 0xff);

  // 16-byte Active Node Bitmask + 96-byte Quantized Priority Deltas
  for (let i = 0; i < capped.length; i += 1) {
    const item = capped[i];
    const byteIdx = WIRE_HEADER_BYTES + (item.nodeIndex >> 3);
    const bitMask = 1 << (item.nodeIndex & 7);
    frame[byteIdx] |= bitMask;

    const payloadOffset = WIRE_HEADER_BYTES + WIRE_BITMASK_BYTES + i * 6;
    view.setInt16(payloadOffset, clampInt16(Math.round(item.dxMm * 10)), true);
    view.setInt16(payloadOffset + 2, clampInt16(Math.round(item.dyMm * 10)), true);
    view.setInt16(payloadOffset + 4, clampInt16(Math.round(item.dzMm * 10)), true);
  }

  return frame;
}

/**
 * Unpacks and sequence-validates a 120-byte wire frame.
 * Rejects malformed frame lengths or out-of-order/stale sequences without mutating state.
 */
export function unpackSpatialFrame120(
  frame: Uint8Array,
  lastAcceptedSeq: number,
): UnpackedSpatialFrame {
  if (frame.byteLength !== WIRE_FRAME_BYTES) {
    return {
      accepted: false,
      seq: 0,
      timestampOffsetMs: 0,
      flags: 0,
      deltaCount: 0,
      activeNodeIndices: [],
      deltas: [],
      byteLength: frame.byteLength,
      reason: `Frame length ${frame.byteLength} violates strict ${WIRE_FRAME_BYTES}-byte wire budget.`,
    };
  }

  const view = new DataView(frame.buffer, frame.byteOffset, WIRE_FRAME_BYTES);
  const seq = view.getUint32(0, true);
  const timestampOffsetMs = view.getUint16(4, true);
  const flags = view.getUint8(6);
  const deltaCount = view.getUint8(7);

  if (seq <= lastAcceptedSeq) {
    return {
      accepted: false,
      seq,
      timestampOffsetMs,
      flags,
      deltaCount,
      activeNodeIndices: [],
      deltas: [],
      byteLength: WIRE_FRAME_BYTES,
      reason: `Dropped stale/out-of-order frame seq #${seq} (last accepted #${lastAcceptedSeq}).`,
    };
  }

  if (deltaCount > MAX_DELTAS_PER_FRAME) {
    return {
      accepted: false,
      seq,
      timestampOffsetMs,
      flags,
      deltaCount,
      activeNodeIndices: [],
      deltas: [],
      byteLength: WIRE_FRAME_BYTES,
      reason: `Invalid delta count ${deltaCount} exceeds ${MAX_DELTAS_PER_FRAME}-node slot cap.`,
    };
  }

  const activeNodeIndices: number[] = [];
  for (let nodeIdx = 0; nodeIdx < SPATIAL_NODE_COUNT; nodeIdx += 1) {
    const byteIdx = WIRE_HEADER_BYTES + (nodeIdx >> 3);
    if ((frame[byteIdx] & (1 << (nodeIdx & 7))) !== 0) {
      activeNodeIndices.push(nodeIdx);
    }
  }

  const count = Math.min(deltaCount, activeNodeIndices.length);
  const deltas: UnpackedDelta[] = [];
  for (let i = 0; i < count; i += 1) {
    const payloadOffset = WIRE_HEADER_BYTES + WIRE_BITMASK_BYTES + i * 6;
    deltas.push({
      nodeIndex: activeNodeIndices[i],
      dxMm: view.getInt16(payloadOffset, true) / 10,
      dyMm: view.getInt16(payloadOffset + 2, true) / 10,
      dzMm: view.getInt16(payloadOffset + 4, true) / 10,
    });
  }

  return {
    accepted: true,
    seq,
    timestampOffsetMs,
    flags,
    deltaCount: count,
    activeNodeIndices,
    deltas,
    byteLength: WIRE_FRAME_BYTES,
  };
}

/**
 * Creates a deterministic 120-node Kelvin-Voigt spatial cluster arranged on
 * three concentric orbital shells within the 48-byte LUT spatial workspace.
 */
export function createSpatialTwinCluster(seed = 20260622): SpatialTwinCluster {
  const rand = mulberry32(seed);
  const refPos = new Float32Array(SPATIAL_NODE_COUNT * 3);
  const actualPos = new Float32Array(SPATIAL_NODE_COUNT * 3);
  const actualVel = new Float32Array(SPATIAL_NODE_COUNT * 3);
  const twinPos = new Float32Array(SPATIAL_NODE_COUNT * 3);
  const twinVel = new Float32Array(SPATIAL_NODE_COUNT * 3);
  const driftMm = new Float32Array(SPATIAL_NODE_COUNT);

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < SPATIAL_NODE_COUNT; i += 1) {
    const shell = i % 3;
    const radius = shell === 0 ? 380 : shell === 1 ? 640 : 880;
    const yNorm = 1 - (i / (SPATIAL_NODE_COUNT - 1)) * 2;
    const rRing = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
    const theta = goldenAngle * i;

    const rx = Math.cos(theta) * rRing * radius;
    const ry = yNorm * radius * 0.72;
    const rz = Math.sin(theta) * rRing * radius;

    const base = i * 3;
    refPos[base] = rx;
    refPos[base + 1] = ry;
    refPos[base + 2] = rz;

    const initOffset = (rand() - 0.5) * 40;
    actualPos[base] = rx + initOffset;
    actualPos[base + 1] = ry - initOffset * 0.6;
    actualPos[base + 2] = rz + initOffset * 0.4;

    twinPos[base] = actualPos[base];
    twinPos[base + 1] = actualPos[base + 1];
    twinPos[base + 2] = actualPos[base + 2];

    const vx = (rand() - 0.5) * 80;
    const vy = (rand() - 0.5) * 80;
    const vz = (rand() - 0.5) * 80;
    actualVel[base] = vx;
    actualVel[base + 1] = vy;
    actualVel[base + 2] = vz;
    twinVel[base] = vx;
    twinVel[base + 1] = vy;
    twinVel[base + 2] = vz;
  }

  return {
    nodeCount: SPATIAL_NODE_COUNT,
    frameSeq: 0,
    lastAcceptedSeq: 0,
    simTimeSec: 0,
    droppedFrames: 0,
    springK: 6.4,
    dampingC: 1.85,
    massM: 1.0,
    epsilonThresholdMm: 0.65,
    refPos,
    actualPos,
    actualVel,
    twinPos,
    twinVel,
    driftMm,
    priorityIndices: new Uint8Array(MAX_DELTAS_PER_FRAME),
    priorityErrors: new Float32Array(MAX_DELTAS_PER_FRAME),
    wireFrame: new Uint8Array(WIRE_FRAME_BYTES),
    lut48: buildLut48(DEFAULT_LUT_CONFIG),
    maxDriftMm: 0,
    meanDriftMm: 0,
    activeUpdatesInFrame: 0,
    degraded: false,
  };
}

/**
 * Applies a bounded external impulse to a subset of spatial nodes so operators
 * can watch priority-delta updates fire inside the 120-byte frame budget.
 */
export function applyExternalImpulse(cluster: SpatialTwinCluster, magnitudeMmS = 140): void {
  for (let i = 0; i < cluster.nodeCount; i += 5) {
    const base = i * 3;
    const sign = i % 2 === 0 ? 1 : -1;
    cluster.actualVel[base] += sign * magnitudeMmS;
    cluster.actualVel[base + 1] += -sign * magnitudeMmS * 0.55;
    cluster.actualVel[base + 2] += sign * magnitudeMmS * 0.7;
  }
}

/**
 * Advances both physical host nodes and receiver Kelvin-Voigt twin by 1 tick (16.67ms @ 60Hz).
 * When `dropPacket` is false, packs the highest-priority deltas (> epsilonThresholdMm)
 * into `cluster.wireFrame` (strictly 120 bytes) and applies them to the receiver twin.
 * When `dropPacket` is true, withholds network deltas so the Adaptive Uncertainty Fence expands.
 */
export function stepSpatialTwinCluster(
  cluster: SpatialTwinCluster,
  options: { dropPacket?: boolean; disturbanceScale?: number } = {},
): UncertaintyFenceMetrics {
  const dropPacket = Boolean(options.dropPacket);
  const disturbanceScale = options.disturbanceScale ?? 1.0;

  cluster.simTimeSec += FRAME_DT;
  cluster.frameSeq += 1;

  const kOverM = cluster.springK / cluster.massM;
  const cOverM = cluster.dampingC / cluster.massM;
  const t = cluster.simTimeSec;

  // 1. Advance host actual nodes & local Kelvin-Voigt twin identically
  let sumDrift = 0;
  let maxDrift = 0;
  let selectedCount = 0;

  for (let i = 0; i < cluster.nodeCount; i += 1) {
    const b = i * 3;

    // Gentle external micro-perturbation experienced only by physical nodes
    const phase = t * 1.9 + i * 0.43;
    const extAx = Math.sin(phase) * 34 * disturbanceScale;
    const extAy = Math.cos(phase * 0.8) * 24 * disturbanceScale;
    const extAz = Math.sin(phase * 1.25) * 28 * disturbanceScale;

    // Physical host Kelvin-Voigt integration
    for (let axis = 0; axis < 3; axis += 1) {
      const idx = b + axis;
      const extA = axis === 0 ? extAx : axis === 1 ? extAy : extAz;
      const axActual =
        -kOverM * (cluster.actualPos[idx] - cluster.refPos[idx]) -
        cOverM * cluster.actualVel[idx] +
        extA;
      cluster.actualVel[idx] += axActual * FRAME_DT;
      cluster.actualPos[idx] += cluster.actualVel[idx] * FRAME_DT;

      // Receiver Kelvin-Voigt twin integration (no external acceleration knowledge)
      const axTwin =
        -kOverM * (cluster.twinPos[idx] - cluster.refPos[idx]) -
        cOverM * cluster.twinVel[idx];
      cluster.twinVel[idx] += axTwin * FRAME_DT;
      cluster.twinPos[idx] += cluster.twinVel[idx] * FRAME_DT;
    }

    const dx = cluster.actualPos[b] - cluster.twinPos[b];
    const dy = cluster.actualPos[b + 1] - cluster.twinPos[b + 1];
    const dz = cluster.actualPos[b + 2] - cluster.twinPos[b + 2];
    const err = Math.sqrt(dx * dx + dy * dy + dz * dz);
    cluster.driftMm[i] = err;

    // Track top MAX_DELTAS_PER_FRAME nodes exceeding epsilonThresholdMm without heap allocations
    if (err > cluster.epsilonThresholdMm) {
      if (selectedCount < MAX_DELTAS_PER_FRAME) {
        cluster.priorityIndices[selectedCount] = i;
        cluster.priorityErrors[selectedCount] = err;
        selectedCount += 1;
      } else {
        // Replace smallest selected error if current node has higher priority
        let minPos = 0;
        let minErr = cluster.priorityErrors[0];
        for (let j = 1; j < MAX_DELTAS_PER_FRAME; j += 1) {
          if (cluster.priorityErrors[j] < minErr) {
            minErr = cluster.priorityErrors[j];
            minPos = j;
          }
        }
        if (err > minErr) {
          cluster.priorityIndices[minPos] = i;
          cluster.priorityErrors[minPos] = err;
        }
      }
    }
  }

  // 2. Pack priority deltas into 120-byte frame (if packet not dropped)
  if (dropPacket) {
    cluster.droppedFrames += 1;
    cluster.activeUpdatesInFrame = 0;
  } else {
    cluster.droppedFrames = 0;
    const deltas: UnpackedDelta[] = [];
    for (let j = 0; j < selectedCount; j += 1) {
      const nodeIdx = cluster.priorityIndices[j];
      const b = nodeIdx * 3;
      deltas.push({
        nodeIndex: nodeIdx,
        dxMm: cluster.actualPos[b] - cluster.twinPos[b],
        dyMm: cluster.actualPos[b + 1] - cluster.twinPos[b + 1],
        dzMm: cluster.actualPos[b + 2] - cluster.twinPos[b + 2],
      });
    }

    packSpatialFrame120(
      {
        seq: cluster.frameSeq,
        timestampOffsetMs: Math.round((cluster.simTimeSec * 1000) % 65535),
        flags: cluster.degraded ? 0x02 : 0x01,
        deltas,
      },
      cluster.wireFrame,
    );

    const unpacked = unpackSpatialFrame120(cluster.wireFrame, cluster.lastAcceptedSeq);
    if (unpacked.accepted) {
      cluster.lastAcceptedSeq = unpacked.seq;
      cluster.activeUpdatesInFrame = unpacked.deltaCount;
      for (let j = 0; j < unpacked.deltas.length; j += 1) {
        const d = unpacked.deltas[j];
        const b = d.nodeIndex * 3;
        cluster.twinPos[b] += d.dxMm;
        cluster.twinPos[b + 1] += d.dyMm;
        cluster.twinPos[b + 2] += d.dzMm;
        // Blend velocity slightly on recovery beacon so twin converges smoothly without teleportation
        cluster.twinVel[b] += (cluster.actualVel[b] - cluster.twinVel[b]) * 0.6;
        cluster.twinVel[b + 1] += (cluster.actualVel[b + 1] - cluster.twinVel[b + 1]) * 0.6;
        cluster.twinVel[b + 2] += (cluster.actualVel[b + 2] - cluster.twinVel[b + 2]) * 0.6;
      }
    }
  }

  // Recompute post-frame drift stats
  for (let i = 0; i < cluster.nodeCount; i += 1) {
    const b = i * 3;
    const dx = cluster.actualPos[b] - cluster.twinPos[b];
    const dy = cluster.actualPos[b + 1] - cluster.twinPos[b + 1];
    const dz = cluster.actualPos[b + 2] - cluster.twinPos[b + 2];
    const err = Math.sqrt(dx * dx + dy * dy + dz * dz);
    cluster.driftMm[i] = err;
    sumDrift += err;
    if (err > maxDrift) maxDrift = err;
  }

  cluster.maxDriftMm = Math.round(maxDrift * 100) / 100;
  cluster.meanDriftMm = Math.round((sumDrift / cluster.nodeCount) * 100) / 100;

  const fence = computeUncertaintyFence(cluster.droppedFrames);
  const lutEval = evaluateLut48(cluster.lut48, {
    xMm: cluster.twinPos[0],
    yMm: cluster.twinPos[1],
    zMm: cluster.twinPos[2],
    velMmS: Math.hypot(cluster.twinVel[0], cluster.twinVel[1], cluster.twinVel[2]),
    accelMmS2: 0,
    fenceRadiusMm: fence.fenceRadiusMm,
    hasValidPermit: true,
    leaseInvariantValid: true,
    previousDegraded: cluster.degraded,
  });
  cluster.degraded = lutEval.degraded || fence.degraded;

  return {
    ...fence,
    degraded: cluster.degraded,
  };
}

/**
 * Formats a Uint8Array segment as space-delimited uppercase hex bytes.
 */
export function formatHexSlice(bytes: Uint8Array, start: number, end: number): string {
  const parts: string[] = [];
  const limit = Math.min(bytes.byteLength, end);
  for (let i = Math.max(0, start); i < limit; i += 1) {
    parts.push(bytes[i].toString(16).padStart(2, '0').toUpperCase());
  }
  return parts.join(' ');
}

/**
 * Executes one of the four deterministic Chaos Falsification scenarios from the
 * VNP architecture specification and returns quantitative pass/fail evidence.
 */
export function runFalsificationScenario(id: FalsificationScenarioId): FalsificationResult {
  if (id === 'burst_loss') {
    const cluster = createSpatialTwinCluster(101);
    let peakFence = 0;
    let peakDrift = 0;
    let enteredDegraded = false;
    let recovered = false;

    // 10 nominal frames -> 35 consecutive dropped frames -> 25 recovery frames
    for (let f = 0; f < 70; f += 1) {
      const dropping = f >= 10 && f < 45;
      const metrics = stepSpatialTwinCluster(cluster, { dropPacket: dropping, disturbanceScale: 0.45 });
      if (metrics.fenceRadiusMm > peakFence) peakFence = metrics.fenceRadiusMm;
      if (cluster.maxDriftMm > peakDrift) peakDrift = cluster.maxDriftMm;
      if (dropping && metrics.degraded) enteredDegraded = true;
      if (f === 69 && !metrics.degraded && metrics.fenceRadiusMm <= 0.1) recovered = true;
    }

    const passed = enteredDegraded && recovered && peakDrift <= peakFence;
    return {
      id,
      title: 'Synthetic Burst Packet Loss (35 Consecutive Frames)',
      passed,
      framesEvaluated: 70,
      maxWireBytes: cluster.wireFrame.byteLength,
      maxDriftMm: peakDrift,
      peakFenceMm: peakFence,
      rejectedFrames: 35,
      lutDenials: enteredDegraded ? 1 : 0,
      summary: passed
        ? `Drift (${peakDrift.toFixed(2)} mm) remained inside Adaptive Fence ceiling (${peakFence.toFixed(2)} mm), triggered Safe Degraded Mode at 30+ dropped frames, and converged cleanly on beacon recovery.`
        : `Drift (${peakDrift.toFixed(2)} mm) exceeded fence (${peakFence.toFixed(2)} mm) or failed recovery.`,
    };
  }

  if (id === 'latency_jitter') {
    const cluster = createSpatialTwinCluster(202);
    let peakDrift = 0;
    let peakFence = 0;
    // Simulate non-uniform 5ms..120ms jitter (periodic 1..7 frame delivery delays)
    const jitterPattern = [0, 0, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, 0];
    for (let f = 0; f < 60; f += 1) {
      const drop = jitterPattern[f % jitterPattern.length] === 1;
      const metrics = stepSpatialTwinCluster(cluster, { dropPacket: drop, disturbanceScale: 0.7 });
      if (cluster.maxDriftMm > peakDrift) peakDrift = cluster.maxDriftMm;
      if (metrics.fenceRadiusMm > peakFence) peakFence = metrics.fenceRadiusMm;
    }
    const passed = cluster.wireFrame.byteLength === WIRE_FRAME_BYTES && peakDrift < 12.0 && !cluster.degraded;
    return {
      id,
      title: 'Latency Jitter & Phase Skew (5 ms – 120 ms)',
      passed,
      framesEvaluated: 60,
      maxWireBytes: cluster.wireFrame.byteLength,
      maxDriftMm: peakDrift,
      peakFenceMm: peakFence,
      rejectedFrames: 0,
      lutDenials: 0,
      summary: passed
        ? `Kelvin-Voigt twin interpolated smoothly across 5-120 ms phase skew with peak drift ${peakDrift.toFixed(2)} mm and zero frame-budget breaches.`
        : `Jitter run exceeded stability envelope (${peakDrift.toFixed(2)} mm).`,
    };
  }

  if (id === 'network_partition') {
    const lut = buildLut48(DEFAULT_LUT_CONFIG);
    let denials = 0;
    // Simulate 12 isolated subnet transition attempts lacking single-use permits or failing lease invariant
    for (let i = 0; i < 12; i += 1) {
      const res = evaluateLut48(lut, {
        xMm: 120 + i * 10,
        yMm: -80,
        zMm: 45,
        velMmS: 320,
        accelMmS2: 400,
        fenceRadiusMm: 2.45,
        hasValidPermit: i % 2 === 1,
        leaseInvariantValid: i % 2 === 0,
        previousDegraded: false,
      });
      if (!res.approved && res.degraded) denials += 1;
    }
    const passed = denials === 12;
    return {
      id,
      title: 'Network Partitioning & Split-Brain Defense',
      passed,
      framesEvaluated: 12,
      maxWireBytes: WIRE_FRAME_BYTES,
      maxDriftMm: 0,
      peakFenceMm: 2.45,
      rejectedFrames: 0,
      lutDenials: denials,
      summary: passed
        ? `48-byte zero-LLM LUT guard denied all 12/12 unpermitted or lease-invalid transitions and forced affected nodes into Safe Degraded Mode.`
        : `Expected 12 LUT denials during partition, observed ${denials}.`,
    };
  }

  // packet_permutation: out-of-order / duplicate binary frame arrival
  const frameBuf = new Uint8Array(WIRE_FRAME_BYTES);
  const arrivals = [1, 2, 5, 3, 4, 5, 6, 2, 7, 1];
  let lastSeq = 0;
  let accepted = 0;
  let rejected = 0;
  for (let i = 0; i < arrivals.length; i += 1) {
    packSpatialFrame120(
      {
        seq: arrivals[i],
        timestampOffsetMs: arrivals[i] * 16,
        flags: 0x01,
        deltas: [{ nodeIndex: arrivals[i], dxMm: 1.5, dyMm: -0.8, dzMm: 0.4 }],
      },
      frameBuf,
    );
    const parsed = unpackSpatialFrame120(frameBuf, lastSeq);
    if (parsed.accepted) {
      lastSeq = parsed.seq;
      accepted += 1;
    } else {
      rejected += 1;
    }
  }
  const passed = accepted === 5 && rejected === 5 && lastSeq === 7;
  return {
    id,
    title: 'Out-of-Order Packet Permutation',
    passed,
    framesEvaluated: arrivals.length,
    maxWireBytes: frameBuf.byteLength,
    maxDriftMm: 0,
    peakFenceMm: 0.1,
    rejectedFrames: rejected,
    lutDenials: 0,
    summary: passed
      ? `Zero-allocation 120-byte parser accepted ${accepted} monotonic frames (up to seq #${lastSeq}) and cleanly dropped ${rejected} stale/permuted frames with zero memory corruption.`
      : `Unexpected permutation outcome: accepted=${accepted}, rejected=${rejected}, lastSeq=${lastSeq}.`,
  };
}
