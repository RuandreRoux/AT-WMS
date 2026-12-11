"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, Check, Copy, KeyRound, Pencil, Plus, Trash2, UserCheck } from "lucide-react";
import { Modal } from "@/components/forms";
import { PasswordRules } from "@/components/PasswordRules";
import { Card, Pill, Table } from "@/components/ui";
import { api } from "@/lib/client";

export interface Account {
  id: string;
  username: string;
  name: string;
  email: string | null;
  role: string;
  roleLabel: string;
  siteIds: string[];
  allSites: boolean;
  sitesText: string;
  active: boolean;
  pending: boolean;
  mustChangePassword: boolean;
  createdText: string;
  lastLoginText: string;
}

type Option = { value: string; label: string };
type Editing = { mode: "new" } | { mode: "edit" | "reset" | "approve"; account: Account };

/**
 * A random temporary password that is easy to read out and meets the password rules:
 * an upper-case letter, lower-case letters, numbers and a special character (the dashes).
 */
export function temporaryPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz"; // no look-alikes (o/0, l/1/i)
  const digits = "23456789";
  const values = crypto.getRandomValues(new Uint32Array(12));
  const pick = (set: string, i: number) => set[values[i] % set.length];
  const group = (from: number) => [0, 1, 2, 3].map((i) => pick(letters, from + i)).join("");
  return `${pick(letters, 0).toUpperCase()}${group(0).slice(1)}-${group(4)}-${pick(digits, 8)}${pick(digits, 9)}${pick(letters, 10)}${pick(digits, 11)}`;
}

function SitePicker({ sites, value, onChange, allSites, onAllSites, disabled }: { sites: Option[]; value: string[]; onChange: (v: string[]) => void; allSites: boolean; onAllSites: (v: boolean) => void; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled}>
      <legend className="caps mb-1">Sites</legend>
      <label className="mb-1.5 flex items-start gap-2 rounded-md bg-ink-50 px-2.5 py-2">
        <input type="checkbox" className="check mt-0.5" checked={allSites} onChange={(e) => onAllSites(e.target.checked)} />
        <span>
          <span className="block text-[13px] font-semibold text-ink-800">All sites</span>
          <span className="text-[12px] text-ink-600">Including sites added later.</span>
        </span>
      </label>
      {!allSites && (
        <div className="grid max-h-44 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2">
          {sites.map((s) => (
            <label key={s.value} className="flex items-center gap-1.5 text-[13px]">
              <input
                type="checkbox"
                className="check"
                checked={value.includes(s.value)}
                onChange={(e) => onChange(e.target.checked ? [...value, s.value] : value.filter((x) => x !== s.value))}
              />
              {s.label}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

function TempPassword({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="caps mb-1 block">Temporary password</span>
      <span className="flex gap-2">
        <input type="text" name="temporary-password" className="input font-mono" required minLength={8} maxLength={200} autoComplete="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="btn btn-ghost" onClick={() => onChange(temporaryPassword())}>
          New
        </button>
      </span>
      <span className="mt-1 block text-[12px] text-ink-600">
        Write this down and give it to the person. They must replace it with their own at first sign-in. If you type your own, it must follow the rules below.
      </span>
      <span className="mt-2 block">
        <PasswordRules password={value} />
      </span>
    </label>
  );
}

function UserDialog({ editing, roles, sites, defaultSiteId, isSelf, onClose }: { editing: Editing; roles: Option[]; sites: Option[]; defaultSiteId: string; isSelf: boolean; onClose: () => void }) {
  const router = useRouter();
  const account = editing.mode === "new" ? null : editing.account;
  const [username, setUsername] = useState("");
  const [name, setName] = useState(account?.name ?? "");
  const [email, setEmail] = useState(account?.email ?? "");
  // A sign-up arrives as a Viewer; the administrator chooses the real role when approving.
  const [role, setRole] = useState(editing.mode === "new" || editing.mode === "approve" ? "" : (account?.role ?? ""));
  const [siteIds, setSiteIds] = useState<string[]>(account ? account.siteIds : [defaultSiteId]);
  const [allSites, setAllSites] = useState(account?.allSites ?? false);
  const [active, setActive] = useState(account?.active ?? true);
  const [password, setPassword] = useState(editing.mode === "new" || editing.mode === "reset" ? temporaryPassword() : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ text: string; password?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const roleOptions = account && !roles.some((r) => r.value === account.role) && editing.mode === "edit" ? [...roles, { value: account.role, label: account.roleLabel }] : roles;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (editing.mode === "new") {
        const clean = username.trim().toLowerCase();
        await api("/api/admin/users", { method: "POST", json: { username: clean, name, email: email || null, role, siteIds, allSites, password } });
        setDone({ text: `${name} can now sign in as ${clean} with this temporary password:`, password });
      } else if (editing.mode === "reset") {
        await api(`/api/admin/users/${editing.account.id}/password`, { method: "POST", json: { password } });
        setDone({ text: `${editing.account.name} is signed out everywhere. Give them this temporary password:`, password });
      } else if (editing.mode === "approve") {
        await api(`/api/admin/users/${editing.account.id}/approve`, { method: "POST", json: { role, siteIds, allSites } });
        setDone({ text: `${editing.account.name} can now sign in as ${editing.account.username} with the password they chose. Let them know.` });
      } else {
        const patch = isSelf ? { name, email: email || null, siteIds, allSites } : { name, email: email || null, role, siteIds, allSites, active };
        await api(`/api/admin/users/${editing.account.id}`, { method: "PATCH", json: patch });
        router.refresh();
        onClose();
        return;
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
    setBusy(false);
  };

  const title = editing.mode === "new" ? "Add User" : editing.mode === "reset" ? "Reset Password" : editing.mode === "approve" ? "Approve Sign-up" : "Edit User";

  if (done) {
    return (
      <Modal title={title} onClose={onClose}>
        <p className="text-[14px] text-ink-800">{done.text}</p>
        {done.password && (
          <div className="mt-3 flex items-center gap-2">
            <code className="flex-1 rounded-md bg-ink-50 px-3 py-2 font-mono text-[16px] text-ink-900">{done.password}</code>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={async () => {
                await navigator.clipboard?.writeText(done.password!).catch(() => undefined);
                setCopied(true);
              }}
            >
              {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        )}
        {done.password && <p className="mt-2 text-[12px] text-ink-600">It is not shown again. They choose their own password when they sign in.</p>}
        <div className="mt-4 flex justify-end">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form className="space-y-3" onSubmit={save}>
        {editing.mode === "reset" && (
          <p className="text-[13px] text-ink-800">
            Resetting signs <strong>{editing.account.name}</strong> out everywhere. They must choose their own password when they next sign in.
          </p>
        )}
        {editing.mode === "approve" && (
          <div className="rounded-md bg-ink-50 px-3 py-2 text-[13px] text-ink-800">
            <p>
              <strong>{editing.account.name}</strong> ({editing.account.username}
              {editing.account.email ? `, ${editing.account.email}` : ""}) asked for an account on {editing.account.createdText}.
            </p>
            <p className="mt-1 text-ink-600">Choose what they may do and where. Approve only people you recognise.</p>
          </div>
        )}
        {editing.mode === "new" && (
          <label className="block">
            <span className="caps mb-1 block">
              Username<span className="text-danger"> *</span>
            </span>
            <input
              type="text"
              name="username"
              className="input"
              required
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={40}
              placeholder="for example jsmith"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ""))}
            />
            <span className="mt-1 block text-[12px] text-ink-600">What they type to sign in. Lower-case letters and numbers; it cannot be changed later.</span>
          </label>
        )}
        {(editing.mode === "new" || editing.mode === "edit") && (
          <>
            <label className="block">
              <span className="caps mb-1 block">
                Full name<span className="text-danger"> *</span>
              </span>
              <input type="text" name="name" className="input" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
              <span className="mt-1 block text-[12px] text-ink-600">Recorded against everything this person does, and on electronic signatures.</span>
            </label>
            <label className="block">
              <span className="caps mb-1 block">Email</span>
              <input type="email" name="email" className="input" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
          </>
        )}
        {editing.mode !== "reset" && (
          <>
            <label className="block">
              <span className="caps mb-1 block">
                Role<span className="text-danger"> *</span>
              </span>
              <select name="role" className="input" required value={role} onChange={(e) => setRole(e.target.value)} disabled={isSelf}>
                {!role && <option value="">Choose...</option>}
                {roleOptions.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              {isSelf && <span className="mt-1 block text-[12px] text-ink-600">You cannot change your own role.</span>}
            </label>
            <SitePicker sites={sites} value={siteIds} onChange={setSiteIds} allSites={allSites} onAllSites={setAllSites} />
          </>
        )}
        {(editing.mode === "new" || editing.mode === "reset") && <TempPassword value={password} onChange={setPassword} />}
        {editing.mode === "edit" && !isSelf && (
          <label className="flex items-start gap-3 rounded-md bg-ink-50 p-3">
            <input type="checkbox" className="check mt-0.5" checked={active} onChange={(e) => setActive(e.target.checked)} />
            <span>
              <span className="block text-[13px] font-semibold text-ink-900">Active</span>
              <span className="text-[12px] text-ink-600">Untick when someone leaves. They are signed out at once and can no longer sign in. Their history stays.</span>
            </span>
          </label>
        )}
        {error && (
          <p role="alert" className="flex items-center gap-2 rounded-md bg-[#f7e1de] px-3 py-2 text-[13px] font-semibold text-danger">
            <AlertCircle size={16} aria-hidden />
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || (editing.mode !== "reset" && !role)}>
            {busy ? "Saving..." : editing.mode === "reset" ? "Reset password" : editing.mode === "approve" ? "Approve" : editing.mode === "new" ? "Create user" : "Save user"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Admin › Users: who can sign in, their role and sites, sign-up approvals and password resets. */
export function UsersAdmin({ accounts, roles, sites, meId, defaultSiteId }: { accounts: Account[]; roles: Option[]; sites: Option[]; meId: string; defaultSiteId: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const waiting = accounts.filter((a) => a.pending);
  const approved = accounts.filter((a) => !a.pending);

  const reject = async (account: Account) => {
    if (!window.confirm(`Reject the sign-up from ${account.name} (${account.username})? This removes it.`)) return;
    setBusyId(account.id);
    setError(null);
    try {
      await api(`/api/admin/users/${account.id}`, { method: "DELETE" });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reject the sign-up");
    }
    setBusyId(null);
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-[13px] text-ink-600">
          Everyone signs in with their own username and password. People can ask for an account on the sign-in screen, which you approve here, or you can
          add someone yourself with a temporary password.
        </p>
        <button type="button" className="btn btn-primary" onClick={() => setEditing({ mode: "new" })}>
          <Plus size={16} aria-hidden />
          Add user
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-3 flex items-center gap-2 rounded-md bg-[#f7e1de] px-4 py-3 text-[13px] font-semibold text-danger">
          <AlertCircle size={16} aria-hidden />
          {error}
        </div>
      )}

      {waiting.length > 0 && (
        <section className="mb-3 overflow-hidden rounded-lg border border-warn/60 bg-warn/10" aria-label="Waiting for approval">
          <header className="px-4 py-3">
            <h2 className="font-display text-base font-bold text-ink-900">Waiting for Approval ({waiting.length})</h2>
            <p className="text-[12px] text-ink-800">These people asked for an account. Approve only people you recognise; they cannot sign in until you do.</p>
          </header>
          <ul className="border-t border-warn/40 bg-white">
            {waiting.map((account) => (
              <li key={account.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-ink-100 px-4 py-3 first:border-t-0">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink-900">{account.name}</p>
                  <p className="text-[12px] text-ink-600">
                    Username <strong className="text-ink-800">{account.username}</strong>
                    {account.email ? ` · ${account.email}` : ""} · {account.sitesText} · asked {account.createdText}
                  </p>
                </div>
                <button type="button" className="btn btn-ghost" disabled={busyId === account.id} onClick={() => reject(account)}>
                  <Trash2 size={15} aria-hidden />
                  Reject
                </button>
                <button type="button" className="btn btn-primary" disabled={busyId === account.id} onClick={() => setEditing({ mode: "approve", account })}>
                  <UserCheck size={16} aria-hidden />
                  Approve
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Card pad={false}>
        <Table head={["Name", "Username", "Role", "Sites", "Last sign-in", "Status", ""]}>
          {approved.map((a) => (
            <tr key={a.id} className={a.active ? "" : "opacity-60"}>
              <td>
                <span className="font-semibold text-ink-900">{a.name}</span>
                {a.id === meId && <span className="ml-1.5 text-[12px] text-ink-600">(you)</span>}
                {a.email && <div className="text-[11px] text-ink-600">{a.email}</div>}
              </td>
              <td className="mono">{a.username}</td>
              <td>{a.roleLabel}</td>
              <td className="text-[12px]">{a.sitesText}</td>
              <td className="whitespace-nowrap text-[12px]">{a.lastLoginText}</td>
              <td>{!a.active ? <Pill value="DISABLED" tone="muted" /> : a.mustChangePassword ? <Pill value="TEMPORARY PASSWORD" tone="warn" /> : <Pill value="ACTIVE" tone="ok" />}</td>
              <td className="whitespace-nowrap text-right">
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Edit ${a.name}`} title="Edit" onClick={() => setEditing({ mode: "edit", account: a })}>
                  <Pencil size={15} aria-hidden />
                </button>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Reset password for ${a.name}`} title="Reset password" onClick={() => setEditing({ mode: "reset", account: a })}>
                  <KeyRound size={15} aria-hidden />
                </button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {editing && (
        <UserDialog
          key={editing.mode === "new" ? "new" : `${editing.mode}-${editing.account.id}`}
          editing={editing}
          roles={roles}
          sites={sites}
          defaultSiteId={defaultSiteId}
          isSelf={editing.mode === "edit" && editing.account.id === meId}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
