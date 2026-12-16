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

export type ConsoleTabId =
  | 'overview'
  | 'telemetry'
  | 'spatial'
  | 'beacon'
  | 'billing'
  | 'governance'
  | 'architecture';

export interface VerificationStackItem {
  section: string;
  status: string;
  backend?: string;
}

export interface VnpPublicManifest {
  methodology_version?: string;
  methodology_url?: string;
  data_mode?: string;
  tagline?: string;
  verification_stack?: VerificationStackItem[];
  topology?: {
    active_nodes: number;
    expected_nodes: number;
    registered_nodes: number;
  };
  generated_at?: string;
}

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
