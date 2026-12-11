import { Tabs } from "@/components/ui";

export function AdminTabs({ current }: { current: string }) {
  return (
    <Tabs
      current={current}
      tabs={[
        { href: "/admin", label: "Overview" },
        { href: "/admin/sites", label: "Sites & settings" },
        { href: "/admin/locations", label: "Locations" },
        { href: "/admin/items", label: "Items" },
        { href: "/admin/suppliers", label: "Suppliers" },
        { href: "/admin/customers", label: "Customers" },
        { href: "/admin/containers", label: "Containers" },
        { href: "/admin/reasons", label: "Reason codes" },
        { href: "/admin/users", label: "Users" },
        { href: "/admin/import", label: "Import" },
      ]}
    />
  );
}
