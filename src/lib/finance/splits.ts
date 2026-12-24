import type { SplitMethod } from "@/lib/types";

export interface SplitAllocation {
  memberId: string;
  amountPaise: number;
  percentage?: number;
  shares?: number;
}

export interface SplitValidationResult {
  allocations: SplitAllocation[];
  valid: boolean;
  error?: string;
}

/**
 * Largest-remainder deterministic integer distribution so that
 * sum(allocations.amountPaise) ALWAYS equals totalPaise down to the last paisa.
 */
function distributeByWeights(
  totalPaise: number,
  entries: { memberId: string; weight: number; percentage?: number; shares?: number }[]
): SplitAllocation[] {
  if (entries.length === 0) return [];
  const totalWeight = entries.reduce((sum, e) => sum + e.weight, 0);
  if (totalWeight <= 0) return [];

  // Deterministic ordering by memberId before remainder assignment
  const sorted = [...entries].sort((a, b) => a.memberId.localeCompare(b.memberId));

  const raw = sorted.map((entry) => {
    const exact = (totalPaise * entry.weight) / totalWeight;
    const floor = Math.floor(exact);
    return {
      ...entry,
      floor,
      remainder: exact - floor,
    };
  });

  const floorSum = raw.reduce((sum, r) => sum + r.floor, 0);
  const remainingPaise = totalPaise - floorSum;

  // Sort indices by largest fractional remainder, breaking ties deterministically by memberId
  const order = raw
    .map((item, idx) => ({ idx, remainder: item.remainder, memberId: item.memberId }))
    .sort((a, b) => {
      if (Math.abs(b.remainder - a.remainder) > 1e-12) {
        return b.remainder - a.remainder;
      }
      return a.memberId.localeCompare(b.memberId);
    });

  for (let i = 0; i < remainingPaise; i++) {
    raw[order[i % order.length].idx].floor += 1;
  }

  return raw.map((item) => ({
    memberId: item.memberId,
    amountPaise: item.floor,
    percentage: item.percentage,
    shares: item.shares,
  }));
}

export function calculateSplits(params: {
  totalPaise: number;
  method: SplitMethod;
  participantIds: string[];
  unequalAmountsPaise?: Record<string, number>;
  percentages?: Record<string, number>;
  shares?: Record<string, number>;
  individualMemberId?: string;
}): SplitValidationResult {
  const { totalPaise, method, participantIds } = params;

  if (!Number.isInteger(totalPaise) || totalPaise <= 0) {
    return { allocations: [], valid: false, error: "Total amount must be greater than zero." };
  }

  const uniqueIds = Array.from(new Set(participantIds)).sort();
  if (uniqueIds.length === 0) {
    return { allocations: [], valid: false, error: "Select at least one participating member." };
  }

  switch (method) {
    case "equal":
    case "multiple_payers": {
      const base = Math.floor(totalPaise / uniqueIds.length);
      const remainder = totalPaise - base * uniqueIds.length;
      const allocations: SplitAllocation[] = uniqueIds.map((memberId, index) => ({
        memberId,
        amountPaise: base + (index < remainder ? 1 : 0),
      }));
      return { allocations, valid: true };
    }

    case "individual": {
      const targetId = params.individualMemberId || uniqueIds[0];
      return {
        allocations: [{ memberId: targetId, amountPaise: totalPaise }],
        valid: true,
      };
    }

    case "unequal":
    case "custom": {
      const map = params.unequalAmountsPaise || {};
      const allocations: SplitAllocation[] = uniqueIds.map((memberId) => ({
        memberId,
        amountPaise: Math.max(0, Math.round(map[memberId] ?? 0)),
      }));
      const sum = allocations.reduce((s, a) => s + a.amountPaise, 0);
      if (sum !== totalPaise) {
        return {
          allocations,
          valid: false,
          error: `Split amounts sum to ₹${(sum / 100).toFixed(2)}, expected ₹${(totalPaise / 100).toFixed(2)}.`,
        };
      }
      return { allocations, valid: true };
    }

    case "percentage": {
      const map = params.percentages || {};
      const entries = uniqueIds.map((memberId) => ({
        memberId,
        weight: Math.max(0, Number(map[memberId] ?? 0)),
        percentage: Math.max(0, Number(map[memberId] ?? 0)),
      }));
      const pctSum = entries.reduce((s, e) => s + e.weight, 0);
      if (Math.abs(pctSum - 100) > 0.01) {
        return {
          allocations: [],
          valid: false,
          error: `Percentages must add up to 100% (currently ${pctSum.toFixed(2)}%).`,
        };
      }
      const allocations = distributeByWeights(totalPaise, entries);
      return { allocations, valid: true };
    }

    case "shares": {
      const map = params.shares || {};
      const entries = uniqueIds.map((memberId) => ({
        memberId,
        weight: Math.max(0, Number(map[memberId] ?? 0)),
        shares: Math.max(0, Number(map[memberId] ?? 0)),
      }));
      const totalShares = entries.reduce((s, e) => s + e.weight, 0);
      if (totalShares <= 0) {
        return {
          allocations: [],
          valid: false,
          error: "Total shares must be greater than zero.",
        };
      }
      const allocations = distributeByWeights(totalPaise, entries);
      return { allocations, valid: true };
    }

    default:
      return { allocations: [], valid: false, error: `Unsupported split method: ${method}` };
  }
}

export function validateMultiplePayers(
  totalPaise: number,
  payers: { memberId: string; amountPaise: number }[]
): { valid: boolean; error?: string; sumPaise: number } {
  const validPayers = payers.filter((p) => p.amountPaise > 0);
  const sumPaise = validPayers.reduce((sum, p) => sum + Math.round(p.amountPaise), 0);
  if (validPayers.length === 0) {
    return { valid: false, sumPaise: 0, error: "Add at least one payer with an amount > 0." };
  }
  if (sumPaise !== totalPaise) {
    return {
      valid: false,
      sumPaise,
      error: `Payer amounts sum to ₹${(sumPaise / 100).toFixed(2)}, expected ₹${(totalPaise / 100).toFixed(2)}.`,
    };
  }
  return { valid: true, sumPaise };
}
