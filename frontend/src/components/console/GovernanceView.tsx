import React, { useDeferredValue, useState } from 'react';
import { Search } from 'lucide-react';
import { SECURITY_DOMAINS, VALIDATOR_READINESS_GATES } from '../../data/architectureSpec';
import type { ControlPlaneState, IncidentStatus, RbacRole } from '../../types/console';

interface GovernanceViewProps {
  controlState: ControlPlaneState | null;
  onStateUpdated: (nextState: ControlPlaneState) => void;
}

const RBAC_ROLES: RbacRole[] = [
  'System Administrator',
  'Node Operator',
  'Compliance Auditor',
  'Guest Developer',
];

export default function GovernanceView({
  controlState,
  onStateUpdated,
}: GovernanceViewProps) {
  const incidents = controlState?.incidents ?? [];
  const auditLogs = controlState?.auditLogs ?? [];
  const auditVerification = controlState?.auditVerification;
  const users = controlState?.users ?? [];

  const [busyIncidentId, setBusyIncidentId] = useState<string | null>(null);
  const [incidentError, setIncidentError] = useState<string | null>(null);

  // RBAC User Provisioning Form State
  const [userEmail, setUserEmail] = useState('');
  const [userRole, setUserRole] = useState<RbacRole>('Node Operator');
  const [tenantName, setTenantName] = useState('Global Public Tenant');
  const [submittingUser, setSubmittingUser] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [userFeedback, setUserFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // HMAC-SHA256 RLS Read-Back Verification State
  const [verifyingRls, setVerifyingRls] = useState(false);
  const [rlsCheck, setRlsCheck] = useState<{
    tenantName: string;
    signedToken: string;
    verified: boolean;
  } | null>(null);

  // Audit Log Filter State (deferred for React 19 responsiveness)
  const [auditQuery, setAuditQuery] = useState('');
  const deferredAuditQuery = useDeferredValue(auditQuery);

  const filteredAuditLogs = auditLogs.filter((log) => {
    const q = deferredAuditQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      log.action.toLowerCase().includes(q) ||
      log.actor.toLowerCase().includes(q) ||
      log.tenantName.toLowerCase().includes(q) ||
      log.resourceId.toLowerCase().includes(q) ||
      log.summary.toLowerCase().includes(q)
    );
  });

  const handleTransition = async (incidentId: string, status: IncidentStatus) => {
    setBusyIncidentId(incidentId);
    setIncidentError(null);
    try {
      const response = await fetch(`/api/v1/incidents/${incidentId}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          rationale: `Operator transitioned incident to ${status} after evidence review.`,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setIncidentError(payload.error || 'Failed to update incident status.');
        return;
      }
      if (payload.state) onStateUpdated(payload.state);
    } catch {
      setIncidentError('Network error while transitioning incident.');
    } finally {
      setBusyIncidentId(null);
    }
  };

  const handleProvisionUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFeedback(null);
    setSubmittingUser(true);
    try {
      const response = await fetch('/api/v1/control/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: userEmail,
          role: userRole,
          tenantName,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setUserFeedback({ type: 'error', text: payload.error || 'Could not provision user.' });
        return;
      }
      if (payload.state) onStateUpdated(payload.state);
      setUserFeedback({
        type: 'ok',
        text: `Provisioned ${payload.user.email} (${payload.user.role}) in ${payload.user.tenantName}.`,
      });
      setUserEmail('');
    } catch {
      setUserFeedback({ type: 'error', text: 'Network error communicating with Control Plane API.' });
    } finally {
      setSubmittingUser(false);
    }
  };

  const handleRoleChange = async (userId: string, nextRole: RbacRole) => {
    setBusyUserId(userId);
    setUserFeedback(null);
    try {
      const response = await fetch(`/api/v1/control/users/${userId}/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setUserFeedback({ type: 'error', text: payload.error || 'Could not update RBAC role.' });
        return;
      }
      if (payload.state) onStateUpdated(payload.state);
      setUserFeedback({
        type: 'ok',
        text: `Updated ${payload.user.email} role to ${payload.user.role}.`,
      });
    } catch {
      setUserFeedback({ type: 'error', text: 'Network error updating user role.' });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleVerifyRlsContext = async () => {
    setVerifyingRls(true);
    try {
      const response = await fetch('/api/v1/security/rls-sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantName }),
      });
      if (!response.ok) return;
      const payload = (await response.json()) as {
        tenantName: string;
        signedToken: string;
        verified: boolean;
      };
      setRlsCheck(payload);
    } catch {
      // Ignore transient network errors
    } finally {
      setVerifyingRls(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Live Incident & Validator Challenge Queue */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Incident &amp; Challenge Workflow</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Degradation breaches from signed probes automatically open incidents for deterministic review, route suppression, or compensating refunds.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap">incidents · {incidents.length} total</span>
        </div>

        {incidentError && (
          <div role="alert" className="text-xs px-3 py-2 rounded-lg border bg-rose-950/30 border-rose-500/30 text-rose-300">
            {incidentError}
          </div>
        )}

        {incidents.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            No open incidents. Submit a probe envelope with HTTP 5xx or latency above SLA in Telemetry &amp; Evidence to trigger an incident.
          </div>
        ) : (
          <div className="divide-y divide-[#1D2028]">
            {incidents.map((inc) => (
              <div key={inc.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <span className={inc.severity === 'CRITICAL' ? 'text-rose-400 font-semibold' : 'text-amber-400 font-semibold'}>
                      {inc.severity}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-300">{inc.id}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400">{inc.region}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-[#FFB800]">{inc.status}</span>
                  </div>
                  <div className="text-sm font-semibold text-white">{inc.title}</div>
                  <div className="text-xs text-slate-400">{inc.rationale}</div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {inc.status !== 'INVESTIGATING' && inc.status !== 'RESOLVED' && (
                    <button
                      type="button"
                      disabled={busyIncidentId === inc.id}
                      onClick={() => handleTransition(inc.id, 'INVESTIGATING')}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      Mark Investigating
                    </button>
                  )}
                  {inc.status !== 'CHALLENGED' && inc.status !== 'RESOLVED' && (
                    <button
                      type="button"
                      disabled={busyIncidentId === inc.id}
                      onClick={() => handleTransition(inc.id, 'CHALLENGED')}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      Open Dispute
                    </button>
                  )}
                  {inc.status !== 'RESOLVED' && (
                    <button
                      type="button"
                      disabled={busyIncidentId === inc.id}
                      onClick={() => handleTransition(inc.id, 'RESOLVED')}
                      className="btn-amber text-xs py-1.5 px-3"
                    >
                      Resolve Incident
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* RBAC Users & Tenant Namespace Manager (users table) */}
      <section className="surface-panel p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">RBAC Users &amp; Tenant Namespaces</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Maps directly to PostgreSQL users table (id, email, role, tenant_name). Every provisioning or role update emits a SHA-256 compliance audit record.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleVerifyRlsContext}
              disabled={verifyingRls}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              {verifyingRls ? 'Verifying...' : 'Test HMAC RLS Read-Back'}
            </button>
            <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
              users · {users.length} provisioned · LOCAL_SESSION
            </span>
          </div>
        </div>

        {rlsCheck && (
          <div
            role="status"
            className="surface-subtle px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
          >
            <span className={rlsCheck.verified ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
              {rlsCheck.verified ? 'HMAC RLS VERIFIED' : 'HMAC RLS MISMATCH'} · {rlsCheck.tenantName}
            </span>
            <span className="text-slate-400 truncate max-w-full">
              Token: {rlsCheck.signedToken.slice(0, 44)}…
            </span>
          </div>
        )}

        <form onSubmit={handleProvisionUser} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-4 block space-y-1">
            <span className="text-xs text-slate-400">Operator / Member Email</span>
            <input
              type="email"
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
              placeholder="ops@veklom.dev"
              className="console-input font-mono"
              required
            />
          </label>
          <label className="md:col-span-3 block space-y-1">
            <span className="text-xs text-slate-400">RBAC Role</span>
            <select
              value={userRole}
              onChange={(e) => setUserRole(e.target.value as RbacRole)}
              className="console-input"
            >
              {RBAC_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label className="md:col-span-3 block space-y-1">
            <span className="text-xs text-slate-400">Tenant Namespace</span>
            <input
              type="text"
              value={tenantName}
              onChange={(e) => setTenantName(e.target.value)}
              placeholder="Global Public Tenant"
              className="console-input"
              required
            />
          </label>
          <div className="md:col-span-2">
            <button type="submit" disabled={submittingUser} className="btn-amber w-full">
              {submittingUser ? 'Saving...' : 'Provision User'}
            </button>
          </div>
        </form>

        {userFeedback && (
          <div
            role="status"
            className={`text-xs px-3 py-2 rounded-lg border ${
              userFeedback.type === 'ok'
                ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
            }`}
          >
            {userFeedback.text}
          </div>
        )}

        {users.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-400 border-t border-[#1D2028]">
            No tenant users provisioned in this session. Add an operator or auditor above to test live RBAC role transitions.
          </div>
        ) : (
          <div className="overflow-x-auto border-t border-[#1D2028] pt-3">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2 pr-4 font-medium">User ID</th>
                  <th className="py-2 pr-4 font-medium">Email</th>
                  <th className="py-2 pr-4 font-medium">Tenant Namespace</th>
                  <th className="py-2 font-medium text-right">Assigned RBAC Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-4 font-mono text-slate-400 whitespace-nowrap">{u.id}</td>
                    <td className="py-2.5 pr-4 font-mono text-white">{u.email}</td>
                    <td className="py-2.5 pr-4 text-slate-300">{u.tenantName}</td>
                    <td className="py-2.5 text-right">
                      <select
                        aria-label={`Role for ${u.email}`}
                        value={u.role}
                        disabled={busyUserId === u.id}
                        onChange={(e) => handleRoleChange(u.id, e.target.value as RbacRole)}
                        className="console-input py-1 text-xs w-auto inline-block"
                      >
                        {RBAC_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Permissioned Validator Quorum Readiness */}
        <section className="xl:col-span-5 surface-panel p-6 space-y-4">
          <div className="border-b border-[#20232B] pb-4">
            <h2 className="text-base font-bold text-white">Validator Quorum Readiness Gates</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Validator participation starts permissioned until all four deterministic governance capabilities are proven.
            </p>
          </div>
          <div className="divide-y divide-[#1D2028]">
            {VALIDATOR_READINESS_GATES.map((item) => (
              <div key={item.gate} className="py-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-slate-100">{item.gate}</span>
                  <span
                    className={`font-mono text-xs ${
                      item.state === 'CONFIGURED' ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {item.state}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>

        {/* RBAC & Multi-Tenant RLS Security Domains */}
        <section className="xl:col-span-7 surface-panel p-6 space-y-4">
          <div className="border-b border-[#20232B] pb-4">
            <h2 className="text-base font-bold text-white">RBAC &amp; Row-Level Security Domains</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Aligns PostgreSQL users role constraints with strict tenant_name isolation and MFA-gated operator workflows.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2 pr-4 font-medium">Role</th>
                  <th className="py-2 pr-4 font-medium">Auth Domain</th>
                  <th className="py-2 pr-4 font-medium">Isolation</th>
                  <th className="py-2 font-medium">Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {SECURITY_DOMAINS.map((row) => (
                  <tr key={row.role} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-medium text-slate-100 whitespace-nowrap">{row.role}</td>
                    <td className="py-3 pr-4 text-slate-300">{row.authDomain}</td>
                    <td className="py-3 pr-4 text-slate-400">{row.isolation}</td>
                    <td className="py-3 text-slate-400">{row.capabilities}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Compliance Audit Log (Forward Hash Chaining + Merkle Root Integrity) */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#20232B] pb-3">
          <div>
            <h2 className="text-base font-bold text-white">Tamper-Evident Compliance Audit Log</h2>
            <p className="text-xs text-slate-400">
              Per-tenant forward hash chain (H(prev_hash || canonical_json)) capturing both state mutations and application-layer security rejections (X402_REPLAY_REJECTED, RBAC_VALIDATION_DENIED).
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="Filter audit log..."
                aria-label="Filter compliance audit log"
                className="console-input pl-8 py-1.5 text-xs w-48"
              />
            </div>
            <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
              {filteredAuditLogs.length} / {auditLogs.length}
            </span>
          </div>
        </div>

        {auditVerification && (
          <div className="surface-subtle px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
            <div className="flex flex-wrap items-center gap-2">
              <span className={auditVerification.valid ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                {auditVerification.valid ? 'CHAIN VERIFIED' : `CHAIN BROKEN (${auditVerification.brokenEntryId})`}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300 tabular-nums">{auditVerification.checkedRecords} records</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400 tabular-nums">{auditVerification.tenantChains} tenant chains</span>
            </div>
            <div className="text-slate-400 truncate max-w-full">
              Merkle Root: <span className="text-[#FFB800]">{auditVerification.merkleRoot.slice(0, 20)}…</span>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#20232B] text-slate-500">
                <th className="py-2 pr-4 font-medium">Action / Seq</th>
                <th className="py-2 pr-4 font-medium">Actor / Tenant</th>
                <th className="py-2 pr-4 font-medium">Entity</th>
                <th className="py-2 pr-4 font-medium">Summary</th>
                <th className="py-2 font-medium text-right">Prev → Row SHA-256</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1D24]">
              {filteredAuditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    No compliance audit records match &ldquo;{auditQuery}&rdquo;.
                  </td>
                </tr>
              ) : (
                filteredAuditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-4 font-mono whitespace-nowrap">
                      <div className={log.action.includes('REJECTED') || log.action.includes('DENIED') ? 'text-rose-400 font-semibold' : 'text-[#FFB800]'}>
                        {log.action}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">seq #{log.tenantSeq}</div>
                    </td>
                    <td className="py-2.5 pr-4 text-slate-300">
                      <div>{log.actor}</div>
                      <div className="text-[11px] text-slate-500">{log.tenantName}</div>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-400 whitespace-nowrap">
                      {log.resourceType}:{log.resourceId}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-300">{log.summary}</td>
                    <td className="py-2.5 font-mono text-right text-slate-500 whitespace-nowrap">
                      <div>{log.hashPayload.slice(0, 12)}…</div>
                      <div className="text-[10px] text-slate-600">prev {log.prevHash.slice(0, 8)}</div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
