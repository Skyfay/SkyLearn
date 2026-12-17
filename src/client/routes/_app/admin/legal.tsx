import { createFileRoute } from "@tanstack/react-router"
import { AdminHeading } from "@/components/admin/common"
import { LegalEditor } from "@/components/admin/legal-editor"
import { m } from "@/paraglide/messages.js"

// The instance's privacy policy and imprint, written by its admins.
export const Route = createFileRoute("/_app/admin/legal")({
  staticData: { title: m.admin_nav_legal },
  component: LegalPage,
})

function LegalPage() {
  return (
    <div className="flex flex-col gap-5">
      <AdminHeading title={m.admin_legal_title()} lead={m.admin_legal_lead()} />
      <LegalEditor />
    </div>
  )
}
