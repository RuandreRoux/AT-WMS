"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Logo } from "@/components/Brand";
import { PasswordField } from "@/components/PasswordField";
import { PasswordRules } from "@/components/PasswordRules";
import { passwordRules } from "@/lib/auth/password-rules";
import { api } from "@/lib/client";

function PasswordForm() {
  const next = useSearchParams().get("next");
  const target = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ok = passwordRules(pw).every((r) => r.ok) && pw === again && current.length > 0;
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 px-4">
      <form
        className="card w-full max-w-md space-y-3 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api("/api/password", { json: { current, next: pw } });
            window.location.href = target;
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not change the password");
            setBusy(false);
          }
        }}
      >
        <div className="flex justify-center">
          <Logo width={170} />
        </div>
        <h1 className="font-display text-xl font-bold text-ink-900">Choose a new password</h1>
        <p className="text-[13px] text-ink-600">Your password is also your signature on QC and production decisions. Keep it to yourself.</p>
        <PasswordField label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" />
        <PasswordField label="New password" value={pw} onChange={setPw} autoComplete="new-password" />
        <PasswordRules password={pw} />
        <PasswordField label="New password again" value={again} onChange={setAgain} autoComplete="new-password" error={again && pw !== again ? "The two passwords do not match" : null} />
        {error && (
          <p role="alert" className="text-[13px] font-semibold text-danger">
            {error}
          </p>
        )}
        <button className="btn btn-primary w-full" disabled={!ok || busy}>
          {busy ? "Saving..." : "Save password"}
        </button>
        <a href={target} className="btn btn-ghost w-full">
          Cancel
        </a>
      </form>
    </div>
  );
}

export default function PasswordPage() {
  return (
    <Suspense>
      <PasswordForm />
    </Suspense>
  );
}
