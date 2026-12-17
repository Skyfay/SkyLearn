import { createFileRoute, redirect } from "@tanstack/react-router"
import { LegalPageView } from "@/components/legal/legal-page"
import { instance } from "@/lib/instance"

// The instance's privacy page; an instance that keeps it elsewhere (PRIVACY_URL) sends visitors there.
export const Route = createFileRoute("/privacy")({
  beforeLoad: () => {
    if (instance.privacyUrl) throw redirect({ href: instance.privacyUrl })
  },
  component: () => <LegalPageView kind="privacy" />,
})
