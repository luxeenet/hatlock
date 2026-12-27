// Pure Organization / Field Agent Helper Engine (Watu-style model)
// NOTE: Keep this module free of top-level prisma/env imports so Vitest can test it cleanly.

export type AgentTypeKey = 'FIELD_OFFICER' | 'DEALER_SHOP' | 'SALES_REP' | 'RECOVERY_AGENT';
export type AgentCommissionMode = 'FIXED' | 'PERCENTAGE';

export function calculateAgentCommission(
  commissionType: AgentCommissionMode,
  commissionRate: number,
  dealAmountTZS: number
): number {
  const safeRate = Number.isFinite(commissionRate) ? Math.max(0, commissionRate) : 0;
  const safeDeal = Number.isFinite(dealAmountTZS) ? Math.max(0, dealAmountTZS) : 0;

  if (commissionType === 'PERCENTAGE') {
    return Math.max(0, Math.round((safeDeal * safeRate) / 100));
  }
  return Math.max(0, Math.round(safeRate));
}

export interface PortfolioHealthResult {
  totalDeals: number;
  healthyCount: number;
  atRiskCount: number;
  healthPercent: number;
  defaultRatePercent: number;
}

const HEALTHY_STATUSES = new Set([
  'ACTIVE',
  'COMPLETED',
  'OWNERSHIP_TRANSFERRED',
  'PAYMENT_VERIFICATION',
  'UNLOCK_PENDING'
]);

const AT_RISK_STATUSES = new Set([
  'OVERDUE',
  'GRACE_PERIOD',
  'PAYMENT_DUE',
  'RESTRICTED',
  'DEFAULTED'
]);

export function computeAgentPortfolioHealth(statuses: string[]): PortfolioHealthResult {
  const totalDeals = statuses.length;
  if (totalDeals === 0) {
    return {
      totalDeals: 0,
      healthyCount: 0,
      atRiskCount: 0,
      healthPercent: 100,
      defaultRatePercent: 0
    };
  }

  let healthyCount = 0;
  let atRiskCount = 0;

  for (const raw of statuses) {
    const status = String(raw || '').toUpperCase();
    if (AT_RISK_STATUSES.has(status)) {
      atRiskCount += 1;
    } else if (HEALTHY_STATUSES.has(status)) {
      healthyCount += 1;
    }
  }

  const evaluated = healthyCount + atRiskCount;
  if (evaluated === 0) {
    return {
      totalDeals,
      healthyCount: 0,
      atRiskCount: 0,
      healthPercent: 100,
      defaultRatePercent: 0
    };
  }

  const defaultRatePercent = Math.round((atRiskCount / evaluated) * 100);
  const healthPercent = 100 - defaultRatePercent;

  return {
    totalDeals,
    healthyCount,
    atRiskCount,
    healthPercent,
    defaultRatePercent
  };
}

export function getAgentCodePrefix(agentType: AgentTypeKey): string {
  switch (agentType) {
    case 'DEALER_SHOP':
      return 'DLR';
    case 'SALES_REP':
      return 'REP';
    case 'RECOVERY_AGENT':
      return 'REC';
    case 'FIELD_OFFICER':
    default:
      return 'AGT';
  }
}

export function generateAgentCode(agentType: AgentTypeKey, existingCount: number): string {
  const prefix = getAgentCodePrefix(agentType);
  const seq = Math.max(1, existingCount + 1);
  return `${prefix}-${String(seq).padStart(3, '0')}`;
}
