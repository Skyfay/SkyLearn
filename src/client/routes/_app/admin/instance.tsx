import { useState, type ReactNode } from "react"
import { createFileRoute } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { BoxIcon, KeyRoundIcon, SendIcon, TagIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AdminHeading, AdminProblem, Chip } from "@/components/admin/common"
import { mailProviderLabel, statusItems, type StatusItem } from "@/components/admin/instance-status"
import { exerciseTitle } from "@/components/learn/labels"
import { adminInstanceQuery, sendTestMail, type InstanceStatus } from "@/lib/admin"
import type { ApiError } from "@/lib/api"
import { contentIndexQuery, localized } from "@/lib/content"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { ScrollArea } from "@/components/ui/scroll-area"

// The instance's setup (design canvas "Admin 3", tab Instance): registration, mail, sign-in methods
// and OpenID Connect providers, bot protection, push, content and version. All of it comes from the
// Worker's vars and secrets, so this page only shows it; secrets appear only as set or missing.
export const Route = createFileRoute("/_app/admin/instance")({
  staticData: { title: m.admin_nav_instance },
  component: InstancePage,
})

function InstancePage() {
  const status = useQuery(adminInstanceQuery)
  if (status.error) return <AdminProblem error={status.error as unknown as ApiError} />
  const data = status.data
  const items = data ? Object.fromEntries(statusItems(data).map((item) => [item.id, item])) : null
  return (
    <div className="flex flex-col gap-5">
      <AdminHeading title={m.admin_nav_instance()} lead={m.admin_instance_lead()} />
      {data && items && (
        <div className="grid items-stretch gap-4 lg:grid-cols-6">
          <StatusCard item={items.registration} className="lg:col-span-3" />
          <StatusCard item={items.mail} className="lg:col-span-3">
            {data.mail.from && <KeyValue name={m.admin_mail_sender()} value={data.mail.from} mono />}
            {data.mail.replyTo && <KeyValue name={m.admin_mail_reply_to()} value={data.mail.replyTo} mono />}
            {data.mail.provider !== "none" && !data.mail.error && <TestMail />}
          </StatusCard>
          <SignIn data={data} item={items.signin} />
          <StatusCard item={items.turnstile} className="lg:col-span-2" />
          <StatusCard item={items.push} className="lg:col-span-2" />
          <Version data={data} />
          <Content />
        </div>
      )}
    </div>
  )
}

function StatusCard({ item, children, className }: { item: StatusItem; children?: ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card", className)} data-testid={`admin-instance-${item.id}`}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-[9px] border bg-secondary text-muted-foreground">
          <item.icon className="size-4" />
        </span>
        <h2 className="flex-1 text-[15px] font-semibold">{item.label}</h2>
        <Chip tone={item.tone}>{item.value}</Chip>
      </div>
      <p className="text-[13px] leading-[1.5] break-words text-muted-foreground">{item.detail}</p>
      {children}
      <code className="mt-auto self-start rounded-lg bg-secondary px-2 py-1 font-mono text-[11.5px] break-all text-muted-foreground">{item.variable}</code>
    </section>
  )
}

function KeyValue({ name, value, mono }: { name: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[13px]">
      <span className="text-muted-foreground">{name}</span>
      <span className={mono ? "font-mono text-xs break-all" : ""}>{value}</span>
    </div>
  )
}

function TestMail() {
  const queryClient = useQueryClient()
  const [state, setState] = useState<{ kind: "idle" | "busy" } | { kind: "sent"; to: string } | { kind: "error"; text: string }>({ kind: "idle" })
  const send = async () => {
    setState({ kind: "busy" })
    const result = await sendTestMail()
    if ("to" in result) setState({ kind: "sent", to: result.to })
    else
      setState({
        kind: "error",
        text: result.code === "RATE_LIMITED" ? m.admin_test_mail_limit() : result.code === "MAIL_FAILED" ? m.admin_test_mail_failed({ reason: result.message ?? "" }) : m.admin_error(),
      })
    await queryClient.invalidateQueries({ queryKey: ["admin", "log"] })
  }
  return (
    <div className="flex flex-col gap-1.5">
      <Button variant="outline" className="h-10 self-start rounded-[10px] bg-transparent" disabled={state.kind === "busy"} onClick={() => void send()}>
        <SendIcon aria-hidden="true" />
        {m.admin_test_mail()}
      </Button>
      <span role="status" className={state.kind === "error" ? "text-[13px] break-words text-destructive" : "text-[13px] text-muted-foreground"}>
        {state.kind === "sent" ? m.admin_test_mail_sent({ address: state.to }) : state.kind === "error" ? state.text : ""}
      </span>
    </div>
  )
}

const OIDC_STATE: Record<"ok" | "secret_missing" | "invalid", { label: () => string; tone: "ok" | "bad" }> = {
  ok: { label: m.admin_oidc_ok, tone: "ok" },
  secret_missing: { label: m.admin_oidc_secret_missing, tone: "bad" },
  invalid: { label: m.admin_oidc_invalid, tone: "bad" },
}

function SignIn({ data, item }: { data: InstanceStatus; item: StatusItem }) {
  const providers = data.signIn.providers
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card lg:col-span-6" data-testid="admin-instance-signin">
      <div className="flex flex-wrap items-center gap-3 p-5 pb-3">
        <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-[9px] border bg-secondary text-muted-foreground">
          <KeyRoundIcon className="size-4" />
        </span>
        <h2 className="flex-1 text-[15px] font-semibold">{item.label}</h2>
        <Chip tone={item.tone}>{item.value}</Chip>
      </div>
      <p className="px-5 pb-3 text-[13px] text-muted-foreground">{item.detail}</p>
      {providers.length === 0 ? (
        <p className="border-t px-5 py-3 text-[13px] text-muted-foreground">{m.admin_oidc_none()}</p>
      ) : (
        <ScrollArea orientation="horizontal" className="border-t">
          <table className="w-full min-w-[480px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="border-b px-5 py-2.5 font-medium">{m.admin_oidc_col_provider()}</th>
                <th scope="col" className="border-b px-3 py-2.5 font-medium">{m.admin_oidc_col_id()}</th>
                <th scope="col" className="border-b px-3 py-2.5 text-right font-medium">{m.admin_oidc_col_linked()}</th>
                <th scope="col" className="border-b px-5 py-2.5 font-medium">{m.admin_oidc_col_state()}</th>
              </tr>
            </thead>
            <tbody>
              {providers.map((provider) => (
                <tr key={provider.id} className="[&:not(:last-child)>*]:border-b" data-testid={`admin-oidc-${provider.id}`}>
                  <th scope="row" className="px-5 py-2.5 text-left font-medium">{provider.name ?? "–"}</th>
                  <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">{provider.id}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-xs">{provider.linked}</td>
                  <td className="px-5 py-2.5">
                    <Chip tone={OIDC_STATE[provider.state].tone}>{OIDC_STATE[provider.state].label()}</Chip>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollArea>
      )}
      <code className="mx-5 my-4 self-start rounded-lg bg-secondary px-2 py-1 font-mono text-[11.5px] break-all text-muted-foreground">{item.variable}</code>
    </section>
  )
}

function Version({ data }: { data: InstanceStatus }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card lg:col-span-2" data-testid="admin-instance-version">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-[9px] border bg-secondary text-muted-foreground">
          <TagIcon className="size-4" />
        </span>
        <h2 className="flex-1 text-[15px] font-semibold">{m.admin_version()}</h2>
      </div>
      <KeyValue name={m.admin_version_app()} value={data.version.commit ? `${data.version.app} · ${data.version.commit}` : data.version.app} mono />
      <KeyValue name={m.admin_version_migration()} value={data.version.migration ?? "–"} mono />
      <KeyValue name={m.admin_version_url()} value={data.appUrl} mono />
      {data.admins.fallbackIds > 0 && <KeyValue name="ADMIN_USER_IDS" value={String(data.admins.fallbackIds)} mono />}
      <KeyValue name={m.admin_mail_provider_label()} value={mailProviderLabel(data.mail.provider)} />
    </section>
  )
}

function Content() {
  const index = useQuery(contentIndexQuery)
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card lg:col-span-6" data-testid="admin-content">
      <div className="flex flex-wrap items-center gap-3 p-5 pb-3">
        <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-[9px] border bg-secondary text-muted-foreground">
          <BoxIcon className="size-4" />
        </span>
        <h2 className="flex-1 text-[15px] font-semibold">{m.admin_content()}</h2>
        {index.data && <Chip>{m.admin_content_version({ version: index.data.version })}</Chip>}
      </div>
      <ScrollArea orientation="horizontal">
        <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="border-y px-5 py-2.5 font-medium">{m.admin_col_pack()}</th>
              <th scope="col" className="border-y px-3 py-2.5 font-medium">{m.admin_col_dataset()}</th>
              <th scope="col" className="border-y px-3 py-2.5 text-right font-medium">{m.admin_col_items()}</th>
              <th scope="col" className="border-y px-5 py-2.5 font-medium">{m.admin_col_exercises()}</th>
            </tr>
          </thead>
          <tbody>
            {index.data?.packs.map((pack) => (
              <tr key={pack.id} className="[&:not(:last-child)>*]:border-b">
                <th scope="row" className="px-5 py-2.5 text-left font-medium">
                  {localized(pack.title)}
                  <div className="font-mono text-[11px] font-normal text-muted-foreground">{pack.id}</div>
                </th>
                <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
                  {pack.dataset} v{index.data.datasets[pack.dataset]?.version}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-xs">{pack.itemCount}</td>
                <td className="px-5 py-2.5 text-xs text-muted-foreground">{pack.exercises.map((e) => exerciseTitle(e.id)).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
    </section>
  )
}
