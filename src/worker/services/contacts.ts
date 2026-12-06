// Contacts (customers and suppliers). Owner = the session user; other users' rows are "not found".
import type { ContactRole } from "@shared/domain";
import type { ContactDto, createContactInput, updateContactInput } from "@shared/schemas/contact";
import { isAddress } from "@solana/kit";
import type { z } from "zod";
import type { NhostClient } from "../adapters/nhost/client";
import {
  type ContactRecord,
  type ContactWrite,
  countContactInvoices,
  deleteContact,
  getContact,
  insertContact,
  listContacts,
  updateContact,
} from "../adapters/nhost/contacts";
import { AppError } from "../middleware/errors";
import { withDb } from "./db";
import { assertSupportedFiat, type MarketDeps } from "./market";

export type ContactDeps = { db: NhostClient; market: MarketDeps };

const notFound = () => new AppError(404, "not_found", "Contact not found");

export const toContactDto = (c: ContactRecord): ContactDto => ({ ...c });

async function validateWrite(deps: ContactDeps, values: ContactWrite) {
  if (values.walletAddress && !isAddress(values.walletAddress)) {
    throw new AppError(400, "invalid_request", "Enter a valid Solana wallet address");
  }
  if (values.preferredCurrency) await assertSupportedFiat(deps.market, values.preferredCurrency);
}

export async function listOwnContacts(
  deps: ContactDeps,
  userId: string,
  role?: "customer" | "supplier",
): Promise<ContactDto[]> {
  const roles: ContactRole[] = role ? [role, "both"] : ["customer", "supplier", "both"];
  return (await withDb(() => listContacts(deps.db, userId, roles))).map(toContactDto);
}

export async function getOwnContact(
  deps: ContactDeps,
  userId: string,
  id: string,
): Promise<ContactRecord> {
  const contact = await withDb(() => getContact(deps.db, userId, id));
  if (!contact) throw notFound();
  return contact;
}

export async function createOwnContact(
  deps: ContactDeps,
  userId: string,
  input: z.output<typeof createContactInput>,
): Promise<ContactDto> {
  await validateWrite(deps, input);
  return toContactDto(await withDb(() => insertContact(deps.db, userId, input)));
}

export async function updateOwnContact(
  deps: ContactDeps,
  userId: string,
  id: string,
  input: z.output<typeof updateContactInput>,
): Promise<ContactDto> {
  await validateWrite(deps, input);
  const updated = await withDb(() => updateContact(deps.db, userId, id, input));
  if (!updated) throw notFound();
  return toContactDto(updated);
}

export async function deleteOwnContact(
  deps: ContactDeps,
  userId: string,
  id: string,
): Promise<void> {
  const inUse = () =>
    new AppError(
      409,
      "contact_in_use",
      "This contact has invoices or bills, so it can't be deleted.",
    );
  if ((await withDb(() => countContactInvoices(deps.db, userId, id))) > 0) throw inUse();
  const deleted = await withDb(
    () => deleteContact(deps.db, userId, id),
    (codes) => (codes.some((c) => /foreign-key|constraint/.test(c)) ? inUse() : undefined),
  );
  if (!deleted) throw notFound();
}
