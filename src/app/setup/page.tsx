"use client";

import { useState } from "react";
import { BrandBackdrop, Logo } from "@/components/Brand";
import { PasswordField } from "@/components/PasswordField";
import { PasswordRules } from "@/components/PasswordRules";
import { api } from "@/lib/client";

/**
 * First run in a new environment: applies the database schema, loads the sites, layouts and raw
 * materials, optionally the demo set, and creates the first administrator. Needs SETUP_TOKEN.
 * Safe to run again: existing data is left alone and a second administrator is never created.
 */
export default function SetupPage() {
  const [token, setToken] = useState("");
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [demo, setDemo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Record<string, unknown> | null>(null);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<Record<string, unknown>>("/api/admin/setup", {
        json: { demo, admin: username ? { username, name, password } : null },
        headers: { Authorization: `Bearer ${token.trim()}` },
      });
      setReport(r);
      setPassword("");
      setToken("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-brand-900">
      <BrandBackdrop />
      <div className="relative mx-auto flex min-h-screen max-w-lg items-center px-4 py-10">
        <div className="w-full rounded-xl bg-white p-6 shadow-modal sm:p-8">
          <div className="flex justify-center">
            <Logo width={170} />
          </div>
          <h1 className="mt-5 font-display text-xl font-bold text-ink-900">Set up this environment</h1>
          <p className="mt-1 text-[13px] text-ink-600">
            Creates the database collections, validators and indexes, loads the 9 sites, the Dimbulah layout and the raw materials, and creates the first administrator. Running it again changes nothing that already exists.
          </p>
          {report ? (
            <div className="mt-4 space-y-3">
              <div className="scan-ok rounded-lg p-3 font-bold">Set-up complete</div>
              <pre className="max-h-72 overflow-auto rounded bg-ink-50 p-3 text-[11px]">{JSON.stringify(report, null, 2)}</pre>
              <a href="/login" className="btn btn-primary w-full justify-center">
                Go to sign in
              </a>
            </div>
          ) : (
            <form className="mt-4 space-y-3" onSubmit={run}>
              <PasswordField label="Set-up token (SETUP_TOKEN)" value={token} onChange={setToken} autoComplete="current-password" />
              <fieldset className="space-y-3 rounded-lg border border-ink-200 p-3">
                <legend className="caps px-1">First administrator (leave blank to skip)</legend>
                <label className="block">
                  <span className="caps mb-1 block">Username</span>
                  <input className="input" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} autoCapitalize="none" autoComplete="username" />
                </label>
                <label className="block">
                  <span className="caps mb-1 block">Full name</span>
                  <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                </label>
                <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="new-password" />
                {password && <PasswordRules password={password} />}
              </fieldset>
              <label className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" className="check" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
                Load the demo set (DEMO- suppliers, products, recipes and open POs; removable later)
              </label>
              {error && <div className="scan-block rounded-lg p-3 text-[14px]">{error}</div>}
              <button className="btn btn-primary w-full" disabled={busy || !token || (!!username && (!name || !password))}>
                {busy ? "Setting up... (up to a minute)" : "Run set-up"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
