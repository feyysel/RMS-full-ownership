"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Loader2, Lock, Phone, Store, User, UtensilsCrossed, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export default function SetupPage() {
  const router = useRouter();
  const [restaurantName, setRestaurantName] = React.useState("");
  const [ownerName, setOwnerName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [checking, setChecking] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    fetch("/api/setup/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        if (!d?.needsSetup) router.replace("/login");
      })
      .catch(() => {})
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantName, ownerName, phone, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Setup failed");
        return;
      }
      router.push("/manager");
      router.refresh();
    } catch {
      setError("Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/2 h-[480px] w-[720px] -translate-x-1/2 rounded-full bg-gold/[0.12] blur-[130px]" />
        <div className="absolute bottom-0 right-0 h-[360px] w-[420px] rounded-full bg-amber-700/10 blur-[110px]" />
      </div>

      <div className="absolute top-4 right-4 z-20 sm:top-6 sm:right-6">
        <ThemeToggle />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5 }}
        className="relative z-10 w-full max-w-lg"
      >
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-3xl bg-gradient-to-br from-gold to-gold-dark shadow-[0_10px_40px_-10px_rgba(212,163,75,0.8)]">
            <UtensilsCrossed className="h-7 w-7 text-zinc-950" />
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Set up your restaurant
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            Create the owner account and restaurant to get started.
          </p>
        </div>

        <div className="glass-strong rounded-[28px] p-8 shadow-soft">
          {checking ? (
            <div className="flex items-center justify-center py-10 text-zinc-500">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-5">
              <div>
                <Label htmlFor="restaurantName">Restaurant name</Label>
                <div className="relative">
                  <Store className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <Input id="restaurantName" required value={restaurantName} onChange={(e) => setRestaurantName(e.target.value)} className="pl-10" placeholder="My Restaurant" />
                </div>
              </div>

              <div>
                <Label htmlFor="ownerName">Owner name</Label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <Input id="ownerName" required value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className="pl-10" placeholder="Full name" />
                </div>
              </div>

              <div>
                <Label htmlFor="phone">Phone number</Label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} className="pl-10" placeholder="09..." />
                </div>
              </div>

              <div>
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <Input id="password" type={showPassword ? "text" : "password"} autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="pl-10 pr-10" placeholder="At least 6 characters" />
                  <button type="button" onClick={() => setShowPassword((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 transition-colors hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300" tabIndex={-1}>
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <motion.p initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
                  {error}
                </motion.p>
              )}

              <Button type="submit" disabled={loading} className="w-full" size="lg">
                {loading && <Loader2 className="h-5 w-5 animate-spin" />}
                {loading ? "Creating account..." : "Create owner account"}
              </Button>
            </form>
          )}

          <p className="mt-5 text-center text-xs text-zinc-500 dark:text-zinc-400">
            This page is only available for the first setup.
          </p>
        </div>

        <p className="mt-6 text-center text-sm text-zinc-500">
          <Link href="/" className="transition-colors hover:text-gold-dark dark:hover:text-gold-light">
            Back to home
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
