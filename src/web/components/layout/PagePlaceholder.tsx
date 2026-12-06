/** Temporary scaffold screen. Delete once every feature page is real. */
export function PagePlaceholder({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h1 className="font-semibold text-2xl">{title}</h1>
      <p className="mt-2 text-neutral-600 text-sm">{children}</p>
    </section>
  );
}
