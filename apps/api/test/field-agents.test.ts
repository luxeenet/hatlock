import { describe, it, expect } from 'vitest';
import {
  calculateAgentCommission,
  computeAgentPortfolioHealth,
  generateAgentCode
} from '../src/services/field-agents.js';

describe('Organization & Field Agents Engine', () => {
  it('calculates fixed commissions accurately and guards invalid inputs', () => {
    expect(calculateAgentCommission('FIXED', 25000, 1_000_000)).toBe(25000);
    expect(calculateAgentCommission('FIXED', 25000.6, 500_000)).toBe(25001);
    expect(calculateAgentCommission('FIXED', -5000, 500_000)).toBe(0);
    expect(calculateAgentCommission('FIXED', Number.NaN, 500_000)).toBe(0);
  });

  it('calculates percentage commissions accurately with rounding', () => {
    expect(calculateAgentCommission('PERCENTAGE', 5, 1_000_000)).toBe(50000);
    expect(calculateAgentCommission('PERCENTAGE', 2.5, 650_000)).toBe(16250);
    expect(calculateAgentCommission('PERCENTAGE', 3, 0)).toBe(0);
    expect(calculateAgentCommission('PERCENTAGE', 3, -100_000)).toBe(0);
  });

  it('computes agent portfolio health and default rate', () => {
    expect(computeAgentPortfolioHealth([])).toEqual({
      totalDeals: 0,
      healthyCount: 0,
      atRiskCount: 0,
      healthPercent: 100,
      defaultRatePercent: 0
    });

    const mixed = computeAgentPortfolioHealth([
      'ACTIVE',
      'ACTIVE',
      'COMPLETED',
      'OWNERSHIP_TRANSFERRED',
      'RESTRICTED'
    ]);
    expect(mixed.totalDeals).toBe(5);
    expect(mixed.healthyCount).toBe(4);
    expect(mixed.atRiskCount).toBe(1);
    expect(mixed.defaultRatePercent).toBe(20);
    expect(mixed.healthPercent).toBe(80);

    const allBad = computeAgentPortfolioHealth(['OVERDUE', 'GRACE_PERIOD', 'RESTRICTED', 'DEFAULTED']);
    expect(allBad.healthPercent).toBe(0);
    expect(allBad.defaultRatePercent).toBe(100);
  });

  it('generates prefixed sequential codes per agent type', () => {
    expect(generateAgentCode('FIELD_OFFICER', 0)).toBe('AGT-001');
    expect(generateAgentCode('DEALER_SHOP', 4)).toBe('DLR-005');
    expect(generateAgentCode('SALES_REP', 11)).toBe('REP-012');
    expect(generateAgentCode('RECOVERY_AGENT', 99)).toBe('REC-100');
  });
});
