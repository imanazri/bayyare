import { ContactRole } from "@shared/domain";
import { type ContactDto, createContactInput } from "@shared/schemas/contact";
import { Button } from "@web/components/ui/Button";
import { CurrencySelect } from "@web/components/ui/CurrencySelect";
import { TextArea, TextField } from "@web/components/ui/Field";
import { errorMessage, issuesToFieldErrors } from "@web/components/ui/form-errors";
import { useState } from "react";
import { ROLE_LABEL } from "./contact-labels";
import { useSaveContact } from "./useContacts";

/** Create (no `contact`) or edit a contact. Calls `onSaved` with the server's copy. */
export function ContactForm({
  contact,
  defaultRole = "customer",
  onSaved,
}: {
  contact?: ContactDto;
  defaultRole?: ContactRole;
  onSaved: (contact: ContactDto) => void;
}) {
  const save = useSaveContact(contact?.id);
  const [name, setName] = useState(contact?.name ?? "");
  const [email, setEmail] = useState(contact?.email ?? "");
  const [country, setCountry] = useState(contact?.country ?? "");
  const [billingAddress, setBillingAddress] = useState(contact?.billingAddress ?? "");
  const [roles, setRoles] = useState<ContactRole>(contact?.roles ?? defaultRole);
  const [preferredCurrency, setPreferredCurrency] = useState(contact?.preferredCurrency ?? "");
  const [walletAddress, setWalletAddress] = useState(contact?.walletAddress ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const isSupplier = roles !== "customer";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = {
      name,
      email,
      country,
      billingAddress,
      roles,
      preferredCurrency,
      walletAddress,
    };
    const parsed = createContactInput.safeParse(input);
    if (!parsed.success) {
      setErrors(issuesToFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    save.mutate(input, { onSuccess: onSaved });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <TextField label="Name" value={name} onChange={setName} error={errors.name} required />
      <fieldset className="flex flex-col gap-1 text-sm">
        <legend className="mb-1 text-neutral-700">Role</legend>
        <div className="grid grid-cols-3 gap-2">
          {ContactRole.map((r) => (
            <label
              key={r}
              className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border px-2 text-center text-sm has-focus-visible:outline-2 has-focus-visible:outline-neutral-900 ${
                roles === r
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-300 bg-white"
              }`}
            >
              <input
                type="radio"
                name="contact-role"
                value={r}
                checked={roles === r}
                onChange={() => setRoles(r)}
                className="sr-only"
              />
              {r === "both" ? "Both" : ROLE_LABEL[r]}
            </label>
          ))}
        </div>
        {errors.roles && <p className="text-red-700 text-xs">{errors.roles}</p>}
      </fieldset>
      <TextField
        label="Email (optional)"
        type="email"
        value={email}
        onChange={setEmail}
        error={errors.email}
        autoComplete="off"
      />
      <TextField
        label="Country (optional)"
        value={country}
        onChange={(v) => setCountry(v.toUpperCase())}
        error={errors.country}
        hint="2-letter code, e.g. MY, DE, US"
        maxLength={2}
        autoComplete="off"
        inputClassName="uppercase"
      />
      <TextArea
        label="Billing address (optional)"
        value={billingAddress}
        onChange={setBillingAddress}
        error={errors.billingAddress}
      />
      <CurrencySelect
        label="Preferred currency (optional)"
        value={preferredCurrency}
        onChange={setPreferredCurrency}
        error={errors.preferredCurrency}
        allowEmpty
      />
      <TextField
        label={isSupplier ? "USDC wallet address (Solana)" : "Solana wallet address (optional)"}
        value={walletAddress}
        onChange={setWalletAddress}
        error={errors.walletAddress}
        hint={
          isSupplier
            ? "Needed to pay this supplier. Verify supplier wallet addresses out-of-band before paying."
            : "Optional. Verify wallet addresses out-of-band before paying."
        }
        autoComplete="off"
        spellCheck={false}
        inputClassName="font-mono"
      />
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? "Saving…" : contact ? "Save changes" : "Create contact"}
      </Button>
      {save.isError && (
        <p className="text-red-700 text-sm" role="alert">
          {errorMessage(save.error)}
        </p>
      )}
    </form>
  );
}
