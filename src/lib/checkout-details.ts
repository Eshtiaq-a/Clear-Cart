export type DeliveryDetails = {
  name: string;
  phone: string;
  address: string;
};

export function normalizeBangladeshPhone(value: string): string | null {
  const compact = value.replace(/[\s-]/g, "");
  const match = compact.match(/^(?:\+880|880|0)?(1[3-9]\d{8})$/);
  if (!match) return null;
  return `0${match[1]}`;
}

export function validateDeliveryDetails(input: {
  name?: unknown;
  phone?: unknown;
  address?: unknown;
}): { ok: true; value: DeliveryDetails } | { ok: false; error: string } {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const address = typeof input.address === "string" ? input.address.trim() : "";
  const phone = typeof input.phone === "string" ? normalizeBangladeshPhone(input.phone) : null;

  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: "Enter the name of the person receiving the order." };
  }
  if (!phone) {
    return { ok: false, error: "Enter a valid Bangladesh mobile number, such as 017XXXXXXXX." };
  }
  if (address.length < 8 || address.length > 400) {
    return { ok: false, error: "Enter a delivery address with the area and house or road." };
  }
  return { ok: true, value: { name, phone, address } };
}
