import type {
  Contribution,
  Expense,
  MemberBalance,
  Settlement,
  SimplifiedDebt,
  TripMember,
  WalletSummary,
  WalletTransaction,
} from "@/lib/types";

/**
 * Shared Trip Wallet Accounting Formula:
 * Available Wallet Balance = Confirmed Contributions + Refunds + Positive Adjustments
 *                          - Shared Wallet Expenses - Negative Adjustments
 *
 * CRITICAL: Pending or cancelled contributions NEVER affect the available balance.
 */
export function computeWalletSummary(
  contributions: Contribution[],
  walletTransactions: WalletTransaction[],
  expenses: Expense[]
): WalletSummary {
  const confirmedContributionsPaise = contributions
    .filter((c) => c.status === "confirmed")
    .reduce((sum, c) => sum + Math.round(c.amountPaise), 0);

  const pendingContributionsPaise = contributions
    .filter((c) => c.status === "pending")
    .reduce((sum, c) => sum + Math.round(c.amountPaise), 0);

  const refundsPaise = walletTransactions
    .filter((t) => t.type === "refund" && t.direction === "inflow")
    .reduce((sum, t) => sum + Math.round(t.amountPaise), 0);

  const positiveAdjustmentsPaise = walletTransactions
    .filter((t) => t.type === "adjustment" && t.direction === "inflow")
    .reduce((sum, t) => sum + Math.round(t.amountPaise), 0);

  const negativeAdjustmentsPaise = walletTransactions
    .filter((t) => t.type === "adjustment" && t.direction === "outflow")
    .reduce((sum, t) => sum + Math.round(t.amountPaise), 0);

  // Derive shared wallet expenses directly from the expenses ledger (prevents double counting)
  const sharedWalletExpensesPaise = expenses
    .filter((e) => e.paymentSource === "shared_wallet")
    .reduce((sum, e) => sum + Math.round(e.amountPaise), 0);

  const availableBalancePaise =
    confirmedContributionsPaise +
    refundsPaise +
    positiveAdjustmentsPaise -
    sharedWalletExpensesPaise -
    negativeAdjustmentsPaise;

  return {
    confirmedContributionsPaise,
    pendingContributionsPaise,
    refundsPaise,
    positiveAdjustmentsPaise,
    negativeAdjustmentsPaise,
    sharedWalletExpensesPaise,
    availableBalancePaise,
  };
}

/**
 * Computes strictly separated personal balances for every trip member.
 *
 * CRITICAL ACCOUNTING RULES:
 * 1. Shared wallet contributions are NEVER counted as personal payments.
 * 2. Shared wallet expenses NEVER give the wallet manager/payer personal credit
 *    and NEVER generate personal reimbursement debt.
 * 3. Personal & multiple-payer expenses credit the actual payer(s) and debit each participant's share.
 * 4. Completed settlements adjust net balances (payer's balance rises, receiver's falls).
 * 5. The wallet manager is treated as an ordinary member for all personal calculations.
 */
export function computeMemberBalances(
  members: TripMember[],
  expenses: Expense[],
  contributions: Contribution[],
  settlements: Settlement[]
): MemberBalance[] {
  const map = new Map<string, MemberBalance>();

  for (const m of members) {
    map.set(m.id, {
      memberId: m.id,
      memberName: m.name,
      role: m.role,
      isWalletManager: Boolean(m.isWalletManager),
      confirmedContributionPaise: 0,
      pendingContributionPaise: 0,
      personalPaidPaise: 0,
      personalExpenseSharePaise: 0,
      totalExpenseSharePaise: 0,
      settlementsPaidPaise: 0,
      settlementsReceivedPaise: 0,
      netBalancePaise: 0,
    });
  }

  // Track contributions strictly in their own fields (NEVER added to personalPaidPaise)
  for (const c of contributions) {
    const entry = map.get(c.memberId);
    if (!entry) continue;
    if (c.status === "confirmed") {
      entry.confirmedContributionPaise += Math.round(c.amountPaise);
    } else if (c.status === "pending") {
      entry.pendingContributionPaise += Math.round(c.amountPaise);
    }
  }

  for (const e of expenses) {
    // Track total share across ALL expenses for reporting/analytics
    for (const s of e.shares) {
      const entry = map.get(s.memberId);
      if (entry) {
        entry.totalExpenseSharePaise += Math.round(s.amountPaise);
      }
    }

    // Shared wallet expenses DO NOT touch personal payments or personal balances
    if (e.paymentSource === "shared_wallet") {
      continue;
    }

    // Personal payment or Multiple Payers: credit actual payer(s)
    if (e.paymentSource === "multiple_payers" && e.payers.length > 0) {
      for (const p of e.payers) {
        const entry = map.get(p.memberId);
        if (entry) {
          entry.personalPaidPaise += Math.round(p.amountPaise);
        }
      }
    } else if (e.payers.length > 0) {
      for (const p of e.payers) {
        const entry = map.get(p.memberId);
        if (entry) {
          entry.personalPaidPaise += Math.round(p.amountPaise);
        }
      }
    } else if (e.paidByMemberId) {
      const entry = map.get(e.paidByMemberId);
      if (entry) {
        entry.personalPaidPaise += Math.round(e.amountPaise);
      }
    }

    // Debit personal expense shares to participating members
    for (const s of e.shares) {
      const entry = map.get(s.memberId);
      if (entry) {
        entry.personalExpenseSharePaise += Math.round(s.amountPaise);
      }
    }
  }

  // Apply completed settlements
  for (const st of settlements) {
    if (st.status !== "completed") continue;
    const from = map.get(st.fromMemberId);
    const to = map.get(st.toMemberId);
    const amt = Math.round(st.amountPaise);
    if (from) from.settlementsPaidPaise += amt;
    if (to) to.settlementsReceivedPaise += amt;
  }

  // Final Net Balance formula
  for (const entry of map.values()) {
    entry.netBalancePaise =
      entry.personalPaidPaise -
      entry.personalExpenseSharePaise +
      entry.settlementsPaidPaise -
      entry.settlementsReceivedPaise;
  }

  return Array.from(map.values());
}

/**
 * Greedy minimum-cash-flow debt simplification algorithm in integer paise.
 * Zero loss, zero phantom debt.
 */
export function simplifyDebts(balances: MemberBalance[]): SimplifiedDebt[] {
  const creditors: { id: string; name: string; amount: number }[] = [];
  const debtors: { id: string; name: string; amount: number }[] = [];

  for (const b of balances) {
    if (b.netBalancePaise > 0) {
      creditors.push({ id: b.memberId, name: b.memberName, amount: b.netBalancePaise });
    } else if (b.netBalancePaise < 0) {
      debtors.push({ id: b.memberId, name: b.memberName, amount: -b.netBalancePaise });
    }
  }

  // Sort deterministically largest first
  creditors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
  debtors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));

  const results: SimplifiedDebt[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settleAmount = Math.min(debtor.amount, creditor.amount);

    if (settleAmount > 0) {
      results.push({
        id: `debt_${debtor.id}_${creditor.id}`,
        fromMemberId: debtor.id,
        fromMemberName: debtor.name,
        toMemberId: creditor.id,
        toMemberName: creditor.name,
        amountPaise: settleAmount,
      });
    }

    debtor.amount -= settleAmount;
    creditor.amount -= settleAmount;

    if (debtor.amount === 0) i++;
    if (creditor.amount === 0) j++;
  }

  return results;
}

/**
 * Strict multi-trip isolation helper ensuring only records belonging to tripId are returned.
 */
export function scopeTripData<T extends { tripId: string }>(items: T[], tripId: string): T[] {
  return items.filter((item) => item.tripId === tripId);
}
