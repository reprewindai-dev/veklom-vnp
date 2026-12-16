import type { PacketLossPresetId } from '../utils/spatialConvergence';

export interface BandwidthComparisonRow {
  attribute: string;
  legacyJson: string;
  vnpBinary: string;
}

export interface PacketLossBandRow {
  presetId: PacketLossPresetId;
  condition: string;
  droppedFrames: number;
  lossLabel: string;
  driftBound: string;
  fenceRadius: string;
  operationalStatus: string;
}

export interface PolyglotLutRuntimeRow {
  runtime: string;
  platform: string;
  implementation: string;
  allocations: string;
  execTime: string;
  determinism: string;
}

export interface SpatialInfraRow {
  component: string;
  role: string;
  optimization: string;
  failureRecovery: string;
}

export const BANDWIDTH_COMPARISON_ROWS: BandwidthComparisonRow[] = [
  {
    attribute: 'Frame Update Frequency',
    legacyJson: '60 Hz (Unsynchronized)',
    vnpBinary: '60 Hz (Synchronized Twin)',
  },
  {
    attribute: 'Per-Frame Wire Budget',
    legacyJson: '> 3,000 Bytes (Total Cluster)',
    vnpBinary: '<= 120 Bytes (Strict Frame Bound)',
  },
  {
    attribute: 'Data Encoding Standard',
    legacyJson: 'Verbose ASCII / UTF-8 JSON',
    vnpBinary: 'Priority-Delta Bit-Packed Binary',
  },
  {
    attribute: 'Node Capacity @ 60 Hz',
    legacyJson: 'Limited by network saturation',
    vnpBinary: '120 Active Spatial 3D Nodes',
  },
  {
    attribute: 'Network Overhead',
    legacyJson: 'High (~3.5 MB/s)',
    vnpBinary: 'Minimal (<= 7.2 KB/s wire stream)',
  },
  {
    attribute: 'Verification Model',
    legacyJson: 'Ad-hoc Server Schema Validation',
    vnpBinary: 'Signed Telemetry & 48-Byte LUT Guard',
  },
  {
    attribute: 'State Drift Handling',
    legacyJson: 'Hard reset / Visual Teleportation',
    vnpBinary: 'Kelvin-Voigt Dead Reckoning & Fence',
  },
];

export const PACKET_LOSS_CALIBRATION_ROWS: PacketLossBandRow[] = [
  {
    presetId: 'nominal_0ms',
    condition: '0 ms (Nominal)',
    droppedFrames: 0,
    lossLabel: '0 frames dropped',
    driftBound: '0.00 mm',
    fenceRadius: '0.10 mm (Baseline boundary)',
    operationalStatus: 'Deterministic Sync',
  },
  {
    presetId: 'burst_50ms',
    condition: '50 ms (Burst Drop)',
    droppedFrames: 3,
    lossLabel: '3 frames dropped',
    driftBound: '<= 1.20 mm',
    fenceRadius: '2.45 mm (Linear growth)',
    operationalStatus: 'Nominal Prediction',
  },
  {
    presetId: 'severe_166ms',
    condition: '166 ms (Severe Drop)',
    droppedFrames: 10,
    lossLabel: '10 frames dropped',
    driftBound: '<= 4.80 mm',
    fenceRadius: '8.90 mm (Viscous bounded)',
    operationalStatus: 'Priority Beacon Re-queue',
  },
  {
    presetId: 'stalled_500ms',
    condition: '500 ms (Network Stalled)',
    droppedFrames: 30,
    lossLabel: '30 frames dropped',
    driftBound: '<= 14.50 mm',
    fenceRadius: '28.30 mm (Fence Boundary Max)',
    operationalStatus: 'Safe Degraded Mode Active',
  },
];

export const POLYGLOT_LUT_RUNTIMES: PolyglotLutRuntimeRow[] = [
  {
    runtime: 'Rust',
    platform: 'Edge Nodes / Kernel',
    implementation: 'Fixed Array ([u8; 48])',
    allocations: '0 Heap Allocations',
    execTime: '< 12 ns',
    determinism: 'Verified (Bit-Identical)',
  },
  {
    runtime: 'WASI',
    platform: 'WebAssembly Sandboxes',
    implementation: 'Fixed Linear Memory',
    allocations: '0 Heap Allocations',
    execTime: '< 18 ns',
    determinism: 'Verified (Bit-Identical)',
  },
  {
    runtime: 'TypeScript',
    platform: 'Browser / Node.js',
    implementation: 'Uint8Array(48) Buffer',
    allocations: '0 Allocation (Pre-alloc)',
    execTime: '< 45 ns',
    determinism: 'Verified (Bit-Identical)',
  },
  {
    runtime: 'Python',
    platform: 'Backend Microservices',
    implementation: 'Direct memoryview',
    allocations: '0 Allocation (Sliced)',
    execTime: '< 110 ns',
    determinism: 'Verified (Bit-Identical)',
  },
];

export const SPATIAL_INFRA_ROWS: SpatialInfraRow[] = [
  {
    component: 'Coolify Deployment Pipeline',
    role: 'Service Orchestration',
    optimization: 'Automated Container Builds (BYOS api.veklom.com + CAPPO capi.veklom.com)',
    failureRecovery: 'Rollback on failed startup health check',
  },
  {
    component: 'Async PostgreSQL Database',
    role: 'Persistent Audit Storage',
    optimization: 'Relational Isolation (DATABASE_URL) for tenant configs, audit trails, lease permits',
    failureRecovery: 'Fail-Closed startup enforcement (VNP_ENV=production)',
  },
  {
    component: 'Redis Caching Engine',
    role: 'Deduplication Layer',
    optimization: 'High-Throughput Probe Filtering (REDIS_URL) before primary DB pipeline',
    failureRecovery: 'Cache bypass to Async DB with rate limits',
  },
  {
    component: 'WASI Edge Runtime',
    role: 'Distributed Validation',
    optimization: 'Zero-Heap Constant-Time 48-Byte LUT Guard Execution',
    failureRecovery: 'Immediate execution denial on invariant fail',
  },
  {
    component: 'Chaos Falsification Suite',
    role: 'System Resiliency Audit',
    optimization: 'Burst Loss, Phase Jitter, Partition & Permutation Boundary Testing',
    failureRecovery: 'Automated rollback on safety fence breaches',
  },
];
