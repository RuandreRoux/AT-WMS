"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CheckCircle2, Warehouse } from "lucide-react";
import { BrandBackdrop, Logo } from "@/components/Brand";
import { PasswordField } from "@/components/PasswordField";
import { PasswordRules } from "@/components/PasswordRules";
import { passwordRules } from "@/lib/auth/password-rules";
import { api } from "@/lib/client";

const FACTS = [
  { value: "LPN", label: "Every pallet, bag, drum and IBC labelled and traceable" },
  { value: "QC", label: "Nothing is used before QC releases it" },
  { value: "9", label: "Sites on one global quality standard" },
];

function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : "/";
}

type Mode = "signin" | "signup" | "waiting";

function LoginForm() {
  const target = safeNext(useSearchParams().get("next"));
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [siteId, setSiteId] = useState("");
  const [sites, setSites] = useState<{ id: string; label: string }[] | null>(null);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const cleanUsername = username.trim().toLowerCase();
  const rulesMet = passwordRules(password).every((rule) => rule.ok);
  const mismatch = again.length > 0 && password !== again ? "The two passwords do not match" : null;

  // The site list is only needed for a sign-up.
  useEffect(() => {
    if (mode !== "signup" || sites) return;
    api<{ sites: { id: string; label: string }[] }>("/api/signup")
      .then((r) => setSites(r.sites))
      .catch(() => setSites([]));
  }, [mode, sites]);

  const switchTo = (next: Mode) => {
    setMode(next);
    setError(null);
    setPassword("");
    setAgain("");
  };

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

  const signUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/signup", { method: "POST", json: { name, username: cleanUsername, email, siteId, password } });
      switchTo("waiting");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the account");
    }
    setBusy(false);
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-brand-900">
      <BrandBackdrop />
      <div className="relative mx-auto grid min-h-screen max-w-[1200px] content-center items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-16">
        <div className="rise-in text-white">
          <span className="mb-5 inline-flex size-16 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/25 sm:size-20" aria-hidden>
            <Warehouse className="size-9 text-lime sm:size-11" strokeWidth={1.5} />
          </span>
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

          {mode === "signin" && (
            <>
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
              <div className="mt-4 border-t border-ink-100 pt-4">
                <p className="text-[13px] text-ink-800">First time here?</p>
                <button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => switchTo("signup")}>
                  Create your account
                </button>
              </div>
              <p className="mt-4 text-[12px] text-ink-600">Forgotten your password? Ask your administrator to reset it.</p>
            </>
          )}

          {mode === "signup" && (
            <>
              <h2 className="mt-6 font-display text-xl font-bold text-ink-900">Create Your Account</h2>
              <p className="mb-4 mt-1 text-[13px] text-ink-600">
                Choose your own username and password. An administrator approves new accounts and gives you access before you can sign in.
              </p>
              <form className="space-y-3" onSubmit={signUp}>
                <label className="block">
                  <span className="caps mb-1 block">Your full name</span>
                  <input type="text" name="name" autoComplete="name" autoFocus className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
                </label>
                <label className="block">
                  <span className="caps mb-1 block">Username</span>
                  <input
                    type="text"
                    name="username"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="input"
                    value={username}
                    maxLength={40}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ""))}
                  />
                  <span className="mt-1 block text-[12px] text-ink-600">3 or more lower-case letters or numbers, no spaces. For example: jsmith</span>
                </label>
                <label className="block">
                  <span className="caps mb-1 block">Email (optional)</span>
                  <input type="email" name="email" autoComplete="email" className="input" value={email} maxLength={200} onChange={(e) => setEmail(e.target.value)} />
                </label>
                <label className="block">
                  <span className="caps mb-1 block">Your site</span>
                  <select name="site" className="input" value={siteId} onChange={(e) => setSiteId(e.target.value)} disabled={!sites}>
                    <option value="">{sites ? "Choose the site you work at" : "Loading sites..."}</option>
                    {(sites ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
                <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="new-password" />
                <PasswordRules password={password} />
                <PasswordField label="Password again" value={again} onChange={setAgain} autoComplete="new-password" error={mismatch} />
                {error && (
                  <p role="alert" className="text-[13px] font-semibold text-danger">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  className="btn btn-primary w-full"
                  disabled={busy || !name.trim() || cleanUsername.length < 3 || !siteId || !rulesMet || password !== again}
                >
                  {busy ? "Creating..." : "Create account"}
                </button>
              </form>
              <button type="button" className="btn btn-ghost mt-3 w-full" onClick={() => switchTo("signin")}>
                I already have an account
              </button>
            </>
          )}

          {mode === "waiting" && (
            <div className="mt-6 text-center">
              <CheckCircle2 size={36} strokeWidth={1.75} className="mx-auto text-brand" aria-hidden />
              <h2 className="mt-3 font-display text-xl font-bold text-ink-900">Account Created</h2>
              <p className="mt-2 text-[13px] text-ink-800">
                Your account <strong>{cleanUsername}</strong> is waiting for approval. Your administrator will let you know when you can sign in with the
                password you just chose.
              </p>
              <button type="button" className="btn btn-ghost mt-5 w-full" onClick={() => switchTo("signin")}>
                Back to sign in
              </button>
            </div>
          )}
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
