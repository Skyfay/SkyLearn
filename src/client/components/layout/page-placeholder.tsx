import { m } from "@/paraglide/messages.js"

// Empty page of the skeleton: heading plus a dotted card, replaced as each feature is built.
export function PagePlaceholder({ title }: { title: string }) {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{title}</h1>
      <section className="relative overflow-hidden rounded-2xl border bg-card p-6 shadow-card">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[16px_16px]"
        />
        <p className="relative text-sm text-muted-foreground">{m.page_placeholder()}</p>
      </section>
    </div>
  )
}
