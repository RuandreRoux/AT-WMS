import { col } from "@/db/collections";
import { Action, InlineForm } from "@/components/forms";
import { Card, PageHeader, Pill, Table } from "@/components/ui";
import { DEFAULT_SETTINGS } from "@/domain/context";
import { pageCtxWith } from "@/lib/page";
import { AdminTabs } from "../AdminTabs";

export const metadata = { title: "Sites" };

export default async function Sites() {
  const ctx = await pageCtxWith("master.manage");
  const c = col(ctx.db);
  const [sites, settings] = await Promise.all([c.sites.find({}).sort({ code: 1 }).toArray(), c.settings.findOne({ siteId: ctx.site._id })]);
  const s = { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
  return (
    <>
      <PageHeader
        title="Sites & settings"
        actions={
          <Action
            label="New site"
            className="btn btn-primary"
            url="/api/admin/sites"
            fields={[
              { name: "code", label: "Site code (e.g. AU-DB)", type: "text", required: true, upper: true },
              { name: "shortCode", label: "Short code for numbers (e.g. AUDB)", type: "text", required: true, upper: true },
              { name: "name", label: "Name", type: "text", required: true },
              { name: "country", label: "Country", type: "text", required: true },
              { name: "region", label: "Region", type: "text" },
              { name: "timezone", label: "Time zone (IANA)", type: "text", required: true, placeholder: "Australia/Brisbane" },
              { name: "address", label: "Address", type: "textarea" },
              { name: "starterLayout", label: "Create a starter layout (dock, quarantine, racking, tanks, dispatch)", type: "checkbox", defaultValue: true },
            ]}
            submitLabel="Create site"
          />
        }
      />
      <AdminTabs current="/admin/sites" />
      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <Card title="Sites" pad={false}>
          <Table head={["Code", "Name", "Country", "Time zone", "Numbers", "Status", ""]}>
            {sites.map((x) => (
              <tr key={x._id.toHexString()}>
                <td className="mono">{x.code}</td>
                <td>
                  {x.name} {x.isPilot && <Pill value="PILOT" tone="info" />}
                </td>
                <td>{x.country}</td>
                <td className="text-[12px]">{x.timezone}</td>
                <td className="mono text-[12px]">{x.shortCode}</td>
                <td>
                  <Pill value={x.active ? "ACTIVE" : "INACTIVE"} tone={x.active ? "ok" : "muted"} />
                </td>
                <td>
                  <Action
                    label="Edit"
                    className="btn btn-sm btn-ghost"
                    method="PATCH"
                    url={`/api/admin/sites/${x._id}`}
                    fields={[
                      { name: "name", label: "Name", type: "text", required: true, defaultValue: x.name },
                      { name: "country", label: "Country", type: "text", required: true, defaultValue: x.country },
                      { name: "region", label: "Region", type: "text", defaultValue: x.region ?? "" },
                      { name: "timezone", label: "Time zone", type: "text", required: true, defaultValue: x.timezone },
                      { name: "address", label: "Address", type: "textarea", defaultValue: x.address ?? "" },
                      { name: "active", label: "Active", type: "checkbox", defaultValue: x.active },
                    ]}
                  />
                </td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title={`Settings for ${ctx.site.code}`}>
          <InlineForm
            url="/api/admin/settings"
            method="PUT"
            columns={1}
            success="Settings saved"
            fields={[
              { name: "overReceiptTolerancePct", label: "Over-receipt tolerance %", type: "number", step: "any", min: 0, defaultValue: s.overReceiptTolerancePct },
              { name: "separateReleaser", label: "Inspector cannot release their own inspection (four eyes)", type: "checkbox", defaultValue: s.separateReleaser },
              { name: "enforceQuarantineZone", label: "Unreleased stock may only be put away in quarantine areas", type: "checkbox", defaultValue: s.enforceQuarantineZone },
              { name: "allowLotSubstitution", label: "Pickers may substitute another released LPN of the same item", type: "checkbox", defaultValue: s.allowLotSubstitution },
              { name: "adjustmentApprovalPct", label: "Adjustments above this % need a site manager", type: "number", step: "any", min: 0, defaultValue: s.adjustmentApprovalPct },
              { name: "retentionYears", label: "Retention sample years", type: "number", min: 1, defaultValue: s.retentionYears },
              { name: "expiryWarningDays", label: "Expiry warning days", type: "number", min: 0, defaultValue: s.expiryWarningDays },
              { name: "consumeTolerancePct", label: "Recipe consumption tolerance %", type: "number", step: "any", min: 0, defaultValue: s.consumeTolerancePct },
            ]}
          />
        </Card>
      </div>
    </>
  );
}
