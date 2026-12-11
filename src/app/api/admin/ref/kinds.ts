export const REF_KINDS: Record<string, "suppliers" | "customers" | "containerTypes" | "reasonCodes"> = {
  suppliers: "suppliers",
  customers: "customers",
  containers: "containerTypes",
  reasons: "reasonCodes",
};

/** Forms send contact details flat (contactName, contactEmail, contactPhone); store them as one object. */
export function shape(b: Record<string, unknown>): Record<string, unknown> {
  const { contactName, contactEmail, contactPhone, ...rest } = b;
  if (contactName !== undefined || contactEmail !== undefined || contactPhone !== undefined) {
    rest.contact = { name: contactName || null, email: contactEmail || null, phone: contactPhone || null };
  }
  return rest;
}
