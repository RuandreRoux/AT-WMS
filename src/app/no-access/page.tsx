import Link from "next/link";

export default function NoAccess() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="card max-w-md p-6 text-center">
        <h1 className="font-display text-lg font-bold">No access</h1>
        <p className="mt-2 text-[13px] text-ink-600">Your role does not include this screen. Ask your site manager if you need it.</p>
        <Link className="btn btn-primary mt-4" href="/">
          Go to the dashboard
        </Link>
      </div>
    </div>
  );
}
