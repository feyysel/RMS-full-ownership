"use client";

import * as React from "react";
import { Download, FileSpreadsheet, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency, formatDate } from "@/lib/utils";

type Report = {
  period: string; label: string; from: string; to: string;
  summary: { revenue: number; totalExpenses: number; netProfit: number; orders: number; discounts: number; refundedAmount: number; refundedCount: number; voidedCount: number; expenseCount: number };
  salesByDay: { date: string; revenue: number; orders: number }[];
  paymentMethods: { method: string; count: number; total: number }[];
  topItems: { name: string; quantity: number; sales: number }[];
  expensesByCategory: { category: string; amount: number }[];
  expenses: { id: string; title: string; category: string | null; amount: number; note: string | null; incurredAt: string; createdBy: string | null }[];
  orders: { id: string; orderNumber: number; status: string; type: string; total: number; discount: number; paymentMethod: string | null; createdAt: string; tableLabel: string | null; refunded: boolean; voided: boolean; waiter: string | null; cashier: string | null }[];
};

function currentMonth() { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`; }
function todayStr() { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }

function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) { toast.error("No data to export"); return; }
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(","), ...rows.map(r => headers.map(h => escape(r[h])).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  const [period, setPeriod] = React.useState<"month"|"year"|"custom">("month");
  const [month, setMonth] = React.useState(currentMonth());
  const [year, setYear] = React.useState(String(new Date().getFullYear()));
  const [from, setFrom] = React.useState(todayStr());
  const [to, setTo] = React.useState(todayStr());
  const [data, setData] = React.useState<Report | null>(null);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ period });
      if (period === "month") params.set("month", month);
      if (period === "year") params.set("year", year);
      if (period === "custom") { params.set("from", from); params.set("to", to); }
      const res = await fetch(`/api/manager/reports?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load report");
      setData(json);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load report");
    } finally { setLoading(false); }
  }, [period, month, year, from, to]);

  React.useEffect(() => { void load(); }, [load]);

  function exportAll() {
    if (!data) return;
    const rows: Record<string, unknown>[] = [];
    rows.push({ section: "SUMMARY", label: "Period", value: data.label, extra: "" });
    rows.push({ section: "SUMMARY", label: "Revenue", value: data.summary.revenue, extra: "" });
    rows.push({ section: "SUMMARY", label: "Total Expenses", value: data.summary.totalExpenses, extra: "" });
    rows.push({ section: "SUMMARY", label: "Net Profit", value: data.summary.netProfit, extra: "" });
    rows.push({ section: "SUMMARY", label: "Orders", value: data.summary.orders, extra: "" });
    rows.push({ section: "SUMMARY", label: "Discounts", value: data.summary.discounts, extra: "" });
    rows.push({ section: "SUMMARY", label: "Refunded Amount", value: data.summary.refundedAmount, extra: `Count: ${data.summary.refundedCount}` });
    rows.push({ section: "SUMMARY", label: "Voided Orders", value: data.summary.voidedCount, extra: "" });
    for (const r of data.salesByDay) rows.push({ section: "SALES_BY_DAY", label: r.date, value: r.revenue, extra: `Orders: ${r.orders}` });
    for (const r of data.paymentMethods) rows.push({ section: "PAYMENT_METHOD", label: r.method, value: r.total, extra: `Count: ${r.count}` });
    for (const r of data.topItems) rows.push({ section: "TOP_ITEM", label: r.name, value: r.sales, extra: `Qty: ${r.quantity}` });
    for (const r of data.expensesByCategory) rows.push({ section: "EXPENSE_CATEGORY", label: r.category, value: r.amount, extra: "" });
    for (const r of data.expenses) rows.push({ section: "EXPENSE", label: r.title, value: r.amount, extra: `${r.category ?? ""} | ${formatDate(r.incurredAt)} | ${r.note ?? ""}` });
    for (const r of data.orders) rows.push({ section: "ORDER", label: `#${r.orderNumber}`, value: r.total, extra: `${r.status} | ${r.type} | ${r.paymentMethod ?? ""} | ${formatDate(r.createdAt)}` });
    downloadCsv(`report-all-${data.period}-${Date.now()}.csv`, rows);
  }

  const s = data?.summary;

  return (
    <div>
      <PageHeader
        title="Reports"
        description="View and export business reports by month, year, or custom range."
        action={<div className="flex gap-2"><Button variant="outline" onClick={() => void load()}><RefreshCw className="h-4 w-4" /> Refresh</Button><Button onClick={exportAll} disabled={!data}><Download className="h-4 w-4" /> Export All</Button></div>}
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="w-full lg:w-48">
              <Label>Period</Label>
              <select value={period} onChange={(e) => setPeriod(e.target.value as "month"|"year"|"custom")} className="flex h-11 w-full rounded-2xl border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950/70 px-4 py-2 text-sm">
                <option value="month">Monthly</option>
                <option value="year">Yearly</option>
                <option value="custom">Custom range</option>
              </select>
            </div>
            {period === "month" && <div className="w-full lg:w-48"><Label>Month</Label><Input type="month" value={month} onChange={(e)=>setMonth(e.target.value)} /></div>}
            {period === "year" && <div className="w-full lg:w-40"><Label>Year</Label><Input type="number" min="2000" max="2100" value={year} onChange={(e)=>setYear(e.target.value)} /></div>}
            {period === "custom" && <><div className="w-full lg:w-48"><Label>From</Label><Input type="date" value={from} onChange={(e)=>setFrom(e.target.value)} /></div><div className="w-full lg:w-48"><Label>To</Label><Input type="date" value={to} onChange={(e)=>setTo(e.target.value)} /></div></>}
            <Button variant="outline" onClick={() => void load()}>Apply</Button>
            {data && <Badge tone="zinc">{data.label}</Badge>}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric title="Revenue" value={formatCurrency(s?.revenue ?? 0)} loading={loading && !data} />
        <Metric title="Expenses" value={formatCurrency(s?.totalExpenses ?? 0)} loading={loading && !data} />
        <Metric title="Net Profit" value={formatCurrency(s?.netProfit ?? 0)} loading={loading && !data} />
        <Metric title="Orders" value={String(s?.orders ?? 0)} loading={loading && !data} sub={`Refunds: ${s?.refundedCount ?? 0} • Voids: ${s?.voidedCount ?? 0}`} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Section title="Sales by day" onExport={() => data && downloadCsv(`sales-by-day-${data.period}.csv`, data.salesByDay)} loading={loading && !data} empty={!data || data.salesByDay.length===0}>
          {data?.salesByDay.map(r => <Row key={r.date} left={r.date} right={`${formatCurrency(r.revenue)} • ${r.orders} orders`} />)}
        </Section>
        <Section title="Payment methods" onExport={() => data && downloadCsv(`payment-methods-${data.period}.csv`, data.paymentMethods)} loading={loading && !data} empty={!data || data.paymentMethods.length===0}>
          {data?.paymentMethods.map(r => <Row key={r.method} left={r.method} right={`${formatCurrency(r.total)} • ${r.count}`} />)}
        </Section>
        <Section title="Top items" onExport={() => data && downloadCsv(`top-items-${data.period}.csv`, data.topItems)} loading={loading && !data} empty={!data || data.topItems.length===0}>
          {data?.topItems.map(r => <Row key={r.name} left={r.name} right={`${r.quantity} sold • ${formatCurrency(r.sales)}`} />)}
        </Section>
        <Section title="Expenses by category" onExport={() => data && downloadCsv(`expenses-by-category-${data.period}.csv`, data.expensesByCategory)} loading={loading && !data} empty={!data || data.expensesByCategory.length===0}>
          {data?.expensesByCategory.map(r => <Row key={r.category} left={r.category} right={formatCurrency(r.amount)} />)}
        </Section>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Section title="Expenses (detailed)" onExport={() => data && downloadCsv(`expenses-${data.period}.csv`, data.expenses)} loading={loading && !data} empty={!data || data.expenses.length===0}>
          {data?.expenses.slice(0,10).map(r => <Row key={r.id} left={`${r.title}${r.category ? ` (${r.category})` : ""}`} right={`${formatCurrency(r.amount)} • ${formatDate(r.incurredAt)}`} />)}
          {data && data.expenses.length > 10 && <p className="text-xs text-zinc-500 pt-2">Showing first 10. Use Export to get all.</p>}
        </Section>
        <Section title="Orders (detailed)" onExport={() => data && downloadCsv(`orders-${data.period}.csv`, data.orders)} loading={loading && !data} empty={!data || data.orders.length===0}>
          {data?.orders.slice(0,10).map(r => <Row key={r.id} left={`#${r.orderNumber} • ${r.tableLabel ?? r.type}`} right={`${formatCurrency(r.total)} • ${r.status}`} />)}
          {data && data.orders.length > 10 && <p className="text-xs text-zinc-500 pt-2">Showing first 10. Use Export to get all.</p>}
        </Section>
      </div>
    </div>
  );
}

function Metric({ title, value, loading, sub }: { title: string; value: string; loading: boolean; sub?: string }) {
  return (
    <Card><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">{title}</p>{loading ? <Skeleton className="mt-3 h-8 w-28" /> : <p className="mt-2 font-display text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{value}</p>}{sub && <p className="mt-1 text-xs text-zinc-500">{sub}</p>}</CardContent></Card>
  );
}

function Section({ title, onExport, loading, empty, children }: { title: string; onExport: () => void; loading: boolean; empty: boolean; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3">
        <CardTitle className="text-base flex items-center gap-2"><FileSpreadsheet className="h-4 w-4 text-gold-dark dark:text-gold-light" />{title}</CardTitle>
        <Button variant="outline" size="sm" onClick={onExport}><Download className="h-4 w-4" /> Export</Button>
      </CardHeader>
      <CardContent>{loading ? <div className="space-y-2">{Array.from({length:4}).map((_,i)=><Skeleton key={i} className="h-10" />)}</div> : empty ? <p className="text-sm text-zinc-500 py-4 text-center">No data for this period.</p> : <div className="space-y-2">{children}</div>}</CardContent>
    </Card>
  );
}

function Row({ left, right }: { left: string; right: string }) {
  return <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-white/[0.06] px-3 py-2 text-sm"><span className="min-w-0 truncate text-zinc-700 dark:text-zinc-200">{left}</span><span className="shrink-0 text-zinc-500 dark:text-zinc-400">{right}</span></div>;
}
