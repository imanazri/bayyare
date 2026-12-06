// app.contacts operations. Every operation takes the owner userId and filters by it.
import type { ContactRole } from "@shared/domain";
import type { NhostClient } from "./client";

export type ContactRecord = {
  id: string;
  name: string;
  email: string | null;
  country: string | null;
  billingAddress: string | null;
  roles: ContactRole;
  preferredCurrency: string | null;
  walletAddress: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ContactWrite = Partial<Omit<ContactRecord, "id" | "createdAt" | "updatedAt">>;

type ContactRow = {
  id: string;
  name: string;
  email: string | null;
  country: string | null;
  billing_address: string | null;
  roles: ContactRole;
  preferred_currency: string | null;
  wallet_address: string | null;
  created_at: string;
  updated_at: string;
};

export const CONTACT_FIELDS =
  "id name email country billing_address roles preferred_currency wallet_address created_at updated_at";

export const toContact = (r: ContactRow): ContactRecord => ({
  id: r.id,
  name: r.name,
  email: r.email,
  country: r.country,
  billingAddress: r.billing_address,
  roles: r.roles,
  preferredCurrency: r.preferred_currency,
  walletAddress: r.wallet_address,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

function toRow(w: ContactWrite): Record<string, unknown> {
  const map: Record<keyof ContactWrite, string> = {
    name: "name",
    email: "email",
    country: "country",
    billingAddress: "billing_address",
    roles: "roles",
    preferredCurrency: "preferred_currency",
    walletAddress: "wallet_address",
  };
  const row: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(map) as [keyof ContactWrite, string][]) {
    if (w[k] !== undefined) row[col] = w[k];
  }
  return row;
}

const LIST = `query ListContacts($userId: uuid!, $roles: [String!]!) {
  contacts(where: { user_id: { _eq: $userId }, roles: { _in: $roles } }, order_by: { name: asc }) { ${CONTACT_FIELDS} }
}`;
const GET = `query GetContact($userId: uuid!, $id: uuid!) {
  contacts(where: { id: { _eq: $id }, user_id: { _eq: $userId } }, limit: 1) { ${CONTACT_FIELDS} }
}`;
const INSERT = `mutation InsertContact($object: contacts_insert_input!) {
  insert_contacts_one(object: $object) { ${CONTACT_FIELDS} }
}`;
const UPDATE = `mutation UpdateContact($userId: uuid!, $id: uuid!, $set: contacts_set_input!) {
  update_contacts(where: { id: { _eq: $id }, user_id: { _eq: $userId } }, _set: $set) { returning { ${CONTACT_FIELDS} } }
}`;
const DELETE = `mutation DeleteContact($userId: uuid!, $id: uuid!) {
  delete_contacts(where: { id: { _eq: $id }, user_id: { _eq: $userId } }) { affected_rows }
}`;
const COUNT_INVOICES = `query CountContactInvoices($userId: uuid!, $id: uuid!) {
  invoices_aggregate(where: { contact_id: { _eq: $id }, user_id: { _eq: $userId } }) { aggregate { count } }
}`;

export async function listContacts(
  db: NhostClient,
  userId: string,
  roles: readonly ContactRole[],
): Promise<ContactRecord[]> {
  const data = await db.request<{ contacts: ContactRow[] }>(LIST, { userId, roles });
  return data.contacts.map(toContact);
}

export async function getContact(
  db: NhostClient,
  userId: string,
  id: string,
): Promise<ContactRecord | null> {
  const data = await db.request<{ contacts: ContactRow[] }>(GET, { userId, id });
  const row = data.contacts[0];
  return row ? toContact(row) : null;
}

export async function insertContact(
  db: NhostClient,
  userId: string,
  values: ContactWrite,
): Promise<ContactRecord> {
  const data = await db.request<{ insert_contacts_one: ContactRow }>(INSERT, {
    object: { ...toRow(values), user_id: userId },
  });
  return toContact(data.insert_contacts_one);
}

export async function updateContact(
  db: NhostClient,
  userId: string,
  id: string,
  values: ContactWrite,
): Promise<ContactRecord | null> {
  const data = await db.request<{ update_contacts: { returning: ContactRow[] } }>(UPDATE, {
    userId,
    id,
    set: toRow(values),
  });
  const row = data.update_contacts.returning[0];
  return row ? toContact(row) : null;
}

export async function deleteContact(db: NhostClient, userId: string, id: string): Promise<boolean> {
  const data = await db.request<{ delete_contacts: { affected_rows: number } }>(DELETE, {
    userId,
    id,
  });
  return data.delete_contacts.affected_rows > 0;
}

export async function countContactInvoices(
  db: NhostClient,
  userId: string,
  id: string,
): Promise<number> {
  const data = await db.request<{ invoices_aggregate: { aggregate: { count: number } } }>(
    COUNT_INVOICES,
    { userId, id },
  );
  return data.invoices_aggregate.aggregate.count;
}
