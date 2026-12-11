"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { BrandBackdrop, Logo } from "@/components/Brand";
import { PasswordField } from "@/components/PasswordField";
import { api } from "@/lib/client";

const FACTS = [
  { value: "LPN", label: "Every pallet, bag, drum and IBC labelled and traceable" },
  { value: "QC", label: "Nothing is used before QC releases it" },
  { value: "9", label: "Sites on one global quality standard" },
];

function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : "/";
}

function LoginForm() {
  const target = safeNext(useSearchParams().get("next"));
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ user: { mustChangePassword: boolean } }>("/api/session", { method: "POST", json: { username, password } });
      window.location.href = res.user.mustChangePassword ? `/password?next=${encodeURIComponent(target)}` : target;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-brand-900">
      <BrandBackdrop />
      <div className="relative mx-auto grid min-h-screen max-w-[1200px] content-center items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-16">
        <div className="rise-in text-white">
          <p className="font-display text-[12px] font-semibold uppercase tracking-[0.08em] text-lime">Agri Technovation</p>
          <h1 className="mt-2 font-display text-[36px] font-bold leading-[1.15] tracking-[-0.01em] sm:text-[56px]">Warehouse Management</h1>
          <p className="mt-4 max-w-md text-[16px] leading-[1.6] text-white/90">
            Open orders, receiving, QC release, storage and production, traced from the raw material to the customer.
          </p>
          <dl className="mt-8 hidden max-w-2xl grid-cols-3 sm:grid">
            {FACTS.map((fact, i) => (
              <div key={fact.label} className={i ? "border-l border-white/20 pl-6" : "pr-6"}>
                <dt className="sr-only">{fact.label}</dt>
                <dd>
                  <span className="block font-display text-[28px] font-bold leading-tight">{fact.value}</span>
                  <span className="mt-1 block text-[12px] uppercase tracking-[0.05em] text-white/80">{fact.label}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="rise-in rounded-xl bg-white p-6 shadow-modal sm:p-8" style={{ animationDelay: "80ms" }}>
          <div className="flex justify-center">
            <Logo width={190} />
          </div>
          <h2 className="mt-6 font-display text-xl font-bold text-ink-900">Sign In</h2>
          <p className="mb-4 mt-1 text-[13px] text-ink-600">Use your own username and password.</p>
          <form className="space-y-3" onSubmit={signIn}>
            <label className="block">
              <span className="caps mb-1 block">Username</span>
              <input
                type="text"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                className="input"
                value={username}
                maxLength={80}
                onChange={(e) => setUsername(e.target.value)}
              />
            </label>
            <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" error={error} />
            <button type="submit" className="btn btn-primary w-full" disabled={busy || !username || !password}>
              {busy ? "Signing in..." : "Sign in"}
            </button>
          </form>
          <p className="mt-4 text-[12px] text-ink-600">Accounts are created by your site administrator. Ask them if you need access or a password reset.</p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
