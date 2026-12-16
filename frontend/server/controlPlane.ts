import { createHash, randomUUID } from 'node:crypto';
import {
  DEFAULT_LUT_CONFIG,
  buildLut48,
  evaluateLut48,
  runFalsificationScenario,
  type FalsificationResult,
  type FalsificationScenarioId,
  type Lut48EvaluationResult,
} from '../src/utils/spatialConvergence.ts';

export type EvidenceLabel =
  | 'VERIFIED_LIVE'
  | 'VERIFIED_REPO'
  | 'CONFIGURED'
  | 'LOCAL_SESSION'
  | 'TARGET'
  | 'UNVERIFIED';

export type ProbeRegionId =
  | 'us-east'
  | 'us-west'
  | 'eu-west'
  | 'ap-southeast-1'
  | 'ap-northeast-1';

export interface RegisteredProvider {
  id: string;
  apiDid: string;
  providerName: string;
  apiName: string;
  endpointUrl: string;
  regions: ProbeRegionId[];
  authMethod: 'bearer' | 'mtls' | 'signed-envelope';
  slaLatencyMs: number;
  priceClass: 'standard' | 'priority' | 'enterprise';
  x402Compliant: boolean;
  createdAt: string;
  evidenceLabel: EvidenceLabel;
}

export interface SignedProbeEnvelope {
  id: string;
  providerId: string;
  apiName: string;
  endpointUrl: string;
  region: ProbeRegionId;
  workerId: string;
  occurredAt: string;
  dnsMs: number;
  tcpMs: number;
  tlsMs: number;
  ttfbMs: number;
  totalLatencyMs: number;
  httpStatus: number;
  failureReason: string | null;
  digestSha256: string;
  evidenceLabel: EvidenceLabel;
}

export interface LeaderboardRow {
  providerId: string;
  apiDid: string;
  apiName: string;
  rankIndex: number;
  compositeScore: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  uptimePercent: number;
  errorRatePercent: number;
  sampleCount: number;
  bestPerformingRegion: ProbeRegionId;
  isActiveChampion: boolean;
  stabilityRating: 'Provisional' | 'Observed';
  lastMeasured: string;
  evidenceLabel: EvidenceLabel;
}

export interface RoutePolicyWeights {
  p99Latency: number;
  uptimeConfidence: number;
  priceEligibility: number;
  securityPosture: number;
}

export interface VersionedRoutePolicy {
  version: number;
  name: string;
  weights: RoutePolicyWeights;
  minUptimePct: number;
  maxLatencyMs: number;
  failoverEnabled: boolean;
  policyHash: string;
  updatedAt: string;
  evidenceLabel: EvidenceLabel;
}

export type LedgerEntryType = 'TOP_UP' | 'RESERVATION' | 'SETTLEMENT' | 'REFUND';

export interface SettlementEntry {
  id: string;
  customerId: string;
  entryType: LedgerEntryType;
  amountUsd: number;
  reference: string;
  stripeMeterSynced: boolean;
  createdAt: string;
  entryHash: string;
  evidenceLabel: EvidenceLabel;
}

export interface LedgerBalances {
  availableUsd: number;
  reservedUsd: number;
  settledUsd: number;
  refundedUsd: number;
  entryCount: number;
}

export type IncidentStatus = 'OPEN' | 'INVESTIGATING' | 'CHALLENGED' | 'RESOLVED';

export interface ProtocolIncident {
  id: string;
  title: string;
  region: ProbeRegionId;
  apiName: string;
  severity: 'WARNING' | 'CRITICAL';
  status: IncidentStatus;
  triggerProbeId: string | null;
  rationale: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  tenantName: string;
  action: string;
  resourceType: string;
  resourceId: string;
  hashPayload: string;
  summary: string;
  occurredAt: string;
}

export type RbacRole =
  | 'System Administrator'
  | 'Node Operator'
  | 'Compliance Auditor'
  | 'Guest Developer';

export interface TenantUser {
  id: string;
  email: string;
  role: RbacRole;
  tenantName: string;
  createdAt: string;
  updatedAt: string;
}

export type MicrotransactionStatus =
  | 'Pending'
  | 'Escrowed'
  | 'Settled'
  | 'Refunded'
  | 'Slashed';

export interface EscrowTransaction {
  id: string;
  buyerEmail: string;
  targetApiId: string;
  targetApiName: string;
  microtransactionId: string;
  amountUsd: number;
  gasFeeUsd: number;
  paymentStatus: MicrotransactionStatus;
  createdAt: string;
  settledAt: string | null;
  evidenceLabel: EvidenceLabel;
}

export interface ControlPlaneState {
  providers: RegisteredProvider[];
  probeEvents: SignedProbeEnvelope[];
  leaderboard: LeaderboardRow[];
  routePolicy: VersionedRoutePolicy;
  ledgerEntries: SettlementEntry[];
  balances: LedgerBalances;
  users: TenantUser[];
  transactions: EscrowTransaction[];
  incidents: ProtocolIncident[];
  auditLogs: AuditLogEntry[];
}

export const VALID_REGIONS: ProbeRegionId[] = [
  'us-east',
  'us-west',
  'eu-west',
  'ap-southeast-1',
  'ap-northeast-1',
];

export const VALID_ROLES: RbacRole[] = [
  'System Administrator',
  'Node Operator',
  'Compliance Auditor',
  'Guest Developer',
];

export const VALID_TX_STATUSES: MicrotransactionStatus[] = [
  'Pending',
  'Escrowed',
  'Settled',
  'Refunded',
  'Slashed',
];

export function sha256Hex(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function slugifyDid(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return `did:vnp:api:${slug || 'endpoint'}`;
}

export function percentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1),
  );
  return Math.round(sortedValues[idx] * 10) / 10;
}

export function computeLeaderboardFromProbes(
  providers: RegisteredProvider[],
  probeEvents: SignedProbeEnvelope[],
  policy: VersionedRoutePolicy,
): LeaderboardRow[] {
  const byProvider = new Map<string, SignedProbeEnvelope[]>();
  for (const event of probeEvents) {
    const existing = byProvider.get(event.providerId) ?? [];
    existing.push(event);
    byProvider.set(event.providerId, existing);
  }

  const rows: Omit<LeaderboardRow, 'rankIndex' | 'isActiveChampion'>[] = [];

  for (const provider of providers) {
    const events = byProvider.get(provider.id);
    if (!events || events.length === 0) continue;

    const latencies = events.map((e) => e.totalLatencyMs).sort((a, b) => a - b);
    const p50LatencyMs = percentile(latencies, 50);
    const p95LatencyMs = percentile(latencies, 95);
    const p99LatencyMs = percentile(latencies, 99);

    const errorCount = events.filter((e) => e.httpStatus >= 500 || e.httpStatus === 429).length;
    const errorRatePercent = Math.round((errorCount / events.length) * 10000) / 100;
    const uptimePercent = Math.round((100 - errorRatePercent) * 100) / 100;

    // Deterministic weighted score based on active route policy weights
    const latencyScore = Math.max(0, Math.min(100, 100 - Math.max(0, p99LatencyMs - provider.slaLatencyMs) * 0.25));
    const uptimeScore = uptimePercent;
    const priceScore =
      provider.priceClass === 'standard' ? 96 : provider.priceClass === 'priority' ? 88 : 82;
    const securityScore =
      provider.authMethod === 'mtls' ? 98 : provider.authMethod === 'signed-envelope' ? 95 : 85;

    const compositeScore =
      Math.round(
        ((latencyScore * policy.weights.p99Latency +
          uptimeScore * policy.weights.uptimeConfidence +
          priceScore * policy.weights.priceEligibility +
          securityScore * policy.weights.securityPosture) /
          100) *
          100,
      ) / 100;

    // Identify lowest-latency region with at least one healthy probe
    const regionTotals = new Map<ProbeRegionId, { sum: number; count: number }>();
    for (const e of events) {
      const curr = regionTotals.get(e.region) ?? { sum: 0, count: 0 };
      curr.sum += e.totalLatencyMs;
      curr.count += 1;
      regionTotals.set(e.region, curr);
    }

    let bestPerformingRegion: ProbeRegionId = events[0].region;
    let bestAvg = Number.POSITIVE_INFINITY;
    for (const [region, stats] of regionTotals.entries()) {
      const avg = stats.sum / stats.count;
      if (avg < bestAvg) {
        bestAvg = avg;
        bestPerformingRegion = region;
      }
    }

    rows.push({
      providerId: provider.id,
      apiDid: provider.apiDid,
      apiName: provider.apiName,
      compositeScore,
      p50LatencyMs,
      p95LatencyMs,
      p99LatencyMs,
      uptimePercent,
      errorRatePercent,
      sampleCount: events.length,
      bestPerformingRegion,
      stabilityRating: events.length >= 3 ? 'Observed' : 'Provisional',
      lastMeasured: events[0].occurredAt,
      evidenceLabel: 'LOCAL_SESSION',
    });
  }

  rows.sort((a, b) => {
    if (b.compositeScore !== a.compositeScore) {
      return b.compositeScore - a.compositeScore;
    }
    return b.lastMeasured.localeCompare(a.lastMeasured);
  });

  return rows.map((row, index) => ({
    ...row,
    rankIndex: index + 1,
    isActiveChampion: index === 0,
  }));
}

export function normalizePolicyWeights(input: RoutePolicyWeights): RoutePolicyWeights {
  const sanitized = {
    p99Latency: Math.max(0, Number(input.p99Latency) || 0),
    uptimeConfidence: Math.max(0, Number(input.uptimeConfidence) || 0),
    priceEligibility: Math.max(0, Number(input.priceEligibility) || 0),
    securityPosture: Math.max(0, Number(input.securityPosture) || 0),
  };
  const sum =
    sanitized.p99Latency +
    sanitized.uptimeConfidence +
    sanitized.priceEligibility +
    sanitized.securityPosture;

  if (sum <= 0) {
    return {
      p99Latency: 35,
      uptimeConfidence: 35,
      priceEligibility: 15,
      securityPosture: 15,
    };
  }

  const p99Latency = Math.round((sanitized.p99Latency / sum) * 100);
  const uptimeConfidence = Math.round((sanitized.uptimeConfidence / sum) * 100);
  const priceEligibility = Math.round((sanitized.priceEligibility / sum) * 100);
  const securityPosture = Math.max(0, 100 - p99Latency - uptimeConfidence - priceEligibility);

  return { p99Latency, uptimeConfidence, priceEligibility, securityPosture };
}

export function computeLedgerBalances(entries: SettlementEntry[]): LedgerBalances {
  let availableUsd = 0;
  let reservedUsd = 0;
  let settledUsd = 0;
  let refundedUsd = 0;

  // entries are stored newest-first for UI display; replay strictly oldest-first for ledger math
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    const amount = Number(entry.amountUsd);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    switch (entry.entryType) {
      case 'TOP_UP':
        availableUsd += amount;
        break;
      case 'RESERVATION':
        availableUsd -= amount;
        reservedUsd += amount;
        break;
      case 'SETTLEMENT':
        if (reservedUsd >= amount) {
          reservedUsd -= amount;
        } else {
          const remainder = amount - reservedUsd;
          reservedUsd = 0;
          availableUsd -= remainder;
        }
        settledUsd += amount;
        break;
      case 'REFUND':
        availableUsd += amount;
        refundedUsd += amount;
        break;
    }
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;

  return {
    availableUsd: round2(availableUsd),
    reservedUsd: round2(reservedUsd),
    settledUsd: round2(settledUsd),
    refundedUsd: round2(refundedUsd),
    entryCount: entries.length,
  };
}

export function validateProviderInput(input: {
  providerName?: string;
  apiName?: string;
  endpointUrl?: string;
  regions?: string[];
  slaLatencyMs?: number;
}): string | null {
  if (!input.providerName?.trim()) return 'Provider name is required.';
  if (!input.apiName?.trim()) return 'API name is required.';
  if (!input.endpointUrl?.trim()) return 'Health endpoint URL is required.';

  try {
    const parsed = new URL(input.endpointUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'Endpoint URL must use http or https.';
    }
  } catch {
    return 'Endpoint URL must be a valid URL (e.g. https://api.example.com/health).';
  }

  const regions = input.regions ?? [];
  if (regions.length === 0) return 'Select at least one probe region.';
  if (regions.some((r) => !VALID_REGIONS.includes(r as ProbeRegionId))) {
    return 'One or more probe regions are invalid.';
  }

  const sla = Number(input.slaLatencyMs);
  if (!Number.isFinite(sla) || sla < 10 || sla > 30000) {
    return 'SLA latency threshold must be between 10ms and 30000ms.';
  }

  return null;
}

export function createControlPlaneStore() {
  const now = new Date().toISOString();

  const initialWeights: RoutePolicyWeights = {
    p99Latency: 35,
    uptimeConfidence: 35,
    priceEligibility: 15,
    securityPosture: 15,
  };

  let routePolicy: VersionedRoutePolicy = {
    version: 1,
    name: 'default-enterprise-failover',
    weights: initialWeights,
    minUptimePct: 99.9,
    maxLatencyMs: 250,
    failoverEnabled: true,
    policyHash: sha256Hex({
      version: 1,
      weights: initialWeights,
      minUptimePct: 99.9,
      maxLatencyMs: 250,
    }).slice(0, 16),
    updatedAt: now,
    evidenceLabel: 'CONFIGURED',
  };

  const providers: RegisteredProvider[] = [
    {
      id: 'prov_veklom_core',
      apiDid: 'did:vnp:api:veklom-byos-gateway',
      providerName: 'Veklom BYOS Gateway',
      apiName: 'BYOS Control & Telemetry API',
      endpointUrl: 'https://api.veklom.com/api/v1/beacon/topology',
      regions: ['us-east', 'us-west', 'eu-west', 'ap-southeast-1', 'ap-northeast-1'],
      authMethod: 'signed-envelope',
      slaLatencyMs: 250,
      priceClass: 'enterprise',
      x402Compliant: false,
      createdAt: now,
      evidenceLabel: 'CONFIGURED',
    },
  ];

  const probeEvents: SignedProbeEnvelope[] = [];
  const ledgerEntries: SettlementEntry[] = [];
  const users: TenantUser[] = [];
  const transactions: EscrowTransaction[] = [];
  const incidents: ProtocolIncident[] = [];
  const consumedSpatialPermits = new Set<string>();
  const spatialLut48 = buildLut48(DEFAULT_LUT_CONFIG);
  const auditLogs: AuditLogEntry[] = [
    {
      id: `aud_${randomUUID().slice(0, 8)}`,
      actor: 'system',
      tenantName: 'Global Public Tenant',
      action: 'CONTROL_PLANE_INITIALIZED',
      resourceType: 'route_policy',
      resourceId: `v${routePolicy.version}`,
      hashPayload: sha256Hex({ action: 'CONTROL_PLANE_INITIALIZED', now }),
      summary: 'Initialized Operator Console with fail-closed unmeasured defaults (no fabricated telemetry).',
      occurredAt: now,
    },
  ];

  function recordAudit(
    actor: string,
    action: string,
    resourceType: string,
    resourceId: string,
    summary: string,
    tenantName = 'Global Public Tenant',
  ) {
    const occurredAt = new Date().toISOString();
    auditLogs.unshift({
      id: `aud_${randomUUID().slice(0, 8)}`,
      actor,
      tenantName,
      action,
      resourceType,
      resourceId,
      hashPayload: sha256Hex({ actor, tenantName, action, resourceType, resourceId, summary, occurredAt }),
      summary,
      occurredAt,
    });
    if (auditLogs.length > 100) auditLogs.pop();
  }

  function getState(): ControlPlaneState {
    return {
      providers: [...providers],
      probeEvents: [...probeEvents],
      leaderboard: computeLeaderboardFromProbes(providers, probeEvents, routePolicy),
      routePolicy: { ...routePolicy, weights: { ...routePolicy.weights } },
      ledgerEntries: [...ledgerEntries],
      balances: computeLedgerBalances(ledgerEntries),
      users: [...users],
      transactions: [...transactions],
      incidents: [...incidents],
      auditLogs: [...auditLogs],
    };
  }

  function createUser(input: {
    email: string;
    role: RbacRole;
    tenantName: string;
  }): { user?: TenantUser; error?: string } {
    const email = input.email?.trim().toLowerCase() ?? '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { error: 'Valid email address is required.' };
    }
    if (users.some((u) => u.email === email)) {
      return { error: 'A user with this email already exists in this session.' };
    }
    if (!VALID_ROLES.includes(input.role)) {
      return { error: 'Invalid RBAC role.' };
    }
    const tenantName = input.tenantName?.trim() || 'Global Public Tenant';
    const ts = new Date().toISOString();
    const user: TenantUser = {
      id: `usr_${randomUUID().slice(0, 8)}`,
      email,
      role: input.role,
      tenantName,
      createdAt: ts,
      updatedAt: ts,
    };
    users.unshift(user);
    recordAudit(
      'operator',
      'USER_PROVISIONED',
      'users',
      user.id,
      `Provisioned ${user.email} as ${user.role} in tenant ${user.tenantName}.`,
      user.tenantName,
    );
    return { user };
  }

  function updateUserRole(
    userId: string,
    role: RbacRole,
  ): { user?: TenantUser; error?: string } {
    if (!VALID_ROLES.includes(role)) {
      return { error: 'Invalid RBAC role.' };
    }
    const target = users.find((u) => u.id === userId);
    if (!target) return { error: 'User not found.' };
    const previousRole = target.role;
    target.role = role;
    target.updatedAt = new Date().toISOString();
    recordAudit(
      'operator',
      'USER_ROLE_UPDATED',
      'users',
      target.id,
      `Updated ${target.email} role from ${previousRole} to ${role}.`,
      target.tenantName,
    );
    return { user: { ...target } };
  }

  function createTransaction(input: {
    buyerEmail: string;
    targetApiId?: string;
    amountUsd: number;
    gasFeeUsd?: number;
    paymentStatus?: MicrotransactionStatus;
  }): { transaction?: EscrowTransaction; error?: string } {
    const buyerEmail = input.buyerEmail?.trim() ?? '';
    if (!buyerEmail) return { error: 'Buyer identifier or email is required.' };
    const targetApi = providers.find((p) => p.id === input.targetApiId) ?? providers[0];
    if (!targetApi) return { error: 'No target API registered.' };

    const amountUsd = Math.round(Number(input.amountUsd) * 1_000_000) / 1_000_000;
    const gasFeeUsd = Math.max(0, Math.round((Number(input.gasFeeUsd) || 0) * 1_000_000) / 1_000_000);
    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      return { error: 'Microtransaction amount must be greater than $0.000000.' };
    }

    const paymentStatus: MicrotransactionStatus =
      input.paymentStatus && VALID_TX_STATUSES.includes(input.paymentStatus)
        ? input.paymentStatus
        : 'Escrowed';

    const createdAt = new Date().toISOString();
    const microtransactionId = `x402_${sha256Hex({
      buyerEmail,
      targetApiId: targetApi.id,
      amountUsd,
      createdAt,
      nonce: randomUUID(),
    }).slice(0, 14)}`;

    const tx: EscrowTransaction = {
      id: `tx_${randomUUID().slice(0, 8)}`,
      buyerEmail,
      targetApiId: targetApi.id,
      targetApiName: targetApi.apiName,
      microtransactionId,
      amountUsd,
      gasFeeUsd,
      paymentStatus,
      createdAt,
      settledAt: paymentStatus === 'Settled' ? createdAt : null,
      evidenceLabel: 'LOCAL_SESSION',
    };

    transactions.unshift(tx);
    recordAudit(
      buyerEmail,
      'TRANSACTION_RECORDED',
      'transactions',
      tx.microtransactionId,
      `Recorded ${tx.paymentStatus} escrow tx for ${tx.targetApiName}: $${tx.amountUsd.toFixed(6)} (+$${tx.gasFeeUsd.toFixed(6)} gas).`,
    );

    return { transaction: tx };
  }

  function transitionTransaction(
    txId: string,
    status: MicrotransactionStatus,
  ): { transaction?: EscrowTransaction; error?: string } {
    if (!VALID_TX_STATUSES.includes(status)) {
      return { error: 'Invalid transaction status.' };
    }
    const target = transactions.find((t) => t.id === txId);
    if (!target) return { error: 'Transaction not found.' };
    target.paymentStatus = status;
    if (status === 'Settled') {
      target.settledAt = new Date().toISOString();
    }
    recordAudit(
      'operator',
      'TRANSACTION_STATUS_UPDATED',
      'transactions',
      target.microtransactionId,
      `Transitioned microtransaction ${target.microtransactionId} to ${status}.`,
    );
    return { transaction: { ...target } };
  }

  function registerProvider(input: {
    providerName: string;
    apiName: string;
    endpointUrl: string;
    regions: ProbeRegionId[];
    authMethod?: 'bearer' | 'mtls' | 'signed-envelope';
    slaLatencyMs: number;
    priceClass?: 'standard' | 'priority' | 'enterprise';
    x402Compliant?: boolean;
  }): { provider?: RegisteredProvider; error?: string } {
    const error = validateProviderInput(input);
    if (error) return { error };

    const provider: RegisteredProvider = {
      id: `prov_${randomUUID().slice(0, 8)}`,
      apiDid: slugifyDid(input.apiName),
      providerName: input.providerName.trim(),
      apiName: input.apiName.trim(),
      endpointUrl: input.endpointUrl.trim(),
      regions: [...new Set(input.regions)],
      authMethod: input.authMethod ?? 'signed-envelope',
      slaLatencyMs: Math.round(Number(input.slaLatencyMs)),
      priceClass: input.priceClass ?? 'enterprise',
      x402Compliant: Boolean(input.x402Compliant),
      createdAt: new Date().toISOString(),
      evidenceLabel: 'LOCAL_SESSION',
    };

    providers.unshift(provider);
    recordAudit(
      'operator',
      'PROVIDER_REGISTERED',
      'api_state',
      provider.apiDid,
      `Registered ${provider.apiName} (${provider.regions.length} regions, SLA ${provider.slaLatencyMs}ms).`,
    );

    return { provider };
  }

  function ingestProbeEvent(input: {
    providerId?: string;
    region: ProbeRegionId;
    workerId?: string;
    dnsMs: number;
    tcpMs: number;
    tlsMs: number;
    ttfbMs: number;
    httpStatus: number;
    failureReason?: string | null;
  }): { envelope?: SignedProbeEnvelope; incident?: ProtocolIncident; error?: string } {
    if (!VALID_REGIONS.includes(input.region)) {
      return { error: 'Invalid probe region.' };
    }

    const provider =
      providers.find((p) => p.id === input.providerId) ?? providers[0];
    if (!provider) {
      return { error: 'No registered provider available.' };
    }

    const dnsMs = Math.max(0, Number(input.dnsMs) || 0);
    const tcpMs = Math.max(0, Number(input.tcpMs) || 0);
    const tlsMs = Math.max(0, Number(input.tlsMs) || 0);
    const ttfbMs = Math.max(0, Number(input.ttfbMs) || 0);
    const httpStatus = Math.round(Number(input.httpStatus));

    if (!Number.isFinite(httpStatus) || httpStatus < 100 || httpStatus > 599) {
      return { error: 'HTTP status code must be between 100 and 599.' };
    }

    const totalLatencyMs = Math.round((dnsMs + tcpMs + tlsMs + ttfbMs) * 10) / 10;
    const occurredAt = new Date().toISOString();
    const workerId = input.workerId?.trim() || `cf-worker-${input.region}-01`;
    const failureReason = input.failureReason?.trim() || null;

    const unsignedPayload = {
      providerId: provider.id,
      endpointUrl: provider.endpointUrl,
      region: input.region,
      workerId,
      occurredAt,
      dnsMs,
      tcpMs,
      tlsMs,
      ttfbMs,
      totalLatencyMs,
      httpStatus,
      failureReason,
    };

    const envelope: SignedProbeEnvelope = {
      id: `prb_${randomUUID().slice(0, 8)}`,
      providerId: provider.id,
      apiName: provider.apiName,
      endpointUrl: provider.endpointUrl,
      region: input.region,
      workerId,
      occurredAt,
      dnsMs,
      tcpMs,
      tlsMs,
      ttfbMs,
      totalLatencyMs,
      httpStatus,
      failureReason,
      digestSha256: sha256Hex(unsignedPayload),
      evidenceLabel: 'LOCAL_SESSION',
    };

    probeEvents.unshift(envelope);
    if (probeEvents.length > 100) probeEvents.pop();

    recordAudit(
      workerId,
      'PROBE_ENVELOPE_INGESTED',
      'probe_events',
      envelope.id,
      `Signed probe in ${envelope.region}: HTTP ${envelope.httpStatus}, ${envelope.totalLatencyMs}ms (sha256:${envelope.digestSha256.slice(0, 10)}).`,
    );

    let incident: ProtocolIncident | undefined;
    const breachedStatus = httpStatus >= 500 || httpStatus === 429;
    const breachedLatency = totalLatencyMs > provider.slaLatencyMs;

    if (breachedStatus || breachedLatency) {
      incident = {
        id: `inc_${randomUUID().slice(0, 8)}`,
        title: breachedStatus
          ? `${provider.apiName} returned HTTP ${httpStatus} in ${input.region}`
          : `${provider.apiName} latency ${totalLatencyMs}ms exceeded ${provider.slaLatencyMs}ms SLA`,
        region: input.region,
        apiName: provider.apiName,
        severity: breachedStatus ? 'CRITICAL' : 'WARNING',
        status: 'OPEN',
        triggerProbeId: envelope.id,
        rationale:
          failureReason ||
          (breachedStatus
            ? `Automated degradation trigger from signed probe ${envelope.id}.`
            : `Measured total latency (${totalLatencyMs}ms) crossed SLA ceiling (${provider.slaLatencyMs}ms).`),
        createdAt: occurredAt,
        updatedAt: occurredAt,
      };
      incidents.unshift(incident);
      recordAudit(
        'scoring-engine',
        'INCIDENT_OPENED',
        'incidents',
        incident.id,
        `Opened ${incident.severity} incident from probe ${envelope.id}.`,
      );
    }

    return { envelope, incident };
  }

  function updateRoutePolicy(input: {
    name?: string;
    weights: RoutePolicyWeights;
    minUptimePct?: number;
    maxLatencyMs?: number;
    failoverEnabled?: boolean;
  }): { policy?: VersionedRoutePolicy; error?: string } {
    const normalized = normalizePolicyWeights(input.weights);
    const minUptimePct = Math.min(100, Math.max(90, Number(input.minUptimePct ?? routePolicy.minUptimePct)));
    const maxLatencyMs = Math.min(10000, Math.max(20, Math.round(Number(input.maxLatencyMs ?? routePolicy.maxLatencyMs))));
    const nextVersion = routePolicy.version + 1;
    const updatedAt = new Date().toISOString();
    const name = input.name?.trim() || routePolicy.name;
    const failoverEnabled = input.failoverEnabled ?? routePolicy.failoverEnabled;

    const policyHash = sha256Hex({
      version: nextVersion,
      name,
      weights: normalized,
      minUptimePct,
      maxLatencyMs,
      failoverEnabled,
    }).slice(0, 16);

    routePolicy = {
      version: nextVersion,
      name,
      weights: normalized,
      minUptimePct,
      maxLatencyMs,
      failoverEnabled,
      policyHash,
      updatedAt,
      evidenceLabel: 'LOCAL_SESSION',
    };

    recordAudit(
      'operator',
      'ROUTE_POLICY_VERSIONED',
      'route_snapshots',
      `v${routePolicy.version}`,
      `Published policy v${routePolicy.version} (p99:${normalized.p99Latency}% uptime:${normalized.uptimeConfidence}% price:${normalized.priceEligibility}% sec:${normalized.securityPosture}%).`,
    );

    return { policy: { ...routePolicy, weights: { ...routePolicy.weights } } };
  }

  function appendLedgerEntry(input: {
    customerId: string;
    entryType: LedgerEntryType;
    amountUsd: number;
    reference: string;
    stripeMeterSynced?: boolean;
  }): { entry?: SettlementEntry; balances?: LedgerBalances; error?: string } {
    if (!input.customerId?.trim()) return { error: 'Customer ID is required.' };
    if (!input.reference?.trim()) return { error: 'Reference note is required.' };

    const amountUsd = Math.round(Number(input.amountUsd) * 100) / 100;
    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      return { error: 'Amount must be greater than $0.00.' };
    }

    const currentBalances = computeLedgerBalances(ledgerEntries);
    if (
      input.entryType === 'RESERVATION' &&
      amountUsd > currentBalances.availableUsd
    ) {
      return {
        error: `Insufficient available balance ($${currentBalances.availableUsd.toFixed(2)}) for reservation.`,
      };
    }
    if (
      input.entryType === 'SETTLEMENT' &&
      amountUsd > currentBalances.availableUsd + currentBalances.reservedUsd
    ) {
      return {
        error: `Insufficient balance ($${(currentBalances.availableUsd + currentBalances.reservedUsd).toFixed(2)}) for settlement.`,
      };
    }

    const createdAt = new Date().toISOString();
    const prevHash = ledgerEntries[0]?.entryHash ?? 'genesis';
    const entryHash = sha256Hex({
      prevHash,
      customerId: input.customerId.trim(),
      entryType: input.entryType,
      amountUsd,
      reference: input.reference.trim(),
      createdAt,
    }).slice(0, 16);

    const entry: SettlementEntry = {
      id: `led_${randomUUID().slice(0, 8)}`,
      customerId: input.customerId.trim(),
      entryType: input.entryType,
      amountUsd,
      reference: input.reference.trim(),
      stripeMeterSynced: Boolean(input.stripeMeterSynced),
      createdAt,
      entryHash,
      evidenceLabel: 'LOCAL_SESSION',
    };

    ledgerEntries.unshift(entry);
    const balances = computeLedgerBalances(ledgerEntries);

    recordAudit(
      'billing-ledger',
      `LEDGER_${entry.entryType}`,
      'settlement_entries',
      entry.id,
      `Appended ${entry.entryType} of $${entry.amountUsd.toFixed(2)} for ${entry.customerId} (hash:${entry.entryHash}).`,
      entry.customerId,
    );

    return { entry, balances };
  }

  function transitionIncident(
    incidentId: string,
    status: IncidentStatus,
    rationale: string,
  ): { incident?: ProtocolIncident; error?: string } {
    const target = incidents.find((inc) => inc.id === incidentId);
    if (!target) return { error: 'Incident not found.' };

    target.status = status;
    if (rationale.trim()) {
      target.rationale = rationale.trim();
    }
    target.updatedAt = new Date().toISOString();

    recordAudit(
      'operator',
      'INCIDENT_TRANSITIONED',
      'incidents',
      target.id,
      `Transitioned incident ${target.id} to ${status}.`,
    );

    return { incident: { ...target } };
  }

  function evaluateSpatialLutTransition(input: {
    permitId: string;
    nodeId?: number;
    xMm: number;
    yMm: number;
    zMm: number;
    velMmS: number;
    accelMmS2: number;
    fenceRadiusMm: number;
    leaseInvariantValid?: boolean;
    previousDegraded?: boolean;
    tenantName?: string;
  }): {
    evaluation: Lut48EvaluationResult;
    permitId: string;
    replayed: boolean;
    consumedPermitsCount: number;
    statusCode: number;
  } {
    const permitId = String(input.permitId ?? '').trim();
    const tenant = String(input.tenantName ?? 'Global Public Tenant').trim() || 'Global Public Tenant';
    const nodeLabel = `node_${Number.isFinite(Number(input.nodeId)) ? Math.max(0, Math.min(119, Math.round(Number(input.nodeId)))) : 0}`;

    if (!permitId) {
      const evaluation = evaluateLut48(spatialLut48, {
        xMm: Number(input.xMm) || 0,
        yMm: Number(input.yMm) || 0,
        zMm: Number(input.zMm) || 0,
        velMmS: Number(input.velMmS) || 0,
        accelMmS2: Number(input.accelMmS2) || 0,
        fenceRadiusMm: Number(input.fenceRadiusMm) || 0,
        hasValidPermit: false,
        leaseInvariantValid: input.leaseInvariantValid !== false,
        previousDegraded: Boolean(input.previousDegraded),
      });
      recordAudit(
        'lut-guard-48b',
        'SPATIAL_LUT_PERMIT_DENIED',
        'spatial_lut_guard',
        nodeLabel,
        'Rejected spatial state transition: missing single-use cryptographic permit.',
        tenant,
      );
      return {
        evaluation,
        permitId: '',
        replayed: false,
        consumedPermitsCount: consumedSpatialPermits.size,
        statusCode: 400,
      };
    }

    if (consumedSpatialPermits.has(permitId)) {
      const evaluation: Lut48EvaluationResult = {
        approved: false,
        degraded: true,
        code: 'LUT_PERMIT_INVALID',
        violationMask: 0x01,
        bytesChecked: spatialLut48.byteLength,
        reason: `Replay rejected: single-use permit ${permitId} was already consumed and expired.`,
      };
      recordAudit(
        'lut-guard-48b',
        'SPATIAL_LUT_PERMIT_DENIED',
        'spatial_lut_guard',
        permitId,
        `Blocked single-use permit replay (${permitId}) for ${nodeLabel} via 48-byte LUT guard.`,
        tenant,
      );
      return {
        evaluation,
        permitId,
        replayed: true,
        consumedPermitsCount: consumedSpatialPermits.size,
        statusCode: 409,
      };
    }

    const evaluation = evaluateLut48(spatialLut48, {
      xMm: Number(input.xMm) || 0,
      yMm: Number(input.yMm) || 0,
      zMm: Number(input.zMm) || 0,
      velMmS: Number(input.velMmS) || 0,
      accelMmS2: Number(input.accelMmS2) || 0,
      fenceRadiusMm: Number(input.fenceRadiusMm) || 0,
      hasValidPermit: true,
      leaseInvariantValid: input.leaseInvariantValid !== false,
      previousDegraded: Boolean(input.previousDegraded),
    });

    // Single-use permit expires immediately upon evaluation attempt
    consumedSpatialPermits.add(permitId);

    recordAudit(
      'lut-guard-48b',
      evaluation.approved ? 'SPATIAL_LUT_APPROVED' : 'SPATIAL_LUT_REJECTED',
      'spatial_lut_guard',
      permitId,
      `${evaluation.code} for ${nodeLabel} (mask 0x${evaluation.violationMask.toString(16).padStart(2, '0')}): ${evaluation.reason}`,
      tenant,
    );

    return {
      evaluation,
      permitId,
      replayed: false,
      consumedPermitsCount: consumedSpatialPermits.size,
      statusCode: evaluation.approved ? 200 : 422,
    };
  }

  function runSpatialFalsification(
    scenario: FalsificationScenarioId | 'all' = 'all',
  ): { results: FalsificationResult[]; allPassed: boolean } {
    const ids: FalsificationScenarioId[] =
      scenario === 'all'
        ? ['burst_loss', 'latency_jitter', 'network_partition', 'packet_permutation']
        : [scenario];
    const results = ids.map((id) => runFalsificationScenario(id));
    const allPassed = results.every((r) => r.passed);
    recordAudit(
      'falsification-suite',
      allPassed ? 'FALSIFICATION_SUITE_VERIFIED' : 'FALSIFICATION_SUITE_FAILED',
      'spatial_twin',
      scenario === 'all' ? 'full_suite_4' : scenario,
      `Executed ${results.length} deterministic chaos falsification test${results.length === 1 ? '' : 's'} (LOCAL_SESSION): ${results.filter((r) => r.passed).length}/${results.length} passed within 120-byte frame budget.`,
    );
    return { results, allPassed };
  }

  return {
    getState,
    registerProvider,
    ingestProbeEvent,
    updateRoutePolicy,
    appendLedgerEntry,
    transitionIncident,
    createUser,
    updateUserRole,
    createTransaction,
    transitionTransaction,
    evaluateSpatialLutTransition,
    runSpatialFalsification,
  };
}
