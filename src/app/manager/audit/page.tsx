"use client";

import * as React from "react";
import { ScrollText, Banknote, RotateCcw, ShieldX, CheckCircle2, XCircle } from "lucide-react";
import { useRealtime } from "@/components/realtime/use-realtime";
import { useDebouncedCallback } from "@/lib/use-debounced";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/ui/stat-card";
import { formatCurrency, formatDate, formatTime, timeAgo } from "@/lib/utils";

type AuditEvent = {
  id: string;
  type: string;
  label: string;
  createdAt: string;
  actor: string | null;
  actorId: string | null;
  orderNumber: number | null;
  orderId: string | null;
  tableLabel: string | null;
  amount: number | null;
  paymentMethod: string | null;
  reason: string | null;
};

const EVENT_TONE: Record<string, "emerald" | "rose" | "amber" | "sky" | "zinc"> = {
  ORDER_PAYMENT: "emerald",
  ORDER_VOIDED: "rose",
  ORDER_REFUND_REQUESTED: "amber",
  ORDER_REFUND_APPROVED: "rose",
  ORDER_REFUND_DENIED: "sky",
};

const EVENT_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  ORDER_PAYMENT: Banknote,
  ORDER_VOIDED: ShieldX,
  ORDER_REFUND_REQUESTED: RotateCcw,
  ORDER_REFUND_APPROVED: CheckCircle2,
  ORDER_REFUND_DENIED: XCircle,
};

const PAYMENT_LABEL: Record<string, string> = { CASH: "Cash", CBE: "CBE", TELEBIRR: "TeleBirr", ABYSSINIA: "Abyssinia", POS: "POS" };

export default function ManagerAudit() {
  const [events, setEvents] = React.useState<AuditEvent[] | null>(null);
  const [restaurantId, setRestaurantId] = React.useState<string | null>(null);
  const [days, setDays] = React.useState("30");
  const [q, setQ] = React.useState("");
  const [action, setAction] = React.useState("");
  const [method, setMethod] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [selected, setSelected] = React.useState<AuditEvent | null>(null);
  const limit = 20;

  async function refreshNow(nextPage = page, overrides?: Partial<{q:string;action:string;method:string;from:string;to:string;days:string}>) {
    const qq = (overrides?.q ?? q).trim();
    const aa = overrides?.action ?? action;
    const mm = overrides?.method ?? method;
    const ff = overrides?.from ?? from;
    const tt = overrides?.to ?? to;
    const dd = overrides?.days ?? days;
    const params = new URLSearchParams({ page: String(nextPage), limit: String(limit), days: dd });
    if (qq) params.set("q", qq);
    if (aa) params.set("type", aa);
    if (mm) params.set("method", mm);
    if (ff) params.set("from", ff);
    if (tt) params.set("to", tt);
    const res = await fetch(`/api/manager/audit?${params.toString()}`, { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setEvents(json.events ?? []);
      setTotal(json.pagination?.total ?? (json.events?.length ?? 0));
      setTotalPages(json.pagination?.totalPages ?? 1);
      setPage(json.pagination?.page ?? nextPage);
    }
  }
  const refresh = useDebouncedCallback(() => { void refreshNow(1); }, 300);

  useRealtime(restaurantId ? [{ scope: "restaurant", id: restaurantId }] : [], () => refresh());

  React.useEffect(() => {
    fetch("/api/me").then((r) => r.json()).then((d) => setRestaurantId(d.user?.restaurantId ?? null)).catch(() => {});
  }, []);

  const debouncedSearch = useDebouncedCallback(() => { void refreshNow(1); }, 350);
  React.useEffect(() => { debouncedSearch(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [q]);
  React.useEffect(() => { void refreshNow(1); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [days, action, method, from, to]);

  return (
    <div>
      <PageHeader title="Audit Trail" description="A clear, complete history of payments, voids and refunds — who did what and when." />

      <Card className="mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
          <div className="xl:col-span-2">
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Search</label>
            <input value={q} onChange={(e)=>setQ(e.target.value)} onKeyDown={(e)=>{ if(e.key==='Enter'){ e.preventDefault(); void refreshNow(1); } }} placeholder="Name, order #, reason..." className="flex h-11 w-full rounded-2xl border border-white/60 bg-white/60 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 backdrop-blur-md focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/20 dark:border-white/10 dark:bg-white/[0.05] dark:text-zinc-100" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Action</label>
            <Select value={action} onChange={(e)=>setAction(e.target.value)}>
              <option value="">All actions</option>
              <option value="ORDER_PAYMENT">Payment</option>
              <option value="ORDER_VOIDED">Void</option>
              <option value="ORDER_REFUND_REQUESTED">Refund requested</option>
              <option value="ORDER_REFUND_APPROVED">Refund approved</option>
              <option value="ORDER_REFUND_DENIED">Refund denied</option>
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">Method</label>
            <Select value={method} onChange={(e)=>setMethod(e.target.value)}>
              <option value="">All methods</option>
              <option value="CASH">Cash</option>
              <option value="CBE">CBE</option>
              <option value="TELEBIRR">TeleBirr</option>
              <option value="ABYSSINIA">Abyssinia</option>
              <option value="POS">POS</option>
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">From</label>
            <input type="date" value={from} onChange={(e)=>setFrom(e.target.value)} className="flex h-11 w-full rounded-2xl border border-white/60 bg-white/60 px-3.5 py-2 text-sm text-zinc-900 backdrop-blur-md focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/20 dark:border-white/10 dark:bg-white/[0.05] dark:text-zinc-100" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">To</label>
            <input type="date" value={to} onChange={(e)=>setTo(e.target.value)} className="flex h-11 w-full rounded-2xl border border-white/60 bg-white/60 px-3.5 py-2 text-sm text-zinc-900 backdrop-blur-md focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/20 dark:border-white/10 dark:bg-white/[0.05] dark:text-zinc-100" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Select value={days} onChange={(e) => { setPage(1); setDays(e.target.value); }} className="w-44">
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="365">Last 365 days</option>
          </Select>
          <Button variant="ghost" onClick={() => { setQ(''); setAction(''); setMethod(''); setFrom(''); setTo(''); setDays('30'); }}>Clear</Button>
        </div>
      </Card>

      {!events ? (
        <div className="space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : events.length === 0 ? (
        <Card className="flex flex-col items-center justify-center py-20 text-center">
          <ScrollText className="mb-4 h-12 w-12 text-zinc-700" />
          <p className="font-display text-xl font-semibold text-zinc-800 dark:text-zinc-200">No activity yet</p>
          <p className="mt-1 text-sm text-zinc-500">Payments, voids and refund activity will show up here.</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {events.map((e) => {
            const Icon = EVENT_ICON[e.type] ?? ScrollText;
            const tone = EVENT_TONE[e.type] ?? "zinc";
            return (
              <button type="button" key={e.id} onClick={() => setSelected(e)} className="flex w-full items-start gap-4 rounded-2xl border border-white/40 bg-white/55 p-4 text-left shadow-soft backdrop-blur-xl transition-colors hover:border-gold/30 hover:bg-white/75 dark:border-white/[0.08] dark:bg-white/[0.04] dark:hover:bg-white/[0.07]">
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${tone === "rose" ? "bg-rose-500/10 ring-rose-500/20" : tone === "amber" ? "bg-amber-500/10 ring-amber-500/20" : tone === "sky" ? "bg-sky-500/10 ring-sky-500/20" : "bg-emerald-500/10 ring-emerald-500/20"}`}>
                  <Icon className={`h-5 w-5 ${tone === "rose" ? "text-rose-500" : tone === "amber" ? "text-amber-500" : tone === "sky" ? "text-sky-500" : "text-emerald-500"}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={tone}>{e.label}</Badge>
                    {e.orderNumber != null && <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Order #{e.orderNumber}</span>}
                    {e.amount != null && <span className="font-display text-base font-semibold text-gold-dark dark:text-gold-light">{formatCurrency(e.amount)}</span>}
                    {e.paymentMethod && <Badge tone="teal">{PAYMENT_LABEL[e.paymentMethod] ?? e.paymentMethod}</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    <span className="font-medium text-zinc-700 dark:text-zinc-200">{e.actor ?? "Unknown"}</span>
                    {" · "}
                    {e.tableLabel ? `${e.tableLabel} · ` : ""}
                    {timeAgo(e.createdAt)} · {formatDate(e.createdAt)} {formatTime(e.createdAt)}
                  </p>
                  {e.reason && <p className="mt-1.5 rounded-lg bg-white/50 px-2.5 py-1.5 text-xs text-zinc-600 dark:bg-white/[0.03] dark:text-zinc-300"><span className="font-semibold text-zinc-700 dark:text-zinc-200">Reason:</span> {e.reason}</p>}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {events && total > 0 && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-sm text-zinc-500">Showing {(page - 1) * limit + (events.length ? 1 : 0)}-{(page - 1) * limit + events.length} of {total}</p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void refreshNow(Math.max(1, page - 1))} disabled={page <= 1}>Previous</Button>
            <span className="min-w-[90px] text-center text-sm text-zinc-500">Page {page} / {totalPages}</span>
            <Button variant="outline" size="sm" onClick={() => void refreshNow(Math.min(totalPages, page + 1))} disabled={page >= totalPages}>Next</Button>
          </div>
        </div>
      )}

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? `${selected.label}${selected.orderNumber != null ? ` — Order #${selected.orderNumber}` : ""}` : "Audit detail"} description={selected ? `${formatDate(selected.createdAt)} ${formatTime(selected.createdAt)}` : ""} className="max-w-2xl">
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge tone={EVENT_TONE[selected.type] ?? "zinc"}>{selected.label}</Badge>
              {selected.paymentMethod && <Badge tone="teal">{PAYMENT_LABEL[selected.paymentMethod] ?? selected.paymentMethod}</Badge>}
              {selected.orderNumber != null && <Badge tone="zinc">Order #{selected.orderNumber}</Badge>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Detail label="Actor" value={selected.actor ?? "Unknown"} />
              <Detail label="Table" value={selected.tableLabel ?? "—"} />
              <Detail label="Amount" value={selected.amount != null ? formatCurrency(selected.amount) : "—"} />
              <Detail label="Method" value={selected.paymentMethod ? (PAYMENT_LABEL[selected.paymentMethod] ?? selected.paymentMethod) : "—"} />
              <Detail label="Order ID" value={selected.orderId ?? "—"} />
              <Detail label="Time" value={`${formatDate(selected.createdAt)} ${formatTime(selected.createdAt)}`} />
            </div>
            {selected.reason && (
              <div className="rounded-xl border border-zinc-200/70 bg-white/50 p-3 dark:border-white/[0.06] dark:bg-white/[0.03]">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Reason</p>
                <p className="mt-1 text-sm text-zinc-800 dark:text-zinc-200">{selected.reason}</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-zinc-200/70 bg-white/50 p-3 dark:border-white/[0.06] dark:bg-white/[0.03]">
      <p className="text-xs uppercase tracking-wider text-zinc-500">{label}</p>
      <p className="mt-1 break-words text-sm font-medium text-zinc-900 dark:text-zinc-100">{value}</p>
    </div>
  );
}
