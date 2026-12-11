import Link from "next/link";
import { col } from "@/db/collections";
import { OPEN_PO_STATUSES } from "@/domain/purchase-orders";
import { Action } from "@/components/forms";
import { Card, fmt, PageHeader, Pill, Table } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { pageCtxWith } from "@/lib/page";

export const metadata = { title: "Inbound shipments" };

export default async function Shipments() {
  const ctx = await pageCtxWith("po.view");
  const c = col(ctx.db);
  const [shipments, openPos] = await Promise.all([
    c.inboundShipments.find({ siteId: ctx.site._id }).sort({ eta: 1 }).limit(200).toArray(),
    c.purchaseOrders.find({ siteId: ctx.site._id, status: { $in: OPEN_PO_STATUSES } }).sort({ poNumber: 1 }).toArray(),
  ]);
  const poIds = shipments.flatMap((s) => s.poIds);
  const pos = await c.purchaseOrders.find({ _id: { $in: poIds } }, { projection: { poNumber: 1, supplierName: 1 } }).toArray();
  const manage = can(ctx.user.role, "po.manage");
  return (
    <>
      <PageHeader
        crumbs={[{ href: "/orders", label: "Open orders" }]}
        title="Inbound shipments"
        subtitle="One container, flight or truck can carry several POs. Updating the shipment moves all of its POs along."
        actions={
          manage && (
            <Action
              label="New shipment"
              className="btn btn-primary"
              url="/api/inbound-shipments"
              submitLabel="Create"
              wide
              fields={[
                { name: "mode", label: "Mode", type: "select", required: true, options: ["SEA", "AIR", "ROAD", "RAIL"].map((m) => ({ value: m, label: m })), defaultValue: "SEA" },
                { name: "carrier", label: "Carrier / line", type: "text" },
                { name: "vessel", label: "Vessel / flight", type: "text" },
                { name: "containerNo", label: "Container number", type: "text", upper: true },
                { name: "billOfLading", label: "Bill of lading / AWB", type: "text", upper: true },
                { name: "etd", label: "ETD", type: "date" },
                { name: "eta", label: "ETA", type: "date" },
                { name: "poIds", label: "Purchase orders on this shipment", type: "multi", options: openPos.map((p) => ({ value: p._id.toHexString(), label: `${p.poNumber} (${p.supplierName})` })) },
              ]}
            />
          )
        }
      />
      <Card pad={false}>
        <Table head={["Shipment", "Mode", "Carrier / vessel", "Container", "B/L", "ETD", "ETA", "POs", "Status", ""]} empty="No inbound shipments">
          {shipments.map((s) => (
            <tr key={s._id.toHexString()} id={s.code}>
              <td className="mono font-semibold">{s.code}</td>
              <td>{s.mode}</td>
              <td>
                {s.carrier ?? "-"}
                <div className="text-[11px] text-ink-600">{s.vessel}</div>
              </td>
              <td className="mono">{s.containerNo ?? "-"}</td>
              <td className="mono">{s.billOfLading ?? "-"}</td>
              <td>{fmt.date(s.etd)}</td>
              <td>{fmt.date(s.eta)}</td>
              <td>
                {s.poIds.map((pid) => {
                  const p = pos.find((x) => x._id.equals(pid));
                  return p ? (
                    <Link key={pid.toHexString()} className="link mono mr-2 block" href={`/orders/${pid}`}>
                      {p.poNumber}
                    </Link>
                  ) : null;
                })}
              </td>
              <td>
                <Pill value={s.status} />
              </td>
              <td>
                {manage && s.status !== "ARRIVED" && (
                  <Action
                    label="Update"
                    className="btn btn-ghost btn-sm"
                    method="PATCH"
                    url={`/api/inbound-shipments/${s._id}`}
                    submitLabel="Save"
                    fields={[
                      { name: "status", label: "Status", type: "select", required: true, options: ["BOOKED", "IN_TRANSIT", "AT_PORT", "CUSTOMS", "ARRIVED"].map((m) => ({ value: m, label: m.replace("_", " ") })), defaultValue: s.status },
                      { name: "eta", label: "ETA", type: "date", defaultValue: s.eta ? s.eta.toISOString().slice(0, 10) : "" },
                      { name: "note", label: "Note", type: "text" },
                    ]}
                  />
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
