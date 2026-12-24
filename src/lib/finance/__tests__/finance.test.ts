import { describe, it, expect } from "vitest";
import { calculateSplits, validateMultiplePayers } from "@/lib/finance/splits";
import {
  computeCollectionOverview,
  computeMemberBalances,
  computeWalletSummary,
  scopeTripData,
  simplifyDebts,
} from "@/lib/finance/ledger";
import { toPaise, formatMoney } from "@/lib/finance/money";
import type {
  Contribution,
  Expense,
  Settlement,
  TripMember,
  WalletTransaction,
} from "@/lib/types";

const members: TripMember[] = [
  { id: "m1", tripId: "t1", name: "Dheeran", initials: "DH", avatarColor: "#059669", role: "admin", isWalletManager: true, joinedAt: "2026-01-01" },
  { id: "m2", tripId: "t1", name: "Rahul", initials: "RH", avatarColor: "#0284c7", role: "member", joinedAt: "2026-01-01" },
  { id: "m3", tripId: "t1", name: "Arjun", initials: "AR", avatarColor: "#d97706", role: "member", joinedAt: "2026-01-01" },
];

describe("Integer Paise Money Helpers", () => {
  it("converts floats safely to integer paise without IEEE-754 drift", () => {
    expect(toPaise(19.99)).toBe(1999);
    expect(toPaise("1,250.50")).toBe(125050);
    expect(toPaise(0.1) + toPaise(0.2)).toBe(30);
  });

  it("formats INR cleanly", () => {
    expect(formatMoney(5000000, "INR")).toBe("₹50,000");
    expect(formatMoney(123456, "INR")).toBe("₹1,234.56");
  });
});

describe("Split Engine (All 7 Methods + Rounding)", () => {
  it("handles equal splits with deterministic remainder paise distribution", () => {
    const res = calculateSplits({
      totalPaise: 10000, // ₹100 split 3 ways
      method: "equal",
      participantIds: ["m1", "m2", "m3"],
    });
    expect(res.valid).toBe(true);
    expect(res.allocations.reduce((s, a) => s + a.amountPaise, 0)).toBe(10000);
    expect(res.allocations.map((a) => a.amountPaise)).toEqual([3334, 3333, 3333]);
  });

  it("handles unequal splits and validates total", () => {
    const ok = calculateSplits({
      totalPaise: 10000,
      method: "unequal",
      participantIds: ["m1", "m2", "m3"],
      unequalAmountsPaise: { m1: 5000, m2: 3000, m3: 2000 },
    });
    expect(ok.valid).toBe(true);

    const bad = calculateSplits({
      totalPaise: 10000,
      method: "unequal",
      participantIds: ["m1", "m2"],
      unequalAmountsPaise: { m1: 5000, m2: 4000 },
    });
    expect(bad.valid).toBe(false);
  });

  it("handles percentage splits with exact remainder rounding", () => {
    const res = calculateSplits({
      totalPaise: 10001,
      method: "percentage",
      participantIds: ["m1", "m2", "m3"],
      percentages: { m1: 33.33, m2: 33.33, m3: 33.34 },
    });
    expect(res.valid).toBe(true);
    expect(res.allocations.reduce((s, a) => s + a.amountPaise, 0)).toBe(10001);
  });

  it("handles share-based splits accurately", () => {
    const res = calculateSplits({
      totalPaise: 60000,
      method: "shares",
      participantIds: ["m1", "m2", "m3"],
      shares: { m1: 2, m2: 1, m3: 1 },
    });
    expect(res.valid).toBe(true);
    expect(res.allocations).toEqual([
      { memberId: "m1", amountPaise: 30000, shares: 2 },
      { memberId: "m2", amountPaise: 15000, shares: 1 },
      { memberId: "m3", amountPaise: 15000, shares: 1 },
    ]);
  });

  it("handles custom amount splits and individual expenses", () => {
    const custom = calculateSplits({
      totalPaise: 5000,
      method: "custom",
      participantIds: ["m1", "m3"],
      unequalAmountsPaise: { m1: 1200, m3: 3800 },
    });
    expect(custom.valid).toBe(true);

    const individual = calculateSplits({
      totalPaise: 4200,
      method: "individual",
      participantIds: ["m1", "m2", "m3"],
      individualMemberId: "m2",
    });
    expect(individual.valid).toBe(true);
    expect(individual.allocations).toEqual([{ memberId: "m2", amountPaise: 4200 }]);
  });

  it("validates multiple payers sum strictly", () => {
    expect(
      validateMultiplePayers(600000, [
        { memberId: "m1", amountPaise: 300000 },
        { memberId: "m2", amountPaise: 200000 },
        { memberId: "m3", amountPaise: 100000 },
      ]).valid
    ).toBe(true);

    expect(
      validateMultiplePayers(600000, [
        { memberId: "m1", amountPaise: 300000 },
        { memberId: "m2", amountPaise: 200000 },
      ]).valid
    ).toBe(false);
  });
});

describe("Shared Wallet & Personal Accounting Ledger", () => {
  const contributions: Contribution[] = [
    { id: "c1", tripId: "t1", memberId: "m1", amountPaise: 1000000, status: "confirmed", paymentMethod: "upi", contributedAt: "2026-01-01", createdBy: "u1", createdAt: "2026-01-01", updatedAt: "2026-01-01" },
    { id: "c2", tripId: "t1", memberId: "m2", amountPaise: 1000000, status: "confirmed", paymentMethod: "upi", contributedAt: "2026-01-01", createdBy: "u1", createdAt: "2026-01-01", updatedAt: "2026-01-01" },
    { id: "c3", tripId: "t1", memberId: "m3", amountPaise: 500000, status: "pending", paymentMethod: "upi", contributedAt: "2026-01-01", createdBy: "u1", createdAt: "2026-01-01", updatedAt: "2026-01-01" },
  ];

  const walletTx: WalletTransaction[] = [
    { id: "w1", tripId: "t1", type: "refund", amountPaise: 100000, direction: "inflow", title: "Refund", occurredAt: "2026-01-02", createdAt: "2026-01-02" },
  ];

  const walletExpense: Expense = {
    id: "e1",
    tripId: "t1",
    title: "Hotel",
    category: "accommodation",
    amountPaise: 300000,
    paymentSource: "shared_wallet",
    splitMethod: "equal",
    paidByMemberId: "m1",
    payers: [],
    shares: [
      { id: "s1", expenseId: "e1", memberId: "m1", amountPaise: 100000 },
      { id: "s2", expenseId: "e1", memberId: "m2", amountPaise: 100000 },
      { id: "s3", expenseId: "e1", memberId: "m3", amountPaise: 100000 },
    ],
    occurredAt: "2026-01-02",
    createdBy: "u1",
    createdAt: "2026-01-02",
    updatedAt: "2026-01-02",
  };

  it("excludes pending contributions and computes exact available wallet balance", () => {
    const summary = computeWalletSummary(contributions, walletTx, [walletExpense]);
    expect(summary.confirmedContributionsPaise).toBe(2000000);
    expect(summary.pendingContributionsPaise).toBe(500000);
    expect(summary.refundsPaise).toBe(100000);
    expect(summary.sharedWalletExpensesPaise).toBe(300000);
    // 20,000 + 1,000 - 3,000 = 18,000 (1,800,000 paise)
    expect(summary.availableBalancePaise).toBe(1800000);
  });

  it("does NOT give wallet manager personal credit or generate debt from shared wallet expenses", () => {
    const balances = computeMemberBalances(members, [walletExpense], contributions, []);
    for (const b of balances) {
      expect(b.personalPaidPaise).toBe(0);
      expect(b.netBalancePaise).toBe(0);
    }
    expect(simplifyDebts(balances)).toEqual([]);
  });

  it("tracks personal expenses and simplifies multi-party debts accurately", () => {
    const personalExpenses: Expense[] = [
      {
        id: "ep1",
        tripId: "t1",
        title: "Fuel",
        category: "fuel",
        amountPaise: 300000, // Rahul pays ₹3,000 for 3 members -> ₹1,000 each
        paymentSource: "personal",
        splitMethod: "equal",
        paidByMemberId: "m2",
        payers: [{ id: "p1", expenseId: "ep1", memberId: "m2", amountPaise: 300000 }],
        shares: [
          { id: "sp1", expenseId: "ep1", memberId: "m1", amountPaise: 100000 },
          { id: "sp2", expenseId: "ep1", memberId: "m2", amountPaise: 100000 },
          { id: "sp3", expenseId: "ep1", memberId: "m3", amountPaise: 100000 },
        ],
        occurredAt: "2026-01-03",
        createdBy: "u1",
        createdAt: "2026-01-03",
        updatedAt: "2026-01-03",
      },
    ];

    const balances = computeMemberBalances(members, personalExpenses, contributions, []);
    const dheeran = balances.find((b) => b.memberId === "m1")!;
    const rahul = balances.find((b) => b.memberId === "m2")!;
    const arjun = balances.find((b) => b.memberId === "m3")!;

    expect(dheeran.netBalancePaise).toBe(-100000);
    expect(rahul.netBalancePaise).toBe(200000);
    expect(arjun.netBalancePaise).toBe(-100000);

    const debts = simplifyDebts(balances);
    expect(debts.length).toBe(2);
    expect(debts.reduce((s, d) => s + d.amountPaise, 0)).toBe(200000);

    // Apply settlement: Dheeran pays Rahul ₹1,000
    const settlement: Settlement[] = [
      {
        id: "st1",
        tripId: "t1",
        fromMemberId: "m1",
        toMemberId: "m2",
        amountPaise: 100000,
        status: "completed",
        settledAt: "2026-01-04",
        createdBy: "u1",
        createdAt: "2026-01-04",
      },
    ];
    const after = computeMemberBalances(members, personalExpenses, contributions, settlement);
    expect(after.find((b) => b.memberId === "m1")!.netBalancePaise).toBe(0);
    expect(after.find((b) => b.memberId === "m2")!.netBalancePaise).toBe(100000);
  });

  it("enforces strict multi-trip isolation", () => {
    const mixed = [
      { tripId: "t1", id: "a" },
      { tripId: "t2", id: "b" },
      { tripId: "t1", id: "c" },
    ];
    expect(scopeTripData(mixed, "t1").map((x) => x.id)).toEqual(["a", "c"]);
    expect(scopeTripData(mixed, "t2").map((x) => x.id)).toEqual(["b"]);
  });
});

describe("Reference Common Wallet Accounting Scenarios (₹50,000 Pool)", () => {
  const fiveMembers: TripMember[] = [
    { id: "A", tripId: "goa", name: "Member A", initials: "MA", avatarColor: "#059669", role: "admin", isWalletManager: true, targetContributionPaise: 1000000, joinedAt: "2026-01-01" },
    { id: "B", tripId: "goa", name: "Member B", initials: "MB", avatarColor: "#0284c7", role: "member", targetContributionPaise: 1000000, joinedAt: "2026-01-01" },
    { id: "C", tripId: "goa", name: "Member C", initials: "MC", avatarColor: "#d97706", role: "member", targetContributionPaise: 1000000, joinedAt: "2026-01-01" },
    { id: "D", tripId: "goa", name: "Member D", initials: "MD", avatarColor: "#e55844", role: "member", targetContributionPaise: 1000000, joinedAt: "2026-01-01" },
    { id: "E", tripId: "goa", name: "Member E", initials: "ME", avatarColor: "#0d9488", role: "member", targetContributionPaise: 1000000, joinedAt: "2026-01-01" },
  ];

  const fiveContributions: Contribution[] = fiveMembers.map((m, idx) => ({
    id: `c_${idx}`,
    tripId: "goa",
    memberId: m.id,
    amountPaise: 1000000, // ₹10,000 each
    status: "confirmed",
    paymentMethod: "upi",
    contributedAt: "2026-01-01",
    createdBy: "u1",
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
  }));

  const sharedExpenses: Expense[] = [
    {
      id: "sw_hotel",
      tripId: "goa",
      title: "Hotel Booking",
      category: "accommodation",
      amountPaise: 1200000, // ₹12,000
      paymentSource: "shared_wallet",
      splitMethod: "equal",
      paidByMemberId: "A", // recorded by wallet manager
      payers: [],
      shares: fiveMembers.map((m) => ({ id: `sh_h_${m.id}`, expenseId: "sw_hotel", memberId: m.id, amountPaise: 240000 })),
      occurredAt: "2026-01-02",
      createdBy: "u1",
      createdAt: "2026-01-02",
      updatedAt: "2026-01-02",
    },
    {
      id: "sw_fuel",
      tripId: "goa",
      title: "Fuel",
      category: "fuel",
      amountPaise: 300000, // ₹3,000
      paymentSource: "shared_wallet",
      splitMethod: "equal",
      paidByMemberId: "A",
      payers: [],
      shares: fiveMembers.map((m) => ({ id: `sh_f_${m.id}`, expenseId: "sw_fuel", memberId: m.id, amountPaise: 60000 })),
      occurredAt: "2026-01-02",
      createdBy: "u1",
      createdAt: "2026-01-02",
      updatedAt: "2026-01-02",
    },
    {
      id: "sw_dinner",
      tripId: "goa",
      title: "Group Dinner",
      category: "food",
      amountPaise: 500000, // ₹5,000
      paymentSource: "shared_wallet",
      splitMethod: "equal",
      paidByMemberId: "A",
      payers: [],
      shares: fiveMembers.map((m) => ({ id: `sh_d_${m.id}`, expenseId: "sw_dinner", memberId: m.id, amountPaise: 100000 })),
      occurredAt: "2026-01-02",
      createdBy: "u1",
      createdAt: "2026-01-02",
      updatedAt: "2026-01-02",
    },
  ];

  it("Scenario 1: ₹50,000 pool - ₹20,000 shared expenses = ₹30,000 remaining with ZERO personal credit/debt", () => {
    const wallet = computeWalletSummary(fiveContributions, [], sharedExpenses);
    expect(wallet.confirmedContributionsPaise).toBe(5000000);
    expect(wallet.sharedWalletExpensesPaise).toBe(2000000);
    expect(wallet.availableBalancePaise).toBe(3000000); // ₹30,000

    const balances = computeMemberBalances(fiveMembers, sharedExpenses, fiveContributions, []);
    for (const b of balances) {
      expect(b.confirmedContributionPaise).toBe(1000000);
      expect(b.personalPaidPaise).toBe(0);
      expect(b.personalExpenseSharePaise).toBe(0);
      expect(b.totalExpenseSharePaise).toBe(400000); // ₹4,000 reporting share each
      expect(b.netBalancePaise).toBe(0);
    }
    expect(simplifyDebts(balances)).toEqual([]);
  });

  it("Scenario 2: Member B pays ₹3,000 personally — wallet stays ₹30,000 while personal balances update", () => {
    const personalB: Expense = {
      id: "pers_b",
      tripId: "goa",
      title: "Group Activity",
      category: "activities",
      amountPaise: 300000, // ₹3,000
      paymentSource: "personal",
      splitMethod: "equal",
      paidByMemberId: "B",
      payers: [{ id: "py_b", expenseId: "pers_b", memberId: "B", amountPaise: 300000 }],
      shares: fiveMembers.map((m) => ({ id: `sh_pb_${m.id}`, expenseId: "pers_b", memberId: m.id, amountPaise: 60000 })),
      occurredAt: "2026-01-03",
      createdBy: "u1",
      createdAt: "2026-01-03",
      updatedAt: "2026-01-03",
    };

    const allExpenses = [...sharedExpenses, personalB];
    const wallet = computeWalletSummary(fiveContributions, [], allExpenses);
    expect(wallet.availableBalancePaise).toBe(3000000); // Still ₹30,000!

    const balances = computeMemberBalances(fiveMembers, allExpenses, fiveContributions, []);
    const memberA = balances.find((b) => b.memberId === "A")!;
    const memberB = balances.find((b) => b.memberId === "B")!;
    expect(memberB.personalPaidPaise).toBe(300000);
    expect(memberB.netBalancePaise).toBe(240000); // +₹2,400 owed to B
    expect(memberA.netBalancePaise).toBe(-60000); // Wallet manager A owes ₹600 like everyone else!
  });

  it("Scenario 3: ₹10,000 multi-payer (A ₹4k, B ₹3k, C ₹3k) — no wallet deduction, exact balances", () => {
    const multi: Expense = {
      id: "mp_1",
      tripId: "goa",
      title: "Yacht Charter",
      category: "activities",
      amountPaise: 1000000, // ₹10,000
      paymentSource: "multiple_payers",
      splitMethod: "equal",
      payers: [
        { id: "py_ma", expenseId: "mp_1", memberId: "A", amountPaise: 400000 },
        { id: "py_mb", expenseId: "mp_1", memberId: "B", amountPaise: 300000 },
        { id: "py_mc", expenseId: "mp_1", memberId: "C", amountPaise: 300000 },
      ],
      shares: fiveMembers.map((m) => ({ id: `sh_mp_${m.id}`, expenseId: "mp_1", memberId: m.id, amountPaise: 200000 })),
      occurredAt: "2026-01-04",
      createdBy: "u1",
      createdAt: "2026-01-04",
      updatedAt: "2026-01-04",
    };

    const allExpenses = [...sharedExpenses, multi];
    const wallet = computeWalletSummary(fiveContributions, [], allExpenses);
    expect(wallet.availableBalancePaise).toBe(3000000); // Still ₹30,000!

    const balances = computeMemberBalances(fiveMembers, allExpenses, fiveContributions, []);
    expect(balances.find((b) => b.memberId === "A")!.netBalancePaise).toBe(200000); // +₹2,000
    expect(balances.find((b) => b.memberId === "B")!.netBalancePaise).toBe(100000); // +₹1,000
    expect(balances.find((b) => b.memberId === "C")!.netBalancePaise).toBe(100000); // +₹1,000
    expect(balances.find((b) => b.memberId === "D")!.netBalancePaise).toBe(-200000); // -₹2,000
    expect(balances.find((b) => b.memberId === "E")!.netBalancePaise).toBe(-200000); // -₹2,000
    const debts = simplifyDebts(balances);
    expect(debts.reduce((s, d) => s + d.amountPaise, 0)).toBe(400000); // ₹4,000 total settled
  });
});

describe("Contribution Collection & Reconciliation (Acceptance Tests A–D)", () => {
  const group: TripMember[] = [
    { id: "rahul", tripId: "g1", name: "Rahul", initials: "RH", avatarColor: "#0284c7", role: "member", targetContributionPaise: 1000000, joinedAt: "2026-01-01" },
    { id: "harshitha", tripId: "g1", name: "Harshitha", initials: "HA", avatarColor: "#e55844", role: "member", targetContributionPaise: 1000000, joinedAt: "2026-01-01" },
    { id: "dheeran", tripId: "g1", name: "Dheeran", initials: "DH", avatarColor: "#059669", role: "member", targetContributionPaise: 1000000, joinedAt: "2026-01-01" },
    { id: "sanjay", tripId: "g1", name: "Sanjay", initials: "SA", avatarColor: "#d97706", role: "admin", isWalletManager: true, targetContributionPaise: 1000000, joinedAt: "2026-01-01" },
  ];

  it("Test A: Multiple members give ₹10,000 each to Sanjay (received, NOT yet deposited) — wallet stays ₹0", () => {
    const receivedOnly: Contribution[] = ["rahul", "harshitha", "dheeran"].map((id, i) => ({
      id: `col_${i}`,
      tripId: "g1",
      memberId: id,
      recipientMemberId: "sanjay",
      amountPaise: 1000000,
      depositedAmountPaise: 0,
      depositStatus: "received",
      status: "pending",
      paymentMethod: "cash",
      contributedAt: "2026-01-01",
      createdBy: "sanjay",
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
    }));

    const wallet = computeWalletSummary(receivedOnly, [], []);
    expect(wallet.availableBalancePaise).toBe(0); // NOT in wallet until deposited!

    const overview = computeCollectionOverview(group, receivedOnly);
    expect(overview.totalCollectedPaise).toBe(3000000);
    expect(overview.totalDepositedPaise).toBe(0);
    expect(overview.totalReceivedAwaitingDepositPaise).toBe(3000000);
    expect(overview.collectors[0]).toMatchObject({
      collectorMemberId: "sanjay",
      collectorName: "Sanjay",
      receivedPaise: 3000000,
      depositedPaise: 0,
      awaitingDepositPaise: 3000000,
      transactionCount: 3,
    });
  });

  it("Test B: Sanjay deposits full ₹30,000 — wallet becomes ₹30,000 and awaiting deposit becomes ₹0", () => {
    const deposited: Contribution[] = ["rahul", "harshitha", "dheeran"].map((id, i) => ({
      id: `col_${i}`,
      tripId: "g1",
      memberId: id,
      recipientMemberId: "sanjay",
      amountPaise: 1000000,
      depositedAmountPaise: 1000000,
      depositStatus: "deposited",
      status: "confirmed",
      paymentMethod: "upi",
      contributedAt: "2026-01-01",
      createdBy: "sanjay",
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
    }));

    const wallet = computeWalletSummary(deposited, [], []);
    expect(wallet.availableBalancePaise).toBe(3000000);

    const overview = computeCollectionOverview(group, deposited);
    expect(overview.totalDepositedPaise).toBe(3000000);
    expect(overview.totalReceivedAwaitingDepositPaise).toBe(0);
  });

  it("Test C: Partial deposit — Sanjay receives ₹30,000 but deposits ₹20,000 (₹10,000 awaiting)", () => {
    const partial: Contribution[] = [
      { id: "c1", tripId: "g1", memberId: "rahul", recipientMemberId: "sanjay", amountPaise: 1000000, depositedAmountPaise: 1000000, depositStatus: "deposited", status: "confirmed", paymentMethod: "upi", contributedAt: "2026-01-01", createdBy: "sanjay", createdAt: "2026-01-01", updatedAt: "2026-01-01" },
      { id: "c2", tripId: "g1", memberId: "harshitha", recipientMemberId: "sanjay", amountPaise: 1000000, depositedAmountPaise: 1000000, depositStatus: "deposited", status: "confirmed", paymentMethod: "upi", contributedAt: "2026-01-01", createdBy: "sanjay", createdAt: "2026-01-01", updatedAt: "2026-01-01" },
      { id: "c3", tripId: "g1", memberId: "dheeran", recipientMemberId: "sanjay", amountPaise: 1000000, depositedAmountPaise: 0, depositStatus: "received", status: "pending", paymentMethod: "cash", contributedAt: "2026-01-01", createdBy: "sanjay", createdAt: "2026-01-01", updatedAt: "2026-01-01" },
    ];

    const wallet = computeWalletSummary(partial, [], []);
    expect(wallet.availableBalancePaise).toBe(2000000); // Only ₹20,000 deposited!

    const overview = computeCollectionOverview(group, partial);
    expect(overview.totalCollectedPaise).toBe(3000000);
    expect(overview.totalDepositedPaise).toBe(2000000);
    expect(overview.totalReceivedAwaitingDepositPaise).toBe(1000000);
  });

  it("Test D: Multiple collectors — Rahul collects ₹10,000 and Sanjay collects ₹20,000", () => {
    const multiCollectors: Contribution[] = [
      { id: "c1", tripId: "g1", memberId: "harshitha", recipientMemberId: "rahul", amountPaise: 1000000, depositedAmountPaise: 0, depositStatus: "received", status: "pending", paymentMethod: "cash", contributedAt: "2026-01-01", createdBy: "rahul", createdAt: "2026-01-01", updatedAt: "2026-01-01" },
      { id: "c2", tripId: "g1", memberId: "dheeran", recipientMemberId: "sanjay", amountPaise: 1000000, depositedAmountPaise: 1000000, depositStatus: "deposited", status: "confirmed", paymentMethod: "upi", contributedAt: "2026-01-01", createdBy: "sanjay", createdAt: "2026-01-01", updatedAt: "2026-01-01" },
      { id: "c3", tripId: "g1", memberId: "sanjay", recipientMemberId: "sanjay", amountPaise: 1000000, depositedAmountPaise: 1000000, depositStatus: "deposited", status: "confirmed", paymentMethod: "upi", contributedAt: "2026-01-01", createdBy: "sanjay", createdAt: "2026-01-01", updatedAt: "2026-01-01" },
    ];

    const overview = computeCollectionOverview(group, multiCollectors);
    expect(overview.totalCollectedPaise).toBe(3000000);
    expect(overview.collectors.length).toBe(2);
    expect(overview.collectors.find((c) => c.collectorMemberId === "sanjay")?.receivedPaise).toBe(2000000);
    expect(overview.collectors.find((c) => c.collectorMemberId === "rahul")?.receivedPaise).toBe(1000000);
  });
});
