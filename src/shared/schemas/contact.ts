import { ContactRole } from "@shared/domain";
import { z } from "zod";
import { currencyCode, optionalText, solanaAddress } from "./common";

const contactFields = {
  name: z.string().trim().min(1, "Enter a name").max(200),
  email: z
    .union([z.literal(""), z.email("Enter a valid email")])
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  country: z
    .union([
      z.literal(""),
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/, "Use a 2-letter country code"),
    ])
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  billingAddress: optionalText(1000),
  roles: z.enum(ContactRole, "Choose customer, supplier or both"),
  preferredCurrency: z
    .union([z.literal(""), currencyCode])
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  walletAddress: z
    .union([z.literal(""), solanaAddress])
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
};

export const createContactInput = z.object(contactFields);
export type CreateContactInput = z.input<typeof createContactInput>;

export const updateContactInput = z.object(contactFields).partial();
export type UpdateContactInput = z.input<typeof updateContactInput>;

export const listContactsQuery = z.object({
  /** customer → customer|both, supplier → supplier|both. */
  role: z.enum(["customer", "supplier"]).optional(),
});

export type ContactDto = {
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

export type ContactsResponse = { contacts: ContactDto[] };
