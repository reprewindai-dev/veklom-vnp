import type { ProbeRegionId } from '../types/console';

export interface CoreServiceSpec {
  name: string;
  plane: 'Control Plane' | 'Data Plane';
  layer: 'Edge Execution' | 'Regional Application (K8s)' | 'Shared State';
  responsibility: string;
  notes: string;
}

export interface SchemaTableSpec {
  table: string;
  domain: 'Provider & Telemetry' | 'Routing' | 'Commercial & Ledger' | 'Validators & Audit';
  partitioning: string;
  purpose: string;
}

export interface K8sWorkloadSpec {
  workload: string;
  apiVersion: string;
  scalingSignals: string;
  pdbPolicy: string;
  notes: string;
}

export interface BillingPhaseSpec {
  phase: string;
  model: string;
  stripeRole: string;
  rationale: string;
}

export interface RoadmapPhaseSpec {
  phase: string;
  title: string;
  deliverables: string[];
}

export interface RiskItemSpec {
  risk: string;
  impact: string;
  mitigation: string;
}

export interface ProbeRegionSpec {
  id: ProbeRegionId;
  label: string;
  workerRuntime: string;
  schedule: string;
}

export const PROBE_REGIONS: ProbeRegionSpec[] = [
  { id: 'us-east', label: 'US East', workerRuntime: 'Cloudflare Workers Cron', schedule: 'scheduled() 60s target' },
  { id: 'us-west', label: 'US West', workerRuntime: 'Cloudflare Workers Cron', schedule: 'scheduled() 60s target' },
  { id: 'eu-west', label: 'EU West', workerRuntime: 'Cloudflare Workers Cron', schedule: 'scheduled() 60s target' },
  { id: 'ap-southeast-1', label: 'Asia Pacific Singapore', workerRuntime: 'Cloudflare Workers Cron', schedule: 'scheduled() 60s target' },
  { id: 'ap-northeast-1', label: 'Asia Pacific Tokyo', workerRuntime: 'Cloudflare Workers Cron', schedule: 'scheduled() 60s target' },
];

export const CORE_SERVICES: CoreServiceSpec[] = [
  {
    name: 'Control Plane API',
    plane: 'Control Plane',
    layer: 'Regional Application (K8s)',
    responsibility: 'Provider onboarding, customer accounts, policies, validator registry, SDK credentials, admin actions',
    notes: 'Backed by PostgreSQL; exposed to internal ops and enterprise admin clients.',
  },
  {
    name: 'Telemetry Ingest API',
    plane: 'Data Plane',
    layer: 'Regional Application (K8s)',
    responsibility: 'Receives signed probe events and request-usage events',
    notes: 'Stateless, horizontally scalable, protected by mTLS or signed tokens.',
  },
  {
    name: 'Probe Worker Fleet',
    plane: 'Data Plane',
    layer: 'Edge Execution',
    responsibility: 'Executes scheduled health checks from five global regions',
    notes: 'Cloudflare Workers cron triggers map schedules natively to Worker scheduled() handlers.',
  },
  {
    name: 'Route Beacon Service',
    plane: 'Data Plane',
    layer: 'Regional Application (K8s)',
    responsibility: 'Serves current route recommendations and health signals to SDKs',
    notes: 'Reads from Redis hot cache so client routing completes in milliseconds.',
  },
  {
    name: 'Scoring Engine',
    plane: 'Control Plane',
    layer: 'Regional Application (K8s)',
    responsibility: 'Computes regional health scores, composite trust scores, and incident states',
    notes: 'Runs continuously from event streams or short measurement windows.',
  },
  {
    name: 'Billing and Ledger Service',
    plane: 'Control Plane',
    layer: 'Shared State',
    responsibility: 'Tracks balances, reserved spend, released spend, invoice aggregates, refunds, and disputes',
    notes: 'Append-only internal ledger integrated with Stripe Billing Meters for enterprise invoicing.',
  },
  {
    name: 'Validator Service',
    plane: 'Control Plane',
    layer: 'Regional Application (K8s)',
    responsibility: 'Manages validator membership, signatures, attestations, challenge workflows, and slashing decisions',
    notes: 'Starts as a permissioned quorum until scoring, bundles, and governance are proven.',
  },
  {
    name: 'Operator Console',
    plane: 'Control Plane',
    layer: 'Regional Application (K8s)',
    responsibility: 'Internal and enterprise dashboard for telemetry, incidents, balances, and audits',
    notes: 'Live control surface bound to verified backend telemetry and append-only audit logs.',
  },
];

export const SCHEMA_TABLES: SchemaTableSpec[] = [
  { table: 'providers', domain: 'Provider & Telemetry', partitioning: 'Primary relational', purpose: 'Legal and operational identity for API sellers' },
  { table: 'apis', domain: 'Provider & Telemetry', partitioning: 'Primary relational', purpose: 'Registered API products, endpoints, versions, auth shape, pricing metadata' },
  { table: 'api_regions', domain: 'Provider & Telemetry', partitioning: 'Primary relational', purpose: 'Region-level deployment metadata for each API' },
  { table: 'regional_telemetry', domain: 'Provider & Telemetry', partitioning: 'Time + Region', purpose: 'Time-series p50/p95/p99 measurements, uptime %, and error rate per API per region' },
  { table: 'probe_events', domain: 'Provider & Telemetry', partitioning: 'Time + Region (Immutable)', purpose: 'Immutable signed raw measurements with DNS/TCP/TLS/TTFB and worker signatures' },
  { table: 'route_snapshots', domain: 'Routing', partitioning: 'Time + Redis projection', purpose: 'Periodic derived route recommendations by region and signed policy' },
  { table: 'customers', domain: 'Commercial & Ledger', partitioning: 'RLS tenant-scoped', purpose: 'Buying organizations and autonomous agent operators' },
  { table: 'sdk_credentials', domain: 'Routing', partitioning: 'RLS tenant-scoped', purpose: 'Cryptographic, revocable, scoped auth material and rate entitlements for SDK use' },
  { table: 'usage_events', domain: 'Commercial & Ledger', partitioning: 'Time-partitioned', purpose: 'Atomic billable request or session records emitted by SDKs or gateways' },
  { table: 'usage_aggregates', domain: 'Commercial & Ledger', partitioning: 'Billing window', purpose: 'Rollups by customer, API, region, and billing window synced to Stripe meters' },
  { table: 'prepaid_balances', domain: 'Commercial & Ledger', partitioning: 'Transactional', purpose: 'Available customer credits or escrow-like reserved balances' },
  { table: 'settlement_entries', domain: 'Commercial & Ledger', partitioning: 'Append-only ledger', purpose: 'Immutable ledger debits, credits, holds, refunds, and compensating adjustments' },
  { table: 'validators', domain: 'Validators & Audit', partitioning: 'Primary relational', purpose: 'Permissioned validator identities, stake state, and operational status' },
  { table: 'attestations', domain: 'Validators & Audit', partitioning: 'Time-partitioned', purpose: 'Signed validator conclusions over scoring windows or incidents' },
  { table: 'incidents', domain: 'Validators & Audit', partitioning: 'Primary relational', purpose: 'Outages, degraded regions, fraud signals, or structured dispute cases' },
  { table: 'audit_logs', domain: 'Validators & Audit', partitioning: 'Append-only (SHA-256)', purpose: 'Operator actions, tenant scope, and SHA-256 payload hashes for compliance audits' },
];

export const K8S_WORKLOADS: K8sWorkloadSpec[] = [
  {
    workload: 'Telemetry Ingest API',
    apiVersion: 'autoscaling/v2',
    scalingSignals: 'CPU, Memory, Request Rate, Queue Depth',
    pdbPolicy: 'PodDisruptionBudget (minAvailable: 2)',
    notes: 'Aggressive horizontal scaling on hot-path node pool with idempotent envelope writes.',
  },
  {
    workload: 'Route Beacon Service',
    apiVersion: 'autoscaling/v2',
    scalingSignals: 'CPU, Memory, Request Rate',
    pdbPolicy: 'PodDisruptionBudget (minAvailable: 2)',
    notes: 'Optimized for sub-10ms Redis cache reads behind NGINX / Envoy ingress.',
  },
  {
    workload: 'Scoring Engine',
    apiVersion: 'autoscaling/v2',
    scalingSignals: 'Queue Depth, Stream Lag, Memory',
    pdbPolicy: 'Multi-zone worker pool',
    notes: 'Scaled primarily by consumer backlog rather than raw CPU.',
  },
  {
    workload: 'Billing and Ledger Service',
    apiVersion: 'autoscaling/v2',
    scalingSignals: 'CPU, Memory, Job Queue Depth',
    pdbPolicy: 'Transactional back-office pool',
    notes: 'Prioritizes serializable PostgreSQL ledger safety over raw throughput.',
  },
  {
    workload: 'Operator Console API',
    apiVersion: 'autoscaling/v2',
    scalingSignals: 'CPU, Request Rate',
    pdbPolicy: 'Multi-zone control pool',
    notes: 'Enterprise-visible control surface isolated from data-plane bursts.',
  },
];

export const RELIABILITY_CONTROLS: string[] = [
  'Separate Kubernetes node pools isolating hot-path data-plane services from back-office workers.',
  'PodDisruptionBudgets enforced on Telemetry Ingest API and Route Beacon Service.',
  'Multi-zone clusters across two to three core application regions.',
  'NGINX or Envoy ingress controllers steering traffic and enforcing per-tenant rate limits.',
  'Queue depth and event-stream lag treated as first-class autoscaling/v2 signals.',
];

export const EVENT_FLOW_STEPS = [
  {
    step: '01',
    title: 'Provider Onboarding',
    detail: 'Provider registers API endpoints, regions, auth shape, and SLA commercial profile via Control Plane API, initializing probe schedules and default route policies.',
  },
  {
    step: '02',
    title: 'Scheduled Regional Probing',
    detail: 'Five-region Cloudflare Workers cron fleet executes periodic checks recording DNS, TCP/TLS, HTTP status, latency percentiles, transport failure reason, and worker signature.',
  },
  {
    step: '03',
    title: 'Telemetry Ingestion & Scoring',
    detail: 'Signed probe envelopes post to Ingest API, are validated and deduplicated into immutable storage + time-series tables, and trigger Scoring Engine recalculations.',
  },
  {
    step: '04',
    title: 'Route-Beacon Publication',
    detail: 'Route Beacon publishes policy-weighted snapshots into Redis hot cache so enterprise SDKs resolve failover destinations in milliseconds.',
  },
  {
    step: '05',
    title: 'Usage Capture & Aggregate Settlement',
    detail: 'SDK or gateway emits atomic usage events; Billing Service records append-only settlement entries and syncs aggregated billable windows to Stripe Billing Meters.',
  },
  {
    step: '06',
    title: 'Incident & Challenge Handling',
    detail: 'Threshold breaches or validator disputes auto-open incidents, bundling raw signed probes and attestations for deterministic route suppression, refunds, or governance actions.',
  },
];

export const BILLING_PHASES: BillingPhaseSpec[] = [
  {
    phase: 'Phase 1',
    model: 'Monthly enterprise subscriptions plus metered overage',
    stripeRole: 'Stripe Subscriptions + Billing Meters',
    rationale: 'Fastest path to revenue and simplest enterprise procurement motion.',
  },
  {
    phase: 'Phase 2',
    model: 'Prepaid credits and internal balance ledger',
    stripeRole: 'Stripe invoices for ledger top-ups',
    rationale: 'Enables low-friction machine consumption without per-request card economics.',
  },
  {
    phase: 'Phase 3',
    model: 'Escrow-style reserved balances and automated refunds',
    stripeRole: 'Reconciled settlement statements',
    rationale: 'Supports stronger SLA delivery guarantees and compensating refund entries.',
  },
  {
    phase: 'Phase 4',
    model: 'Optional external settlement rail (x402 USDC)',
    stripeRole: 'Parallel enterprise invoicing',
    rationale: 'Introduced only where customer demand justifies operational and regulatory overhead.',
  },
];

export const VALIDATOR_READINESS_GATES = [
  {
    gate: 'Deterministic scoring rules',
    state: 'CONFIGURED',
    detail: 'Repeatable regional and composite calculations derived strictly from signed probe windows.',
  },
  {
    gate: 'Replayable evidence bundles',
    state: 'CONFIGURED',
    detail: 'Immutable probe_events with SHA-256 digests archived to object storage for independent verification.',
  },
  {
    gate: 'Documented challenge procedures',
    state: 'TARGET',
    detail: 'Structured dispute lifecycle linking validator attestations to incident records.',
  },
  {
    gate: 'Treasury and slashing governance',
    state: 'TARGET',
    detail: 'Fail-closed enforcement gated behind CAPPO authorization, verified PGL evidence, and settlement bindings.',
  },
];

export const SECURITY_DOMAINS = [
  {
    role: 'System Administrator',
    authDomain: 'Operator IAM + Mandatory MFA',
    isolation: 'Full audit_logs recording with SHA-256 hash_payload',
    capabilities: 'Validator quorum management, policy approval, incident resolution, compliance exports',
  },
  {
    role: 'Node Operator',
    authDomain: 'mTLS + Short-Lived Signed Worker Keys',
    isolation: 'Scoped to registered region & probe ingestion endpoints',
    capabilities: 'Emit signed probe_events, submit heartbeats, inspect regional diagnostics',
  },
  {
    role: 'Compliance Auditor',
    authDomain: 'Read-Only SSO + MFA',
    isolation: 'Row-Level Security (RLS) restricted support & export views',
    capabilities: 'Inspect compliance_audit_log, replay evidence bundles, reconcile ledger entries',
  },
  {
    role: 'Guest Developer / Enterprise SDK',
    authDomain: 'Revocable Cryptographic SDK Credentials',
    isolation: 'Strict tenant_name namespace lock with automated key rotation',
    capabilities: 'Read cached Route Beacon snapshots, emit usage_events, inspect tenant spend',
  },
];

export const ROADMAP_PHASES: RoadmapPhaseSpec[] = [
  {
    phase: 'Phase 0',
    title: 'Foundation',
    deliverables: [
      'Formalize control-plane vs data-plane service boundaries',
      'Deploy relational PostgreSQL schema & append-only ledger model',
      'Standardize signed probe event envelope format',
      'Stand up PostgreSQL, Redis, and event-streaming infrastructure',
    ],
  },
  {
    phase: 'Phase 1',
    title: 'Live Telemetry MVP',
    deliverables: [
      'Deploy five-region probe workers via Cloudflare cron triggers',
      'Run Telemetry Ingest API with PostgreSQL persistence',
      'Compute regional scores and expose read-only Route Beacon API',
      'Bind Operator Console directly to live telemetry and incident state',
    ],
  },
  {
    phase: 'Phase 2',
    title: 'Commercial MVP',
    deliverables: [
      'Enable customer accounts, usage_events, and prepaid_balances',
      'Integrate Stripe Billing Meters for subscriptions & aggregated invoicing',
      'Ship Enterprise SDK with policy-aware failover and telemetry hooks',
    ],
  },
  {
    phase: 'Phase 3',
    title: 'Trust & Enforcement',
    deliverables: [
      'Add permissioned validator attestations and challenge workflows',
      'Introduce treasury accounting and governed slashing review',
      'Automate compensating SLA credit and refund ledger entries',
    ],
  },
  {
    phase: 'Phase 4',
    title: 'Protocol Expansion',
    deliverables: [
      'Expand global probe region count beyond initial five regions',
      'Launch custom policy packs and priority routing tiers',
      'Evaluate external atomic settlement rails based on customer demand',
    ],
  },
];

export const KEY_RISKS: RiskItemSpec[] = [
  {
    risk: 'Over-engineering decentralization too early',
    impact: 'Delayed launch and operational fragility',
    mitigation: 'Start with a permissioned validator quorum, then open participation only after scoring and governance stabilize.',
  },
  {
    risk: 'Treating Stripe as an atomic micropayment rail',
    impact: 'Broken unit economics and billing mismatch',
    mitigation: 'Track per-request commitments in an append-only internal balance ledger and reconcile aggregates via Stripe Billing Meters.',
  },
  {
    risk: 'Noisy autoscaling under bursty agent traffic',
    impact: 'Route instability and scoring backlog spikes',
    mitigation: 'Scale Kubernetes workloads via autoscaling/v2 on queue depth and stream lag in addition to memory and CPU.',
  },
  {
    risk: 'Weak measurement evidence model',
    impact: 'Subjective disputes and unverifiable SLA claims',
    mitigation: 'Sign every probe event envelope and retain immutable raw records with SHA-256 digests.',
  },
  {
    risk: 'Read path coupled to raw telemetry tables',
    impact: 'Slow SDK route lookups under load',
    mitigation: 'Publish materialized route_snapshots into Redis so Route Beacon reads avoid scanning telemetry tables.',
  },
];

export const SQL_MIGRATION_SNIPPET = `-- 20260622000000_init_vnp_schema.sql (Hardened for PgBouncer 1.24+, RLS, & x402 v2)
-- Run migrations on direct port 5432 (never PgBouncer transaction mode) with lock_timeout
SET lock_timeout = '5s';
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Multi-Tenant Users with FORCE RLS + per-tenant custom planning
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'Guest Developer'
      CHECK (role IN ('System Administrator', 'Node Operator', 'Compliance Auditor', 'Guest Developer')),
    tenant_name VARCHAR(100) NOT NULL DEFAULT 'Global Public Tenant',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_users_tenant_email ON users(tenant_name, email);
-- Prevent 5-execution generic plan poisoning across skewed tenant sizes:
-- ALTER ROLE vnp_app SET plan_cache_mode = force_custom_plan;

-- 2. API Registry State (x402 v2 PAYMENT-* headers & payment-graph provenance)
CREATE TABLE IF NOT EXISTS api_state (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    api_did VARCHAR(100) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    endpoint TEXT NOT NULL,
    version VARCHAR(50) NOT NULL,
    composite_score DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    x402_compliant BOOLEAN NOT NULL DEFAULT FALSE,
    x402_protocol_version VARCHAR(16) NOT NULL DEFAULT 'v2',
    stability_rating VARCHAR(50) NOT NULL DEFAULT 'Provisional',
    last_measured TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. Regional Telemetry (persist mergeable t-digest/DDSketch for cross-window rollups)
CREATE TABLE IF NOT EXISTS regional_telemetry (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    api_id UUID REFERENCES api_state(id) ON DELETE CASCADE,
    region VARCHAR(50) NOT NULL
      CHECK (region IN ('us-east', 'us-west', 'eu-west', 'ap-southeast', 'ap-northeast')),
    p50_latency_ms INT NOT NULL,
    p95_latency_ms INT NOT NULL,
    p99_latency_ms INT NOT NULL,
    quantile_sketch BYTEA, -- Serialized t-digest / DDSketch; never average scalar percentiles
    sample_count INT NOT NULL DEFAULT 1,
    error_rate_percent DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    uptime_percent DECIMAL(5, 2) NOT NULL DEFAULT 100.00,
    measured_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. x402 / MPP Transactions (atomic (nonce, resource) claim + integer atomic USDC units)
CREATE TABLE IF NOT EXISTS transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    buyer_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    target_api_id UUID REFERENCES api_state(id) ON DELETE RESTRICT,
    microtransaction_id VARCHAR(255) UNIQUE NOT NULL,
    eip3009_nonce VARCHAR(80) NOT NULL,
    settlement_rail VARCHAR(32) NOT NULL DEFAULT 'x402-v2-final',
    amount_atomic_units BIGINT NOT NULL CHECK (amount_atomic_units > 0), -- 10000 = $0.01 USDC
    gas_atomic_units BIGINT NOT NULL DEFAULT 0 CHECK (gas_atomic_units >= 0),
    payment_status VARCHAR(50) NOT NULL DEFAULT 'Pending'
      CHECK (payment_status IN ('Pending', 'Escrowed', 'Settled', 'Refunded', 'Slashed')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    settled_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT uq_transactions_nonce_resource UNIQUE (eip3009_nonce, target_api_id)
);

-- 5. Leaderboard (refreshed asynchronously / CONCURRENTLY + O(1) keyset cursor index)
CREATE TABLE IF NOT EXISTS performance_leaderboard (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    api_id UUID UNIQUE REFERENCES api_state(id) ON DELETE CASCADE,
    monthly_composite_score DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    rank_index INT NOT NULL,
    telemetry_samples_count INT NOT NULL DEFAULT 0,
    best_performing_region VARCHAR(50),
    is_active_champion BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_leaderboard_keyset
  ON performance_leaderboard(monthly_composite_score DESC, api_id DESC);

-- 6. Tamper-Evident Audit Log (per-tenant prev_hash chain + canonical JSON SHA-256)
CREATE TABLE IF NOT EXISTS compliance_audit_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_name VARCHAR(100) NOT NULL,
    tenant_seq BIGINT NOT NULL,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action_type VARCHAR(255) NOT NULL,
    affected_entity VARCHAR(255) NOT NULL,
    prev_hash VARCHAR(64) NOT NULL,
    hash_payload VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_audit_tenant_seq UNIQUE (tenant_name, tenant_seq)
);`;

export const RUST_SQLX_POOL_CONFIG = [
  { param: 'PgBouncer 1.24+ (.extra_float_digits(None))', value: 'Transaction Mode', purpose: 'Disables extra_float_digits startup param so PgBouncer accepts handshakes while multiplexing replicas onto 25-30 PG backends' },
  { param: 'statement_cache_capacity', value: '100 (Default)', purpose: 'Never set to 0 on PgBouncer 1.21+: keeps protocol-level Close evictions active and avoids leaking named statements' },
  { param: 'max_connections / min_connections', value: '50 / 5 (via PgBouncer)', purpose: 'Scales replica pools safely without exhausting PostgreSQL max_connections=100; avoid .persistent(false) outside explicit tx' },
  { param: 'acquire_timeout / lock_timeout', value: '8s / 5s', purpose: 'Prevents Tokio worker starvation and guards DDL migrations against PostgreSQL FIFO ACCESS EXCLUSIVE lock cascades' },
  { param: 'Direct Migration URL (port 5432)', value: 'sqlx::migrate!', purpose: 'Runs session-level pg_advisory_lock migrations directly against PostgreSQL, never through PgBouncer transaction pooling' },
  { param: 'RLS Explicit Tx + Read-Back', value: 'force_custom_plan', purpose: 'Wraps SET LOCAL app.tenant_name in BEGIN..COMMIT with read-back check and plan_cache_mode=force_custom_plan' },
];

export const RUST_DB_SNIPPET = `// Veklom Nexus Protocol (VNP) - Hardened Rust SQLx + PgBouncer 1.24+ Engine
use sqlx::{
    postgres::{PgConnectOptions, PgPoolOptions},
    Error, Pool, Postgres, Transaction,
};
use std::{str::FromStr, time::Duration};

#[derive(Clone)]
pub struct DbStore {
    pub pool: Pool<Postgres>,
}

impl DbStore {
    /// App traffic connects via PgBouncer 1.24+ (transaction mode).
    /// Migrations MUST run against direct_database_url (port 5432).
    pub async fn initialize(
        pooled_database_url: &str,
        direct_database_url: &str,
    ) -> Result<Self, Error> {
        // 1. Run migrations directly on port 5432 (avoids PgBouncer advisory-lock hangs)
        let direct_pool = PgPoolOptions::new()
            .max_connections(2)
            .acquire_timeout(Duration::from_secs(10))
            .connect(direct_database_url)
            .await?;
        sqlx::query("SET lock_timeout = '5s'").execute(&direct_pool).await?;
        sqlx::migrate!("./migrations").run(&direct_pool).await?;
        direct_pool.close().await;

        // 2. App pool via PgBouncer: strip extra_float_digits, keep default statement_cache_capacity(100)
        let opts = PgConnectOptions::from_str(pooled_database_url)?
            .extra_float_digits(None);

        let pool = PgPoolOptions::new()
            .max_connections(50)
            .min_connections(5)
            .acquire_timeout(Duration::from_secs(8))
            .idle_timeout(Duration::from_secs(600))
            .max_lifetime(Duration::from_secs(1800))
            .connect_with(opts)
            .await?;

        Ok(Self { pool })
    }

    /// Explicit transaction wrapper enforcing FORCE RLS + read-back verification.
    pub async fn begin_tenant_tx<'a>(
        &'a self,
        tenant_name: &str,
    ) -> Result<Transaction<'a, Postgres>, Error> {
        let mut tx = self.pool.begin().await?;
        sqlx::query("SELECT set_config('app.tenant_name', $1, true)")
            .bind(tenant_name)
            .execute(&mut *tx)
            .await?;
        let verified: (Option<String>,) =
            sqlx::query_as("SELECT current_setting('app.tenant_name', true)")
                .fetch_one(&mut *tx)
                .await?;
        if verified.0.as_deref() != Some(tenant_name) {
            return Err(Error::Protocol("Tenant RLS read-back mismatch".into()));
        }
        Ok(tx)
    }
}`;

export interface TableUiMappingSpec {
  table: string;
  panelLabel: string;
  targetTab: 'overview' | 'telemetry' | 'beacon' | 'billing' | 'governance' | 'architecture';
  fields: string;
  connection: string;
}

export const TABLE_UI_MAPPINGS: TableUiMappingSpec[] = [
  {
    table: 'users',
    panelLabel: 'Validators & Audits (RBAC)',
    targetTab: 'governance',
    fields: 'id, email, role, tenant_name',
    connection: 'Enforces System Administrator, Node Operator, Compliance Auditor, and Guest Developer permissions with FORCE RLS and explicit tenant read-back checks.',
  },
  {
    table: 'api_state',
    panelLabel: 'Telemetry & Evidence (API Registry)',
    targetTab: 'telemetry',
    fields: 'api_did, name, composite_score, x402_compliant',
    connection: 'Tracks x402 v2 (PAYMENT-* headers, CAIP-2 eip155:8453) compliance and Sybil-resistant VNP Methodology v1.0 composite scores.',
  },
  {
    table: 'regional_telemetry',
    panelLabel: 'Overview & Telemetry Drift',
    targetTab: 'telemetry',
    fields: 'region, p50/p95/p99, quantile_sketch, sample_count',
    connection: 'Drives five-region probe rollups and observed latency drift using raw windows locally and mergeable t-digest / DDSketch sketches in production.',
  },
  {
    table: 'transactions',
    panelLabel: 'Billing & Ledger (x402 / MPP Desk)',
    targetTab: 'billing',
    fields: 'eip3009_nonce, amount_atomic_units, settlement_rail, payment_status',
    connection: 'Claims (nonce, resource) atomically before /settle to block double-delivery replays and stores integer atomic USDC units (10000 = $0.01).',
  },
  {
    table: 'performance_leaderboard',
    panelLabel: 'Overview (Live Ranking Header)',
    targetTab: 'overview',
    fields: 'api_id, monthly_composite_score, rank_index, is_active_champion',
    connection: 'Refreshed asynchronously (REFRESH CONCURRENTLY) and served via O(1) keyset cursor pagination over (composite_score DESC, api_id DESC).',
  },
  {
    table: 'compliance_audit_log',
    panelLabel: 'Validators & Audits (Diagnostics)',
    targetTab: 'governance',
    fields: 'tenant_name, tenant_seq, prev_hash, hash_payload',
    connection: 'Forward-chained canonical JSON SHA-256 records per tenant with Merkle root verification covering both mutations and security/replay denials.',
  },
];

export interface SqlxCliCommandSpec {
  step: string;
  title: string;
  command: string;
  purpose: string;
}

export const SQLX_CLI_COMMANDS: SqlxCliCommandSpec[] = [
  {
    step: 'Install',
    title: 'Install SQLx CLI (PostgreSQL only)',
    command: 'cargo install sqlx-cli --no-default-features --features postgres',
    purpose: 'Installs the sqlx migration CLI compiled strictly with PostgreSQL driver support.',
  },
  {
    step: 'Direct DB',
    title: 'Point Migrations to Direct Port 5432',
    command: 'export DATABASE_URL=postgres://vnp_admin:secure_password@localhost:5432/vnp_ledger',
    purpose: 'Always bypass PgBouncer transaction mode for sqlx-cli and migrations to prevent session pg_advisory_lock deadlocks.',
  },
  {
    step: 'Create',
    title: 'Create New Timestamped Migration',
    command: 'sqlx migrate add add_billing_contracts',
    purpose: 'Generates a new time-prefixed SQL file inside migrations/ tracked by _sqlx_migrations (use -- no-transaction for CONCURRENTLY indexes).',
  },
  {
    step: 'Apply',
    title: 'Run All Pending Migrations',
    command: 'sqlx migrate run',
    purpose: 'Applies pending migrations sequentially with SET lock_timeout = 5s and NOT VALID constraint validation.',
  },
  {
    step: 'Revert',
    title: 'Revert Last Applied Migration',
    command: 'sqlx migrate revert',
    purpose: 'Rolls back the most recent reversible migration step when corresponding down-migration SQL is supplied.',
  },
  {
    step: 'Inspect',
    title: 'Inspect Migration Status',
    command: 'sqlx migrate info',
    purpose: 'Lists every migration and whether it is installed or pending in _sqlx_migrations.',
  },
  {
    step: 'Prepare',
    title: 'Generate Workspace + Test Offline Metadata',
    command: 'cargo sqlx prepare --workspace -- --tests',
    purpose: 'Captures SHA-256 query metadata across all workspace crates and integration tests into .sqlx/ for live-DB-free CI builds.',
  },
  {
    step: 'Offline CI',
    title: 'Enable CI-Only Compile-Time Offline Mode',
    command: 'export SQLX_OFFLINE=true',
    purpose: 'Set strictly in CI/Docker builds (never in local .env or .cargo/config.toml) so developers can run live cargo sqlx prepare.',
  },
];

export interface SecurityHardeningItem {
  component: string;
  vulnerability: string;
  fix: string;
  targetTab: 'overview' | 'telemetry' | 'beacon' | 'billing' | 'governance' | 'architecture';
}

export const SECURITY_HARDENING_MATRIX: SecurityHardeningItem[] = [
  {
    component: 'src/db.rs (PgBouncer 1.24+ & Migrations)',
    vulnerability: 'Multi-replica pool exhaustion, extra_float_digits rejections, statement_cache_capacity(0) leaks, and pg_advisory_lock hangs behind PgBouncer',
    fix: 'Route app traffic through PgBouncer 1.24+ with .extra_float_digits(None), keep default statement cache (100), run migrations direct on port 5432 with lock_timeout = 5s.',
    targetTab: 'architecture',
  },
  {
    component: 'users ↔ RBAC & Tenant Isolation',
    vulnerability: 'SET LOCAL autocommit no-ops, stale SET tenant leakage across pooled sessions, BYPASSRLS table owners, and 5-execution generic plan poisoning',
    fix: 'Enforce FORCE ROW LEVEL SECURITY, wrap queries in explicit BEGIN..COMMIT with current_setting() read-back checks, lead indexes with tenant key, and set plan_cache_mode = force_custom_plan.',
    targetTab: 'governance',
  },
  {
    component: 'api_state ↔ Sybil-Resistant Scoring & x402 v2',
    vulnerability: 'Coordinated ERC-8004 Sybil review rings (59%-90% across EVM chains) and x402 v1/v2 wire header incompatibility',
    fix: 'Never weight raw tx counts or voluntary peer ratings; derive scores from signed probes + verifiable payment-graph / ZK-TEE attestations and require x402 v2 PAYMENT-* headers + CAIP-2 IDs.',
    targetTab: 'telemetry',
  },
  {
    component: 'regional_telemetry ↔ Quantiles & High-Rate Streams',
    vulnerability: 'Invalid averaging of stored scalar p95/p99 percentiles across regions and React main-thread collapse under high-frequency useState updates',
    fix: 'Store mergeable quantile sketches (t-digest / DDSketch) for multi-window rollups, stream via HTTP/2 SSE with monotonic sequence numbers, and render bursts from Float32Array ring buffers.',
    targetTab: 'telemetry',
  },
  {
    component: 'transactions ↔ x402 Replay & Ledger Semantics',
    vulnerability: 'Stateless /verify -> /settle double-delivery ("free shopping") races, treating final x402 settlement as escrow, float rounding, and concurrent agent spend races',
    fix: 'Atomically claim UNIQUE(eip3009_nonce, target_api_id) before /settle (409 on replay), store integer atomic USDC units (10000 = $0.01), separate final x402 from MPP escrow, and reserve budgets inside one DB tx.',
    targetTab: 'billing',
  },
  {
    component: 'performance_leaderboard ↔ Contention & Pagination',
    vulnerability: 'Synchronous trg_recompute_leaderboard lock cascades/deadlocks, LISTEN/NOTIFY AsyncQueueLock thrashing, and O(n) OFFSET pagination drift',
    fix: 'Move ranking to async workers or REFRESH MATERIALIZED VIEW CONCURRENTLY, publish deltas over Redis Streams/PubSub, and paginate via O(1) keyset cursor (composite_score DESC, api_id DESC).',
    targetTab: 'overview',
  },
  {
    component: 'compliance_audit_log ↔ Tamper-Evident Diagnostics',
    vulnerability: 'Isolated per-row hash_payload misses deletions/reordering, JSON key drift breaks cross-language hashing, and DB triggers miss auth/replay denials',
    fix: 'Chain prev_hash per tenant using recursive canonical JSON SHA-256, shard writes via pg_advisory_xact_lock, log app-layer denials (X402_REPLAY_REJECTED, RBAC_VALIDATION_DENIED), and anchor Merkle roots externally.',
    targetTab: 'governance',
  },
];

export type HardeningChecklistDomain =
  | 'src/db.rs'
  | 'SQL Schema & RLS'
  | 'x402 & Ledger'
  | 'SSE & Audit';

export interface HardeningChecklistItem {
  id: string;
  domain: HardeningChecklistDomain;
  fileTarget: string;
  title: string;
  status: 'ENFORCED_IN_CONSOLE' | 'TARGET_POSTGRES_SQLX';
  rationale: string;
  snippet: string;
  targetTab: 'overview' | 'telemetry' | 'beacon' | 'billing' | 'governance' | 'architecture';
}

export const HARDENING_CHECKLIST_ITEMS: HardeningChecklistItem[] = [
  {
    id: 'db-pgbouncer-float',
    domain: 'src/db.rs',
    fileTarget: 'src/db.rs',
    title: 'Strip extra_float_digits & keep statement cache enabled for PgBouncer 1.24+',
    status: 'TARGET_POSTGRES_SQLX',
    rationale:
      'Leaves sqlx default statement_cache_capacity(100) intact so PgBouncer 1.21+ does not leak named statements, strips unsupported startup parameters, and avoids .persistent(false) outside explicit transactions.',
    snippet: `let opts = PgConnectOptions::from_str(pooled_database_url)?
    .extra_float_digits(None);
// Keep default statement_cache_capacity(100); never pass .persistent(false) outside tx`,
    targetTab: 'architecture',
  },
  {
    id: 'db-direct-migrations',
    domain: 'src/db.rs',
    fileTarget: 'src/db.rs + CI',
    title: 'Run sqlx::migrate! & cargo sqlx prepare on direct port 5432 with lock_timeout',
    status: 'TARGET_POSTGRES_SQLX',
    rationale:
      'Prevents indefinite pg_advisory_lock hangs in PgBouncer transaction mode and stops DDL lock queues from cascading across live reads.',
    snippet: `sqlx::query("SET lock_timeout = '5s'").execute(&direct_pool).await?;
sqlx::migrate!("./migrations").run(&direct_pool).await?;`,
    targetTab: 'architecture',
  },
  {
    id: 'db-tenant-tx-hmac',
    domain: 'src/db.rs',
    fileTarget: 'src/db.rs',
    title: 'Wrap RLS tenant queries in BEGIN..COMMIT with HMAC-verified read-back',
    status: 'ENFORCED_IN_CONSOLE',
    rationale:
      'Prevents SET LOCAL autocommit no-ops and pooled tenant bleed by asserting current_setting() inside the transaction and signing session context tokens with HMAC-SHA256.',
    snippet: `let mut tx = self.pool.begin().await?;
sqlx::query("SELECT set_config('app.tenant_name', $1, true)")
    .bind(signed_tenant_token).execute(&mut *tx).await?;
let readback: (Option<String>,) =
    sqlx::query_as("SELECT current_setting('app.tenant_name', true)")
        .fetch_one(&mut *tx).await?;`,
    targetTab: 'governance',
  },
  {
    id: 'sql-force-rls',
    domain: 'SQL Schema & RLS',
    fileTarget: '20260622000000_init_vnp_schema.sql',
    title: 'Enforce FORCE ROW LEVEL SECURITY & disable generic plan poisoning',
    status: 'TARGET_POSTGRES_SQLX',
    rationale:
      'Blocks table-owner BYPASSRLS leaks and stops PostgreSQL from caching a generic seq-scan plan after 5 executions across skewed tenant sizes.',
    snippet: `ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER ROLE vnp_app SET plan_cache_mode = force_custom_plan;
CREATE INDEX IF NOT EXISTS idx_users_tenant_email ON users(tenant_name, email);`,
    targetTab: 'governance',
  },
  {
    id: 'sql-atomic-nonce-claim',
    domain: 'SQL Schema & RLS',
    fileTarget: '20260622000000_init_vnp_schema.sql',
    title: 'Enforce UNIQUE(eip3009_nonce, target_api_id) & BIGINT atomic USDC units',
    status: 'ENFORCED_IN_CONSOLE',
    rationale:
      'Eliminates stateless /verify -> /settle double-delivery races at the database layer and removes floating-point rounding drift across 6-decimal USDC microcents.',
    snippet: `amount_atomic_units BIGINT NOT NULL CHECK (amount_atomic_units > 0),
CONSTRAINT uq_transactions_nonce_resource UNIQUE (eip3009_nonce, target_api_id)`,
    targetTab: 'billing',
  },
  {
    id: 'sql-keyset-leaderboard',
    domain: 'SQL Schema & RLS',
    fileTarget: '20260622000000_init_vnp_schema.sql',
    title: 'Async CONCURRENTLY leaderboard refresh & O(1) keyset pagination index',
    status: 'ENFORCED_IN_CONSOLE',
    rationale:
      'Replaces blocking row-level recompute triggers and O(n) OFFSET scans with non-blocking materialized view refreshes and deterministic keyset cursors.',
    snippet: `CREATE INDEX IF NOT EXISTS idx_leaderboard_keyset
  ON performance_leaderboard(monthly_composite_score DESC, api_id DESC);
-- Refresh via background worker: REFRESH MATERIALIZED VIEW CONCURRENTLY`,
    targetTab: 'overview',
  },
  {
    id: 'x402-atomic-budget-guard',
    domain: 'x402 & Ledger',
    fileTarget: 'Billing & Agent Signer',
    title: 'Reserve concurrent agent spend atomically before EIP-712 signing',
    status: 'ENFORCED_IN_CONSOLE',
    rationale:
      'Solves the "Twelve Agents, One Budget" race by decrementing remaining atomic USDC units inside a single atomic check-and-reserve call (HTTP 409 + AGENT_BUDGET_DENIED on exhaustion).',
    snippet: `UPDATE agent_budgets
SET reserved_atomic_units = reserved_atomic_units + $1
WHERE tenant_id = $2
  AND (cap_atomic_units - reserved_atomic_units) >= $1
RETURNING *;`,
    targetTab: 'billing',
  },
  {
    id: 'x402-v2-verify-hint',
    domain: 'x402 & Ledger',
    fileTarget: 'x402 Settlement Gateway',
    title: 'Treat /verify as a hint; settle final x402 separately from MPP escrow',
    status: 'ENFORCED_IN_CONSOLE',
    rationale:
      'Requires x402 v2 PAYMENT-* headers and CAIP-2 network IDs, claims nonces before delivering responses, and restricts Refund/Slash transitions exclusively to MPP escrow rails.',
    snippet: `// 1. Claim UNIQUE(eip3009_nonce, target_api_id) -> 409 Conflict on replay
// 2. Call facilitator /settle for x402-v2-final (no native escrow/refund)
// 3. Route escrow/refund/slash flows strictly through mpp-escrow contracts`,
    targetTab: 'billing',
  },
  {
    id: 'sse-monotonic-reconcile',
    domain: 'SSE & Audit',
    fileTarget: 'Ingress + /api/v1/stream/events',
    title: 'Disable proxy buffering & reconcile REST vs SSE via monotonic stateSeq',
    status: 'ENFORCED_IN_CONSOLE',
    rationale:
      'Emits X-Accel-Buffering: no with Last-Event-ID resumption and drops stale frames whose stateSeq trails the client high-water mark so two-stream snapshots never regress.',
    snippet: `res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
res.setHeader('Cache-Control', 'no-cache, no-transform');
res.setHeader('X-Accel-Buffering', 'no');
// Client: accept frame only if incoming.stateSeq > lastSeqRef.current`,
    targetTab: 'overview',
  },
  {
    id: 'sse-ring-buffer-canvas',
    domain: 'SSE & Audit',
    fileTarget: 'TelemetryEvidenceView.tsx',
    title: 'Render high-rate latency streams from Float32Array ring buffers via rAF',
    status: 'ENFORCED_IN_CONSOLE',
    rationale:
      'Keeps rapid streaming probe samples in pre-allocated typed arrays outside React useState reconciliation and paints telemetry strips on requestAnimationFrame.',
    snippet: `const ringRef = useRef(new Float32Array(64));
// Write samples into ringRef.current[writeIdx % 64] and paint on requestAnimationFrame`,
    targetTab: 'telemetry',
  },
  {
    id: 'audit-hash-chain',
    domain: 'SSE & Audit',
    fileTarget: 'compliance_audit_log',
    title: 'Forward-chain canonical JSON SHA-256 per tenant & log security denials',
    status: 'ENFORCED_IN_CONSOLE',
    rationale:
      'Chains H(prev_hash || canonical_json) per tenant with Merkle root verification and explicitly logs application-layer rejections (X402_REPLAY_REJECTED, AGENT_BUDGET_DENIED, RBAC_VALIDATION_DENIED).',
    snippet: `hash_payload = sha256(prev_hash || canonical_json({
  tenant_name, tenant_seq, actor, action, resource_id, summary, occurred_at
}))`,
    targetTab: 'governance',
  },
];

