import { Tabs } from "@/components/ui";

export function InventoryTabs({ current }: { current: string }) {
  return (
    <Tabs
      current={current}
      tabs={[
        { href: "/inventory", label: "Stock by item" },
        { href: "/inventory/lpns", label: "LPNs" },
        { href: "/inventory/lots", label: "Batches" },
        { href: "/inventory/locations", label: "Locations" },
        { href: "/inventory/counts", label: "Cycle counts" },
        { href: "/inventory/ledger", label: "Ledger" },
      ]}
    />
  );
}
