import { barcodeSvg, type LabelModel } from "@/domain/labels";

/** One 100 × 150 mm label. Barcodes are rendered on the server as SVG (bwip-js). */
export function LabelView({ m }: { m: LabelModel }) {
  const code128 = barcodeSvg(m.code, "code128", { height: 16, scale: 3 });
  const qr = barcodeSvg(m.code, "qrcode", { scale: 3 });
  return (
    <div className="label-page">
      {m.banner && <div className={`banner ${m.banner.tone}`}>{m.banner.text}</div>}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div style={{ fontSize: m.kind === "LOCATION" ? "30pt" : "17pt", fontWeight: 800, lineHeight: 1.1 }}>{m.title}</div>
          {m.subtitle && <div style={{ fontSize: m.kind === "LOCATION" ? "13pt" : "12pt", fontWeight: 700, marginTop: "1mm", fontFamily: "monospace" }}>{m.subtitle}</div>}
        </div>
        <div className="qr shrink-0" dangerouslySetInnerHTML={{ __html: qr }} />
      </div>
      <div className="bc mt-[2mm] mb-[1mm]" dangerouslySetInnerHTML={{ __html: code128 }} />
      <div style={{ textAlign: "center", fontFamily: "monospace", fontSize: "13pt", fontWeight: 700, marginBottom: "2mm" }}>{m.code}</div>
      <dl style={{ display: "grid", gridTemplateColumns: "30mm 1fr", rowGap: "0.6mm", columnGap: "2mm", fontSize: "9.5pt", lineHeight: 1.25 }}>
        {m.fields.map((f) => (
          <div key={f.label} style={{ display: "contents" }}>
            <dt style={{ color: "#333" }}>{f.label}</dt>
            <dd style={{ fontWeight: f.big ? 800 : 600, fontSize: f.big ? "12.5pt" : undefined, wordBreak: "break-word" }}>{f.value}</dd>
          </div>
        ))}
      </dl>
      <div style={{ flex: 1 }} />
      {m.dg && (
        <div style={{ border: "0.8mm solid #000", padding: "1.5mm 2mm", fontSize: "9.5pt", fontWeight: 700, marginBottom: "1.5mm", marginTop: "2mm" }}>
          DANGEROUS GOODS {m.dg.class ? `· Class ${m.dg.class}` : ""} {m.dg.un ? `· UN ${m.dg.un.replace(/^UN\s*/i, "")}` : ""} {m.dg.pg ? `· PG ${m.dg.pg}` : ""} · {m.dg.group}
        </div>
      )}
      {m.footer && <div style={{ fontSize: "8.5pt", color: "#333", borderTop: "0.3mm solid #000", paddingTop: "1mm" }}>{m.footer}</div>}
    </div>
  );
}
