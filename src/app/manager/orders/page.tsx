"use client";

import * as React from "react";
import { Search, Eye } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency, formatDate, formatTime } from "@/lib/utils";

type Order = {
  id: string; orderNumber: number; status: string; type: string; total: number; discount: number;
  paymentMethod: string | null; createdAt: string; tableLabel: string | null; note: string | null;
  refunded: boolean; voided: boolean; refundReason: string | null; voidReason: string | null;
  waiter: { id: string; name: string } | null;
  cashier: { id: string; name: string } | null;
  items: { id: string; name: string; quantity: number; price: number; status: string }[];
  receipt: { subtotal: number; discount: number; tax: number; total: number; paymentMethod: string | null; paidAt: string | null } | null;
};

type Resp = { orders: Order[]; pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean } };

const statuses = ["", "PENDING","TAKEN","PAID","ACCEPTED","COOKING","READY","SERVED","COMPLETED","CANCELLED"];

export default function ManagerOrdersPage() {
  const [data, setData] = React.useState<Resp | null>(null);
  const [items, setItems] = React.useState<Order[]>([]);
  const [page, setPage] = React.useState(1);
  const [status, setStatus] = React.useState("");
  const [q, setQ] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [selected, setSelected] = React.useState<Order | null>(null);

  const load = React.useCallback(async (nextPage = 1, append = false) => {
    if (append) setLoadingMore(true); else setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: "10" });
      if (status) params.set("status", status);
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/manager/orders?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load orders");
      const typed = json as Resp;
      setData(typed);
      setPage(nextPage);
      setItems((prev) => append ? [...prev, ...typed.orders] : typed.orders);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load orders");
    } finally { setLoading(false); setLoadingMore(false); }
  }, [status, q]);

  React.useEffect(() => { void load(1, false); }, [load]);

  return (
    <div>
      <PageHeader title="Order History" description="View all orders and click any order for full details." />

      <Card className="mb-4">
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="w-full lg:w-56">
              <Label>Status</Label>
              <select value={status} onChange={(e)=>setStatus(e.target.value)} className="flex h-11 w-full rounded-2xl border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950/70 px-4 py-2 text-sm">
                {statuses.map(s => <option key={s} value={s}>{s || "All statuses"}</option>)}
              </select>
            </div>
            <div className="w-full lg:flex-1">
              <Label>Search</Label>
              <Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Order number, table, waiter..." />
            </div>
            <Button variant="outline" onClick={() => void load(1,false)}><Search className="h-4 w-4" /> Search</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Orders</CardTitle></CardHeader>
        <CardContent>
          {loading && !data ? (
            <div className="space-y-3">{Array.from({length:6}).map((_,i)=><Skeleton key={i} className="h-16" />)}</div>
          ) : items.length === 0 ? (
            <p className="py-8 text-center text-sm text-zinc-500">No orders found.</p>
          ) : (
            <div className="space-y-2">
              {items.map((o) => (
                <button key={o.id} onClick={() => setSelected(o)} className="flex w-full flex-col gap-2 rounded-2xl border border-zinc-200 dark:border-white/[0.06] bg-zinc-50 dark:bg-white/[0.02] p-4 text-left transition-colors hover:border-gold/30 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-zinc-900 dark:text-zinc-100">Order #{o.orderNumber}</p>
                      <Badge tone={o.status === "COMPLETED" ? "emerald" : o.status === "CANCELLED" ? "rose" : "amber"}>{o.status}</Badge>
                      {o.refunded && <Badge tone="rose">Refunded</Badge>}
                      {o.voided && <Badge tone="rose">Voided</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">{o.tableLabel ?? o.type} • {formatDate(o.createdAt)} {formatTime(o.createdAt)}{o.waiter ? ` • ${o.waiter.name}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="font-display text-lg font-semibold text-gold-dark dark:text-gold-light">{formatCurrency(o.total)}</p>
                    <Eye className="h-4 w-4 text-zinc-400" />
                  </div>
                </button>
              ))}
            </div>
          )}

          {data && data.pagination.total > 0 && (
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-zinc-200 pt-4 dark:border-white/[0.06]">
              <p className="text-sm text-zinc-500">Showing {items.length} of {data.pagination.total}</p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => void load(1,false)} disabled={loading || loadingMore}>Refresh</Button>
                {data.pagination.hasMore && <Button size="sm" onClick={() => void load(page+1,true)} disabled={loadingMore}>{loadingMore ? "Loading..." : "Load more"}</Button>}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? `Order #${selected.orderNumber}` : "Order"} description={selected ? `${selected.tableLabel ?? selected.type} • ${formatDate(selected.createdAt)} ${formatTime(selected.createdAt)}` : ""} className="max-w-2xl">
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge tone="zinc">{selected.status}</Badge>
              <Badge tone="zinc">{selected.type}</Badge>
              {selected.paymentMethod && <Badge tone="zinc">{selected.paymentMethod}</Badge>}
              {selected.refunded && <Badge tone="rose">Refunded</Badge>}
              {selected.voided && <Badge tone="rose">Voided</Badge>}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Info label="Waiter" value={selected.waiter?.name ?? "—"} />
              <Info label="Cashier" value={selected.cashier?.name ?? "—"} />
              <Info label="Discount" value={formatCurrency(selected.discount ?? 0)} />
              <Info label="Total" value={formatCurrency(selected.total)} />
            </div>

            {(selected.note || selected.refundReason || selected.voidReason) && (
              <div className="rounded-xl border border-zinc-200 dark:border-white/[0.06] p-3 text-sm">
                {selected.note && <p><span className="text-zinc-500">Note:</span> {selected.note}</p>}
                {selected.refundReason && <p><span className="text-zinc-500">Refund reason:</span> {selected.refundReason}</p>}
                {selected.voidReason && <p><span className="text-zinc-500">Void reason:</span> {selected.voidReason}</p>}
              </div>
            )}

            <div>
              <p className="mb-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">Items</p>
              <div className="space-y-2">
                {selected.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-white/[0.06] px-3 py-2 text-sm">
                    <span className="min-w-0 truncate text-zinc-700 dark:text-zinc-200">{item.quantity}× {item.name}</span>
                    <span className="shrink-0 text-zinc-500">{formatCurrency(item.price * item.quantity)}</span>
                  </div>
                ))}
              </div>
            </div>

            {selected.receipt && (
              <div className="rounded-xl border border-dashed border-gold/30 p-4 text-sm">
                <p className="mb-2 font-semibold text-zinc-900 dark:text-zinc-100">Receipt</p>
                <div className="space-y-1 text-zinc-600 dark:text-zinc-300">
                  <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(selected.receipt.subtotal)}</span></div>
                  <div className="flex justify-between"><span>Discount</span><span>{formatCurrency(selected.receipt.discount)}</span></div>
                  <div className="flex justify-between"><span>Tax</span><span>{formatCurrency(selected.receipt.tax)}</span></div>
                  <div className="flex justify-between font-semibold text-zinc-900 dark:text-zinc-100"><span>Total</span><span>{formatCurrency(selected.receipt.total)}</span></div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-zinc-200 dark:border-white/[0.06] p-3"><p className="text-xs uppercase tracking-wider text-zinc-500">{label}</p><p className="mt-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">{value}</p></div>;
}
