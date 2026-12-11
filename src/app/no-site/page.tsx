import Link from "next/link";

export default function NoSite() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="card max-w-md p-6 text-center">
        <h1 className="font-display text-lg font-bold">No site assigned</h1>
        <p className="mt-2 text-[13px] text-ink-600">Your account is not linked to any site yet. Ask an administrator to add you to your site.</p>
        <Link className="btn btn-ghost mt-4" href="/login">
          Back to sign in
        </Link>
      </div>
    </div>
  );
}
