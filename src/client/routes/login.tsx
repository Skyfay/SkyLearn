import { createFileRoute, Link } from "@tanstack/react-router"
import { LogoMark } from "@/components/layout/logo"
import { m } from "@/paraglide/messages.js"

// Sign-in page. SkyAuth, passkey and email + password are wired up in the auth step.
export const Route = createFileRoute("/login")({
  component: Login,
})

function Login() {
  return (
    <main className="flex min-h-svh items-center justify-center p-5">
      <section className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border bg-card p-6 shadow-card">
        <Link to="/" className="inline-flex items-center gap-2.5 font-semibold tracking-tight">
          <LogoMark />
          {m.app_name()}
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">{m.login_title()}</h1>
        <p className="text-sm text-muted-foreground">{m.login_lead()}</p>
      </section>
    </main>
  )
}
