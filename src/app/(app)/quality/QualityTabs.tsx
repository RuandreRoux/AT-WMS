import { Tabs } from "@/components/ui";

export function QualityTabs({ current, counts }: { current: string; counts?: Partial<Record<string, number>> }) {
  return (
    <Tabs
      current={current}
      tabs={[
        { href: "/quality", label: "Inspection queue", count: counts?.queue },
        { href: "/quality?tab=done", label: "Completed" },
        { href: "/quality/blocked", label: "Blocked scans", count: counts?.blocked },
        { href: "/quality/holds", label: "Holds", count: counts?.holds },
        { href: "/quality/samples", label: "Sampling logbook" },
        { href: "/quality/specs", label: "Specifications" },
      ]}
    />
  );
}
