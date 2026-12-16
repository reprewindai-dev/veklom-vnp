import React, { useState } from 'react';
import useSWR from 'swr';
import { BILLING_PHASES } from '../../data/architectureSpec';
import type {
  ControlPlaneState,
  LedgerEntryType,
  MicrotransactionStatus,
  SettlementRail,
} from '../../types/console';

interface BillingLedgerViewProps {
  controlState: ControlPlaneState | null;
  onStateUpdated: (nextState: ControlPlaneState) => void;
}

const fetcher = (url: string) => fetch(url).then((r) => r.json());

function txStatusTone(status: MicrotransactionStatus): string {
  switch (status) {
    case 'Settled':
      return 'text-emerald-400';
    case 'Escrowed':
      return 'text-[#FFB800]';
    case 'Refunded':
      return 'text-sky-400';
    case 'Slashed':
      return 'text-rose-400';
    default:
      return 'text-slate-300';
  }
}

export default function BillingLedgerView({
  controlState,
  onStateUpdated,
}: BillingLedgerViewProps) {
  const { data: x402Config } = useSWR<{
    enabled?: boolean;
    network?: string;
    missing_config?: string[];
    environment_mode?: string;
  }>('/api/v1/x402/config', fetcher, { refreshInterval: 30000 });

  const balances = controlState?.balances ?? {
    availableUsd: 0,
    reservedUsd: 0,
    settledUsd: 0,
    refundedUsd: 0,
    entryCount: 0,
  };
  const entries = controlState?.ledgerEntries ?? [];
  const providers = controlState?.providers ?? [];
  const transactions = controlState?.transactions ?? [];
  const agentBudgets = controlState?.agentBudgets ?? [];

  // Atomic Pre-Sign Agent Spend Guard ("Twelve Agents, One Budget")
  const [budgetTenantId, setBudgetTenantId] = useState(
    agentBudgets[0]?.tenantId ?? 'org_enterprise_01',
  );
  const [agentWorkerId, setAgentWorkerId] = useState('agent-worker-01');
  const [reserveAmountUsd, setReserveAmountUsd] = useState('0.004000');
  const [submittingBudget, setSubmittingBudget] = useState(false);
  const [budgetFeedback, setBudgetFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Append-Only Ledger Form
  const [customerId, setCustomerId] = useState('org_enterprise_01');
  const [entryType, setEntryType] = useState<LedgerEntryType>('TOP_UP');
  const [amountUsd, setAmountUsd] = useState('500.00');
  const [reference, setReference] = useState('Stripe prepaid invoice top-up');
  const [stripeMeterSynced, setStripeMeterSynced] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // x402 / MPP Microcent Settlement Form (transactions table)
  const [buyerEmail, setBuyerEmail] = useState('agent-runner@enterprise.dev');
  const [targetApiId, setTargetApiId] = useState<string>(providers[0]?.id ?? 'prov_veklom_core');
  const [txNonce, setTxNonce] = useState('0xeip3009_nonce_001');
  const [settlementRail, setSettlementRail] = useState<SettlementRail>('x402-v2-final');
  const [microAmountUsd, setMicroAmountUsd] = useState('0.003410');
  const [gasFeeUsd, setGasFeeUsd] = useState('0.000125');
  const [initialTxStatus, setInitialTxStatus] = useState<MicrotransactionStatus>('Settled');
  const [submittingTx, setSubmittingTx] = useState(false);
  const [busyTxId, setBusyTxId] = useState<string | null>(null);
  const [txFeedback, setTxFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const generateFreshNonce = () => {
    const suffix = Math.random().toString(16).slice(2, 10);
    setTxNonce(`0xeip3009_${suffix}`);
  };

  const handleReserveAgentBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setBudgetFeedback(null);
    setSubmittingBudget(true);
    try {
      const response = await fetch('/api/v1/budgets/reserve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId: budgetTenantId,
          agentId: agentWorkerId,
          amountUsd: Number(reserveAmountUsd),
        }),
      });
      const payload = await response.json();
      if (payload.state) onStateUpdated(payload.state);
      if (!response.ok) {
        setBudgetFeedback({
          type: 'error',
          text: payload.error || 'Agent budget reservation denied.',
        });
        return;
      }
      setBudgetFeedback({
        type: 'ok',
        text: `Atomically reserved ${Math.round(Number(reserveAmountUsd) * 1_000_000).toLocaleString()} atomic units for ${agentWorkerId}. Remaining: ${payload.budget.remainingAtomicUnits.toLocaleString()} atomic units ($${(payload.budget.remainingAtomicUnits / 1_000_000).toFixed(6)}).`,
      });
    } catch {
      setBudgetFeedback({ type: 'error', text: 'Network error reserving agent spend budget.' });
    } finally {
      setSubmittingBudget(false);
    }
  };

  const handleAppendEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const response = await fetch('/api/v1/ledger/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          entryType,
          amountUsd: Number(amountUsd),
          reference,
          stripeMeterSynced,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setFeedback({ type: 'error', text: payload.error || 'Could not append settlement entry.' });
        return;
      }
      if (payload.state) onStateUpdated(payload.state);
      setFeedback({
        type: 'ok',
        text: `Appended immutable ${payload.entry.entryType} entry ${payload.entry.id} ($${payload.entry.amountUsd.toFixed(2)}, hash:${payload.entry.entryHash}).`,
      });
    } catch {
      setFeedback({ type: 'error', text: 'Network error communicating with Billing and Ledger Service.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxFeedback(null);
    setSubmittingTx(true);
    try {
      const response = await fetch('/api/v1/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buyerEmail,
          targetApiId: targetApiId || providers[0]?.id,
          nonce: txNonce,
          settlementRail,
          amountUsd: Number(microAmountUsd),
          gasFeeUsd: Number(gasFeeUsd),
          paymentStatus: initialTxStatus,
        }),
      });
      const payload = await response.json();
      if (payload.state) onStateUpdated(payload.state);
      if (!response.ok) {
        setTxFeedback({ type: 'error', text: payload.error || 'Could not record microtransaction.' });
        return;
      }
      setTxFeedback({
        type: 'ok',
        text: `Claimed nonce ${payload.transaction.nonce} (${payload.transaction.settlementRail}): ${payload.transaction.amountAtomicUnits.toLocaleString()} atomic units ($${payload.transaction.amountUsd.toFixed(6)}).`,
      });
    } catch {
      setTxFeedback({ type: 'error', text: 'Network error recording microtransaction.' });
    } finally {
      setSubmittingTx(false);
    }
  };

  const handleTransitionTx = async (txId: string, status: MicrotransactionStatus) => {
    setBusyTxId(txId);
    setTxFeedback(null);
    try {
      const response = await fetch(`/api/v1/transactions/${txId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setTxFeedback({ type: 'error', text: payload.error || 'Could not update transaction status.' });
        return;
      }
      if (payload.state) onStateUpdated(payload.state);
      setTxFeedback({
        type: 'ok',
        text: `Transitioned ${payload.transaction.microtransactionId} to ${payload.transaction.paymentStatus}.`,
      });
    } catch {
      setTxFeedback({ type: 'error', text: 'Network error updating transaction status.' });
    } finally {
      setBusyTxId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Append-Only Balance Readout */}
      <section aria-label="Ledger balances" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">Available Prepaid Balance</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white">
            ${balances.availableUsd.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">prepaid_balances · LOCAL_SESSION</div>
        </div>

        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">Escrow Reserved Spend</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-400">
            ${balances.reservedUsd.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">Active SLA spend holds</div>
        </div>

        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">Settled Usage Total</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
            ${balances.settledUsd.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">Aggregated for Stripe meters</div>
        </div>

        <div className="surface-panel p-5">
          <div className="text-xs text-slate-400 mb-2">x402 Settlement Rail</div>
          <div className={`text-lg font-bold font-mono ${x402Config?.enabled ? 'text-emerald-400' : 'text-amber-400'}`}>
            {x402Config?.enabled ? `Live (${x402Config.network ?? 'base'})` : 'Config Incomplete'}
          </div>
          <div className="text-xs text-slate-500 mt-2 truncate">
            {x402Config?.missing_config?.[0] ?? '/api/v1/x402/config'}
          </div>
        </div>
      </section>

      {/* x402 v2 Settlement & MPP Escrow Microcent Desk (transactions table) */}
      <section className="surface-panel p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">x402 v2 Final Settlement &amp; MPP Escrow Desk</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Canonical x402 v2 is final on-chain EIP-3009 settlement (not native escrow); escrow holds require MPP or an external contract wrapper. Claims UNIQUE(eip3009_nonce, target_api_id) before /settle to block double-delivery replays and stores integer atomic USDC units.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
            transactions · {transactions.length} records · LOCAL_SESSION
          </span>
        </div>

        <form onSubmit={handleRecordTransaction} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-3 block space-y-1">
            <span className="text-xs text-slate-400">Buyer / Agent Identity</span>
            <input
              type="text"
              value={buyerEmail}
              onChange={(e) => setBuyerEmail(e.target.value)}
              className="console-input font-mono"
              required
            />
          </label>
          <label className="md:col-span-3 block space-y-1">
            <span className="text-xs text-slate-400">Target API</span>
            <select
              value={targetApiId}
              onChange={(e) => setTargetApiId(e.target.value)}
              className="console-input"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.apiName}
                </option>
              ))}
            </select>
          </label>
          <div className="md:col-span-3 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">EIP-3009 Nonce (Unique Claim)</span>
              <button
                type="button"
                onClick={generateFreshNonce}
                className="text-[11px] font-mono text-[#FFB800] hover:underline cursor-pointer"
              >
                New Nonce
              </button>
            </div>
            <input
              type="text"
              aria-label="EIP-3009 Nonce"
              value={txNonce}
              onChange={(e) => setTxNonce(e.target.value)}
              className="console-input font-mono"
              required
            />
          </div>
          <label className="md:col-span-3 block space-y-1">
            <span className="text-xs text-slate-400">Settlement Rail</span>
            <select
              value={settlementRail}
              onChange={(e) => {
                const nextRail = e.target.value as SettlementRail;
                setSettlementRail(nextRail);
                setInitialTxStatus(nextRail === 'x402-v2-final' ? 'Settled' : 'Escrowed');
              }}
              className="console-input"
            >
              <option value="x402-v2-final">x402 v2 Final (EIP-3009)</option>
              <option value="mpp-escrow">MPP / External Escrow</option>
            </select>
          </label>

          <label className="md:col-span-3 block space-y-1">
            <span className="text-xs text-slate-400">Amount (USD, 6-dec)</span>
            <input
              type="number"
              min="0.000001"
              step="0.000001"
              value={microAmountUsd}
              onChange={(e) => setMicroAmountUsd(e.target.value)}
              className="console-input font-mono tabular-nums"
              required
            />
          </label>
          <label className="md:col-span-3 block space-y-1">
            <span className="text-xs text-slate-400">Gas Fee (USD)</span>
            <input
              type="number"
              min="0"
              step="0.000001"
              value={gasFeeUsd}
              onChange={(e) => setGasFeeUsd(e.target.value)}
              className="console-input font-mono tabular-nums"
              required
            />
          </label>
          <label className="md:col-span-3 block space-y-1">
            <span className="text-xs text-slate-400">Initial State</span>
            <select
              value={initialTxStatus}
              onChange={(e) => setInitialTxStatus(e.target.value as MicrotransactionStatus)}
              className="console-input"
            >
              {settlementRail === 'mpp-escrow' && <option value="Escrowed">Escrowed</option>}
              <option value="Pending">Pending</option>
              <option value="Settled">Settled</option>
            </select>
          </label>
          <div className="md:col-span-3">
            <button type="submit" disabled={submittingTx} className="btn-amber w-full">
              {submittingTx ? 'Claiming Nonce...' : 'Claim Nonce & Record Tx'}
            </button>
          </div>
          <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-mono tabular-nums">
            <span>
              Atomic USDC Units: {Math.round(Number(microAmountUsd || 0) * 1_000_000).toLocaleString()} (+{Math.round(Number(gasFeeUsd || 0) * 1_000_000).toLocaleString()} gas)
            </span>
            <span>Re-submitting an existing nonce tests HTTP 409 replay rejection</span>
          </div>
        </form>

        {txFeedback && (
          <div
            role="status"
            className={`text-xs px-3 py-2 rounded-lg border ${
              txFeedback.type === 'ok'
                ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
            }`}
          >
            {txFeedback.text}
          </div>
        )}

        {transactions.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-400 border-t border-[#1D2028]">
            No microcent transactions recorded in this session. Submit a commitment above to claim a unique EIP-3009 nonce and test atomic replay rejection.
          </div>
        ) : (
          <div className="overflow-x-auto border-t border-[#1D2028] pt-3">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Tx ID / Nonce</th>
                  <th className="py-2.5 pr-4 font-medium">Buyer / Target API</th>
                  <th className="py-2.5 pr-4 font-medium">Rail</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Amount / Atomic Units</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-mono whitespace-nowrap">
                      <div className="text-slate-200">{tx.microtransactionId}</div>
                      <div className="text-[11px] text-slate-500">{tx.nonce}</div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="text-slate-100 font-medium">{tx.targetApiName}</div>
                      <div className="text-slate-500 font-mono text-[11px]">{tx.buyerEmail}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-400 whitespace-nowrap">
                      {tx.settlementRail === 'x402-v2-final' ? 'x402 v2 final' : 'MPP escrow'}
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-right">
                      <div className="text-white font-semibold">${tx.amountUsd.toFixed(6)}</div>
                      <div className="text-slate-500 text-[11px]">
                        {tx.amountAtomicUnits.toLocaleString()} atomic · +{tx.gasAtomicUnits.toLocaleString()} gas
                      </div>
                    </td>
                    <td className={`py-3 pr-4 font-mono font-semibold whitespace-nowrap ${txStatusTone(tx.paymentStatus)}`}>
                      {tx.paymentStatus}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {tx.paymentStatus !== 'Settled' && (
                          <button
                            type="button"
                            disabled={busyTxId === tx.id}
                            onClick={() => handleTransitionTx(tx.id, 'Settled')}
                            className="btn-amber text-xs py-1 px-2.5"
                          >
                            Settle
                          </button>
                        )}
                        {tx.settlementRail === 'mpp-escrow' && tx.paymentStatus !== 'Refunded' && (
                          <button
                            type="button"
                            disabled={busyTxId === tx.id}
                            onClick={() => handleTransitionTx(tx.id, 'Refunded')}
                            className="btn-secondary text-xs py-1 px-2.5"
                          >
                            Refund
                          </button>
                        )}
                        {tx.settlementRail === 'mpp-escrow' && tx.paymentStatus !== 'Slashed' && (
                          <button
                            type="button"
                            disabled={busyTxId === tx.id}
                            onClick={() => handleTransitionTx(tx.id, 'Slashed')}
                            className="btn-secondary text-xs py-1 px-2.5 text-rose-300"
                          >
                            Slash
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Atomic Pre-Sign Agent Spend Guard ("Twelve Agents, One Budget") */}
      <section className="surface-panel p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#20232B] pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Atomic Pre-Sign Agent Spend Guard</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Prevents concurrent agents from overspending a shared budget before EIP-712 signing. Exhaustion returns HTTP 409 Conflict and records an AGENT_BUDGET_DENIED audit chain entry.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
            agent_budgets · {agentBudgets.length} pool{agentBudgets.length === 1 ? '' : 's'} · LOCAL_SESSION
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-6 space-y-3">
            {agentBudgets.map((pool) => {
              const pctUsed =
                pool.capAtomicUnits > 0
                  ? Math.min(100, Math.round((pool.reservedAtomicUnits / pool.capAtomicUnits) * 100))
                  : 0;
              return (
                <div key={pool.tenantId} className="surface-subtle p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span className="text-[#FFB800] font-semibold">{pool.tenantId}</span>
                    <span className="text-slate-400 tabular-nums">
                      {pool.reservationCount} atomic claim{pool.reservationCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                    <div>
                      <div className="text-slate-500 text-[11px]">Cap</div>
                      <div className="text-white font-semibold">${(pool.capAtomicUnits / 1_000_000).toFixed(6)}</div>
                      <div className="text-slate-500 text-[10px]">{pool.capAtomicUnits.toLocaleString()} atomic</div>
                    </div>
                    <div>
                      <div className="text-slate-500 text-[11px]">Reserved</div>
                      <div className="text-amber-400 font-semibold">${(pool.reservedAtomicUnits / 1_000_000).toFixed(6)}</div>
                      <div className="text-slate-500 text-[10px]">{pool.reservedAtomicUnits.toLocaleString()} atomic</div>
                    </div>
                    <div>
                      <div className="text-slate-500 text-[11px]">Remaining</div>
                      <div className={pool.remainingAtomicUnits > 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                        ${(pool.remainingAtomicUnits / 1_000_000).toFixed(6)}
                      </div>
                      <div className="text-slate-500 text-[10px]">{pool.remainingAtomicUnits.toLocaleString()} atomic</div>
                    </div>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#0A0B0E] overflow-hidden border border-[#1E2129]">
                    <div
                      className={`h-full transition-all ${pctUsed >= 90 ? 'bg-rose-500' : 'bg-[#FFB800]'}`}
                      style={{ width: `${pctUsed}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleReserveAgentBudget} className="lg:col-span-6 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Tenant Pool</span>
                <input
                  type="text"
                  aria-label="Budget Tenant Pool"
                  value={budgetTenantId}
                  onChange={(e) => setBudgetTenantId(e.target.value)}
                  className="console-input font-mono"
                  required
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Agent Worker ID</span>
                <input
                  type="text"
                  aria-label="Agent Worker ID"
                  value={agentWorkerId}
                  onChange={(e) => setAgentWorkerId(e.target.value)}
                  className="console-input font-mono"
                  required
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Reserve (USD, 6-dec)</span>
                <input
                  type="number"
                  aria-label="Reserve Amount USD"
                  min="0.000001"
                  step="0.000001"
                  value={reserveAmountUsd}
                  onChange={(e) => setReserveAmountUsd(e.target.value)}
                  className="console-input font-mono tabular-nums"
                  required
                />
              </label>
            </div>

            {budgetFeedback && (
              <div
                role="status"
                className={`text-xs px-3 py-2 rounded-lg border ${
                  budgetFeedback.type === 'ok'
                    ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
                }`}
              >
                {budgetFeedback.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                Claiming {Math.round(Number(reserveAmountUsd || 0) * 1_000_000).toLocaleString()} atomic USDC units before signature
              </span>
              <button type="submit" disabled={submittingBudget} className="btn-amber">
                {submittingBudget ? 'Reserving...' : 'Reserve Pre-Sign Budget'}
              </button>
            </div>
          </form>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Append-Only Ledger Entry Form */}
        <section className="xl:col-span-5 surface-panel p-6 space-y-5">
          <div className="border-b border-[#20232B] pb-4">
            <h2 className="text-lg font-bold text-white">Append Settlement Entry</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Strict append-only accounting: balances are derived solely by summing immutable compensating entries, never mutating prior rows.
            </p>
          </div>

          <form onSubmit={handleAppendEntry} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs text-slate-400">Customer / Tenant ID</span>
              <input
                type="text"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="console-input font-mono"
                required
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Entry Type</span>
                <select
                  value={entryType}
                  onChange={(e) => setEntryType(e.target.value as LedgerEntryType)}
                  className="console-input"
                >
                  <option value="TOP_UP">Prepaid Top-Up</option>
                  <option value="RESERVATION">Escrow Reservation</option>
                  <option value="SETTLEMENT">Usage Settlement</option>
                  <option value="REFUND">SLA Refund / Credit</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Amount (USD)</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amountUsd}
                  onChange={(e) => setAmountUsd(e.target.value)}
                  className="console-input font-mono tabular-nums"
                  required
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs text-slate-400">Audit Reference / Invoice ID</span>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. Stripe meter window 2026-11"
                className="console-input"
                required
              />
            </label>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={stripeMeterSynced}
                onChange={(e) => setStripeMeterSynced(e.target.checked)}
                className="accent-[#FFB800] w-4 h-4 rounded"
              />
              Flag aggregate for Stripe Billing Meter reconciliation
            </label>

            {feedback && (
              <div
                role="status"
                className={`text-xs px-3 py-2 rounded-lg border ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <button type="submit" disabled={submitting} className="btn-amber w-full">
              {submitting ? 'Appending...' : 'Append Immutable Entry'}
            </button>
          </form>
        </section>

        {/* Staged Billing & Escrow Strategy */}
        <section className="xl:col-span-7 surface-panel p-6 space-y-4">
          <div className="border-b border-[#20232B] pb-4">
            <h2 className="text-lg font-bold text-white">Aggregate Billing &amp; Escrow Strategy</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Stripe powers contract-grade enterprise invoicing and Billing Meters rather than per-request card charging; internal commitments settle against the append-only ledger.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2 pr-4 font-medium">Phase</th>
                  <th className="py-2 pr-4 font-medium">Billing Model</th>
                  <th className="py-2 pr-4 font-medium">External Rail</th>
                  <th className="py-2 font-medium">Rationale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {BILLING_PHASES.map((row) => (
                  <tr key={row.phase} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-mono text-[#FFB800] whitespace-nowrap">{row.phase}</td>
                    <td className="py-3 pr-4 text-slate-200 font-medium">{row.model}</td>
                    <td className="py-3 pr-4 text-slate-300">{row.stripeRole}</td>
                    <td className="py-3 text-slate-400 leading-relaxed">{row.rationale}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Append-Only Settlement Ledger Table */}
      <section className="surface-panel p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#20232B] pb-3">
          <h2 className="text-base font-bold text-white">Append-Only Settlement Ledger</h2>
          <span className="text-xs font-mono text-slate-500">settlement_entries · {entries.length} entries</span>
        </div>

        {entries.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            No settlement entries recorded in this session. Append a Prepaid Top-Up above to initialize a tenant balance.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#20232B] text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Entry ID</th>
                  <th className="py-2.5 pr-4 font-medium">Customer</th>
                  <th className="py-2.5 pr-4 font-medium">Type</th>
                  <th className="py-2.5 pr-4 font-medium">Reference</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Amount (USD)</th>
                  <th className="py-2.5 font-medium text-right">Chain Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1D24]">
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-mono text-slate-300">{entry.id}</td>
                    <td className="py-3 pr-4 font-mono text-slate-200">{entry.customerId}</td>
                    <td className="py-3 pr-4 font-mono text-slate-300">{entry.entryType}</td>
                    <td className="py-3 pr-4 text-slate-400">
                      {entry.reference}
                      {entry.stripeMeterSynced ? ' · Stripe Meter' : ''}
                    </td>
                    <td
                      className={`py-3 pr-4 font-mono tabular-nums text-right font-semibold ${
                        entry.entryType === 'TOP_UP' || entry.entryType === 'REFUND'
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                      }`}
                    >
                      ${entry.amountUsd.toFixed(2)}
                    </td>
                    <td className="py-3 font-mono text-right text-slate-500">{entry.entryHash}</td>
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
