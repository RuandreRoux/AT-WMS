export const dynamic = "force-dynamic";

export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-ink-100 print:bg-white">{children}</div>;
}
