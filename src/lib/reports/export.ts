import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type {
  Contribution,
  Expense,
  MemberBalance,
  Settlement,
  SimplifiedDebt,
  Trip,
  TripMember,
  WalletSummary,
  WalletTransaction,
} from "@/lib/types";
import { formatMoney } from "@/lib/finance/money";
import { CATEGORY_META, formatDateFull, PAYMENT_SOURCE_LABELS, SPLIT_METHOD_LABELS } from "@/lib/utils";

function triggerDownload(content: string, filename: string, mime = "text/csv;charset=utf-8;") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function csvCell(value: unknown): string {
  const str = String(value ?? "").replace(/"/g, '""');
  return `"${str}"`;
}

export function exportExpensesCSV(trip: Trip, expenses: Expense[], members: TripMember[]) {
  const mMap = new Map(members.map((m) => [m.id, m.name]));
  const header = ["Date", "Title", "Category", "Amount", "Payment Source", "Split Method", "Paid By", "Notes"];
  const rows = expenses.map((e) => [
    formatDateFull(e.occurredAt),
    e.title,
    CATEGORY_META[e.category]?.label || e.category,
    formatMoney(e.amountPaise, trip.currency),
    PAYMENT_SOURCE_LABELS[e.paymentSource] || e.paymentSource,
    SPLIT_METHOD_LABELS[e.splitMethod] || e.splitMethod,
    e.paymentSource === "shared_wallet"
      ? "Shared Trip Wallet"
      : e.payers.length > 0
      ? e.payers.map((p) => `${mMap.get(p.memberId) ?? "Member"} (${formatMoney(p.amountPaise, trip.currency)})`).join("; ")
      : mMap.get(e.paidByMemberId ?? "") ?? "",
    e.notes ?? e.description ?? "",
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
  triggerDownload(csv, `${trip.name.toLowerCase().replace(/\s+/g, "-")}-expenses.csv`);
}

export function exportContributionsCSV(trip: Trip, contributions: Contribution[], members: TripMember[]) {
  const mMap = new Map(members.map((m) => [m.id, m.name]));
  const header = ["Date", "Member", "Amount", "Status", "Method", "Reference", "Note"];
  const rows = contributions.map((c) => [
    formatDateFull(c.contributedAt),
    mMap.get(c.memberId) ?? "Member",
    formatMoney(c.amountPaise, trip.currency),
    c.status,
    c.paymentMethod.toUpperCase(),
    c.reference ?? "",
    c.note ?? "",
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
  triggerDownload(csv, `${trip.name.toLowerCase().replace(/\s+/g, "-")}-contributions.csv`);
}

export function exportWalletLedgerCSV(trip: Trip, txs: WalletTransaction[]) {
  const header = ["Date", "Type", "Direction", "Title", "Amount", "Note"];
  const rows = txs.map((t) => [
    formatDateFull(t.occurredAt),
    t.type,
    t.direction,
    t.title,
    formatMoney(t.amountPaise, trip.currency),
    t.note ?? "",
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
  triggerDownload(csv, `${trip.name.toLowerCase().replace(/\s+/g, "-")}-wallet-ledger.csv`);
}

export function exportSettlementsCSV(trip: Trip, settlements: Settlement[], members: TripMember[]) {
  const mMap = new Map(members.map((m) => [m.id, m.name]));
  const header = ["Date", "From", "To", "Amount", "Status", "Method", "Note"];
  const rows = settlements.map((s) => [
    formatDateFull(s.settledAt),
    mMap.get(s.fromMemberId) ?? "Member",
    mMap.get(s.toMemberId) ?? "Member",
    formatMoney(s.amountPaise, trip.currency),
    s.status,
    (s.paymentMethod ?? "upi").toUpperCase(),
    s.note ?? "",
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
  triggerDownload(csv, `${trip.name.toLowerCase().replace(/\s+/g, "-")}-settlements.csv`);
}

export function exportTripPDF(params: {
  trip: Trip;
  wallet: WalletSummary;
  members: TripMember[];
  expenses: Expense[];
  balances: MemberBalance[];
  debts: SimplifiedDebt[];
}) {
  const { trip, wallet, expenses, balances, debts } = params;
  const doc = new jsPDF();

  doc.setFontSize(20);
  doc.setTextColor(6, 78, 59);
  doc.text("Trip Expense Manager — Financial Report", 14, 18);

  doc.setFontSize(13);
  doc.setTextColor(15, 28, 26);
  doc.text(`${trip.name} — ${trip.destination}`, 14, 26);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Dates: ${trip.startDate} to ${trip.endDate}  |  Invite Code: ${trip.inviteCode}  |  Currency: ${trip.currency}`,
    14,
    32
  );

  const totalTripSpend = expenses.reduce((s, e) => s + e.amountPaise, 0);

  autoTable(doc, {
    startY: 38,
    head: [["Metric", "Amount"]],
    body: [
      ["Confirmed Wallet Contributions", formatMoney(wallet.confirmedContributionsPaise, trip.currency)],
      ["Pending Contributions", formatMoney(wallet.pendingContributionsPaise, trip.currency)],
      ["Refunds to Wallet", formatMoney(wallet.refundsPaise, trip.currency)],
      ["Shared Wallet Expenses", formatMoney(wallet.sharedWalletExpensesPaise, trip.currency)],
      ["Available Wallet Balance", formatMoney(wallet.availableBalancePaise, trip.currency)],
      ["Total Trip Spending (All Sources)", formatMoney(totalTripSpend, trip.currency)],
    ],
    theme: "striped",
    headStyles: { fillColor: [5, 150, 105] },
  });

  const afterWalletY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 88;

  doc.setFontSize(12);
  doc.setTextColor(15, 28, 26);
  doc.text("Member Balances & Contributions", 14, afterWalletY + 10);

  autoTable(doc, {
    startY: afterWalletY + 14,
    head: [["Member", "Contributed", "Personal Paid", "Personal Share", "Net Balance"]],
    body: balances.map((b) => [
      `${b.memberName}${b.isWalletManager ? " (WM)" : ""}`,
      formatMoney(b.confirmedContributionPaise, trip.currency),
      formatMoney(b.personalPaidPaise, trip.currency),
      formatMoney(b.personalExpenseSharePaise, trip.currency),
      formatMoney(b.netBalancePaise, trip.currency, { showSign: true }),
    ]),
    headStyles: { fillColor: [15, 28, 26] },
  });

  const afterMembersY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140;

  if (debts.length > 0) {
    doc.setFontSize(12);
    doc.text("Simplified Settlement Plan", 14, afterMembersY + 10);
    autoTable(doc, {
      startY: afterMembersY + 14,
      head: [["From", "To", "Amount"]],
      body: debts.map((d) => [d.fromMemberName, d.toMemberName, formatMoney(d.amountPaise, trip.currency)]),
      headStyles: { fillColor: [2, 132, 199] },
    });
  }

  const afterDebtsY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? afterMembersY + 20;

  doc.setFontSize(12);
  doc.text("Expenses Breakdown", 14, afterDebtsY + 10);
  autoTable(doc, {
    startY: afterDebtsY + 14,
    head: [["Date", "Title", "Category", "Source", "Amount"]],
    body: expenses.map((e) => [
      formatDateFull(e.occurredAt),
      e.title,
      CATEGORY_META[e.category]?.label || e.category,
      PAYMENT_SOURCE_LABELS[e.paymentSource],
      formatMoney(e.amountPaise, trip.currency),
    ]),
    headStyles: { fillColor: [5, 150, 105] },
  });

  doc.save(`${trip.name.toLowerCase().replace(/\s+/g, "-")}-report.pdf`);
}

export function buildShareableSummaryText(
  trip: Trip,
  wallet: WalletSummary,
  expenses: Expense[],
  debts: SimplifiedDebt[]
): string {
  const totalSpend = expenses.reduce((s, e) => s + e.amountPaise, 0);
  const lines = [
    `Trip Expense Manager Summary — ${trip.name} (${trip.destination})`,
    `Dates: ${trip.startDate} to ${trip.endDate}`,
    `Invite Code: ${trip.inviteCode}`,
    ``,
    `Shared Wallet Balance: ${formatMoney(wallet.availableBalancePaise, trip.currency)}`,
    `Confirmed Contributions: ${formatMoney(wallet.confirmedContributionsPaise, trip.currency)}`,
    `Total Trip Spending: ${formatMoney(totalSpend, trip.currency)}`,
    ``,
    debts.length > 0 ? `Pending Personal Settlements:` : `All personal balances are settled!`,
    ...debts.map((d) => `• ${d.fromMemberName} pays ${d.toMemberName} ${formatMoney(d.amountPaise, trip.currency)}`),
  ];
  return lines.join("\n");
}
