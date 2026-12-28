"use client";

import * as React from "react";
import { Plus, Trash2, Wallet, TrendingUp, TrendingDown, ReceiptText, Calendar } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency, formatDate } from "@/lib/utils";

type Expense = {
  id: string;
  title: string;
  category: string | null;
  amount: number;
  note: string | null;
  incurredAt: string;
  createdAt: string;
  createdBy: { id: string; name: string } | null;
};

type Summary = {
  revenue: number;
  totalExpenses: number;
  netProfit: number;
  orderCount: number;
  expenseCount: number;
};

type ExpensesResponse = {
  period: "month" | "year" | "custom";
  label: string;
  from: string;
  to: string;
  summary: Summary;
  expenses: Expense[];
  pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean };
};

const expensesCache = new Map<string, { ts: number; data: ExpensesResponse }>();
const EXPENSES_TTL = 30_000;

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function ExpensesPage() {
  const [period, setPeriod] = React.useState<"month" | "year" | "custom">("month");
  const [month, setMonth] = React.useState(currentMonth());
  const [year, setYear] = React.useState(String(new Date().getFullYear()));
  const [from, setFrom] = React.useState(todayStr());
  const [to, setTo] = React.useState(todayStr());
  const [q, setQ] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [data, setData] = React.useState<ExpensesResponse | null>(null);
  const [items, setItems] = React.useState<Expense[]>([]);
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [editing, setEditing] = React.useState<Expense | null>(null);
  const [form, setForm] = React.useState({
    title: "",
    category: "",
    amount: "",
    note: "",
    incurredAt: todayStr(),
  });

  function openCreate() {
    setEditing(null);
    setForm({ title: "", category: "", amount: "", note: "", incurredAt: todayStr() });
    setOpen(true);
  }

  function openEdit(expense: Expense) {
    setEditing(expense);
    setForm({
      title: expense.title,
      category: expense.category ?? "",
      amount: String(expense.amount),
      note: expense.note ?? "",
      incurredAt: expense.incurredAt.slice(0, 10),
    });
    setOpen(true);
  }

  const load = React.useCallback(async (nextPage = 1, searchValue = search, force = false) => {
    const params = new URLSearchParams({ period, page: String(nextPage), limit: "10" });
    if (period === "month") params.set("month", month);
    if (period === "year") params.set("year", year);
    if (period === "custom") {
      params.set("from", from);
      params.set("to", to);
    }
    const sq = searchValue.trim();
    if (sq) params.set("q", sq);
    const key = params.toString();
    const hit = expensesCache.get(key);
    if (hit && (Date.now() - hit.ts < EXPENSES_TTL)) {
      setData(hit.data);
      setPage(nextPage);
      setItems(hit.data.expenses);
      setLoading(false);
      if (!force) return;
    }
    if (!hit) setLoading(true);
    try {
      const res = await fetch(`/api/manager/expenses?${key}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load expenses");
      const typed = json as ExpensesResponse;
      expensesCache.set(key, { ts: Date.now(), data: typed });
      setData(typed);
      setPage(nextPage);
      setItems(typed.expenses);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load expenses");
    } finally {
      setLoading(false);
    }
  }, [period, month, year, from, to, search]);

  React.useEffect(() => {
    void load(1);
  }, [load]);

  async function saveExpense(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const isEdit = !!editing;
      const res = await fetch(isEdit ? `/api/manager/expenses/${editing!.id}` : "/api/manager/expenses", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          category: form.category || null,
          amount: Number(form.amount),
          note: form.note || null,
          incurredAt: form.incurredAt ? new Date(form.incurredAt).toISOString() : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || (isEdit ? "Failed to update expense" : "Failed to save expense"));
      toast.success(isEdit ? "Expense updated" : "Expense added");
      setOpen(false);
      setEditing(null);
      setForm({ title: "", category: "", amount: "", note: "", incurredAt: todayStr() });
      expensesCache.clear();
      await load(1, search, true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save expense");
    } finally {
      setSaving(false);
    }
  }

  async function deleteExpense(id: string) {
    if (!confirm("Delete this expense? This cannot be undone.")) return;
    const res = await fetch(`/api/manager/expenses/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Failed to delete expense");
      return;
    }
    toast.success("Expense deleted");
      expensesCache.clear();
      await load(1, search, true);
  }

  const summary = data?.summary;

  return (
    <div>
      <PageHeader
        title="Expenses & Profit"
        description="Track expenses and calculate net profit by month, year, or custom date range."
        action={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add expense
          </Button>
        }
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="w-full lg:w-48">
              <Label>Period</Label>
              <select
                value={period}
                onChange={(e) => { setPage(1); setPeriod(e.target.value as "month" | "year" | "custom"); }}
                className="flex h-11 w-full rounded-2xl border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950/70 px-4 py-2 text-sm"
              >
                <option value="month">Monthly</option>
                <option value="year">Yearly</option>
                <option value="custom">Custom range</option>
              </select>
            </div>

            {period === "month" && (
              <div className="w-full lg:w-48">
                <Label>Month</Label>
                <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
              </div>
            )}

            {period === "year" && (
              <div className="w-full lg:w-40">
                <Label>Year</Label>
                <Input type="number" min="2000" max="2100" value={year} onChange={(e) => setYear(e.target.value)} />
              </div>
            )}

            {period === "custom" && (
              <>
                <div className="w-full lg:w-48">
                  <Label>From</Label>
                  <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                </div>
                <div className="w-full lg:w-48">
                  <Label>To</Label>
                  <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
              </>
            )}

            <div className="w-full lg:w-64">
              <Label>Search</Label>
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, category, note..." onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setSearch(q); void load(1, q); } }} />
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => { setSearch(q); void load(1, q); }}>
                <Calendar className="h-4 w-4" /> Apply
              </Button>
              {data && <Badge tone="zinc">{data.label}</Badge>}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard title="Revenue" value={summary?.revenue ?? 0} icon={TrendingUp} tone="emerald" loading={loading && !data} />
        <SummaryCard title="Expenses" value={summary?.totalExpenses ?? 0} icon={Wallet} tone="rose" loading={loading && !data} />
        <SummaryCard title="Net Profit" value={summary?.netProfit ?? 0} icon={(summary?.netProfit ?? 0) >= 0 ? TrendingUp : TrendingDown} tone={(summary?.netProfit ?? 0) >= 0 ? "gold" : "rose"} loading={loading && !data} />
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">Activity</p>
            {loading && !data ? (
              <div className="mt-3 space-y-2"><Skeleton className="h-8 w-24" /><Skeleton className="h-4 w-32" /></div>
            ) : (
              <>
                <p className="mt-2 font-display text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{summary?.orderCount ?? 0} orders</p>
                <p className="mt-1 text-sm text-zinc-500">{summary?.expenseCount ?? 0} expense entries</p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ReceiptText className="h-4 w-4 text-gold-dark dark:text-gold-light" />
            Expense entries
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading && !data ? (
            <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
          ) : items.length === 0 ? (
            <p className="py-8 text-center text-sm text-zinc-500">No expenses recorded for this period.</p>
          ) : (
            <div className="space-y-2">
              {items.map((expense) => (
                <div key={expense.id} className="flex flex-col gap-3 rounded-2xl border border-zinc-200 dark:border-white/[0.06] bg-zinc-50 dark:bg-white/[0.02] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-zinc-900 dark:text-zinc-100">{expense.title}</p>
                      {expense.category && <Badge tone="zinc">{expense.category}</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">
                      {formatDate(expense.incurredAt)}{expense.createdBy ? ` • by ${expense.createdBy.name}` : ""}{expense.note ? ` • ${expense.note}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <p className="font-display text-lg font-semibold text-rose-600 dark:text-rose-400">{formatCurrency(expense.amount)}</p>
                    <Button variant="outline" size="sm" onClick={() => openEdit(expense)}>Edit</Button>
                    <Button variant="ghost" size="sm" onClick={() => void deleteExpense(expense.id)} aria-label="Delete expense">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {data && data.pagination.total > 0 && (
            <div className="mt-4 flex flex-col gap-3 border-t border-zinc-200 pt-4 dark:border-white/[0.06] sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-zinc-500">
                Showing {(data.pagination.page - 1) * data.pagination.limit + (items.length ? 1 : 0)}-{(data.pagination.page - 1) * data.pagination.limit + items.length} of {data.pagination.total}
              </p>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => void load(Math.max(1, page - 1), q)} disabled={loading || page <= 1}>
                  Previous
                </Button>
                <span className="min-w-[90px] text-center text-sm text-zinc-500">Page {data.pagination.page} / {data.pagination.totalPages}</span>
                <Button variant="outline" size="sm" onClick={() => void load(Math.min(data.pagination.totalPages, page + 1), q)} disabled={loading || !data.pagination.hasMore}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal open={open} onClose={() => { setOpen(false); setEditing(null); }} title={editing ? "Edit expense" : "Add expense"} description={editing ? "Update this expense record." : "Record any business expense. It will be included in net profit calculations."}>
        <form onSubmit={saveExpense} className="space-y-4">
          <div>
            <Label htmlFor="expense-title">Expense title</Label>
            <Input id="expense-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Rent, electricity, ingredients" required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="expense-category">Category (optional)</Label>
              <Input id="expense-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="e.g. Utilities" />
            </div>
            <div>
              <Label htmlFor="expense-amount">Amount</Label>
              <Input id="expense-amount" type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" required />
            </div>
          </div>
          <div>
            <Label htmlFor="expense-date">Date</Label>
            <Input id="expense-date" type="date" value={form.incurredAt} onChange={(e) => setForm({ ...form, incurredAt: e.target.value })} required />
          </div>
          <div>
            <Label htmlFor="expense-note">Note (optional)</Label>
            <Textarea id="expense-note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Extra details..." rows={3} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => { setOpen(false); setEditing(null); }}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving..." : editing ? "Update expense" : "Save expense"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function SummaryCard({
  title,
  value,
  icon: Icon,
  tone,
  loading,
}: {
  title: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  tone: "emerald" | "rose" | "gold";
  loading: boolean;
}) {
  const toneClasses = {
    emerald: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    rose: "bg-rose-500/10 text-rose-700 dark:text-rose-300",
    gold: "bg-gold/10 text-gold-dark dark:text-gold-light",
  } as const;

  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">{title}</p>
            {loading ? <Skeleton className="mt-3 h-8 w-32" /> : <p className="mt-2 font-display text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{formatCurrency(value)}</p>}
          </div>
          <div className={`flex h-10 w-10 items-center justify-center rounded-2xl ${toneClasses[tone]}`}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
