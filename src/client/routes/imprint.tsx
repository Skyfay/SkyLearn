import { createFileRoute, redirect } from "@tanstack/react-router"
import { LegalPageView } from "@/components/legal/legal-page"
import { instance } from "@/lib/instance"

// The instance's imprint page; an instance that keeps it elsewhere (IMPRINT_URL) sends visitors there.
export const Route = createFileRoute("/imprint")({
  beforeLoad: () => {
    if (instance.imprintUrl) throw redirect({ href: instance.imprintUrl })
  },
  component: () => <LegalPageView kind="imprint" />,
})
