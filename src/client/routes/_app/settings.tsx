import { createFileRoute } from "@tanstack/react-router"
import { PagePlaceholder } from "@/components/layout/page-placeholder"
import { m } from "@/paraglide/messages.js"

export const Route = createFileRoute("/_app/settings")({
  staticData: { title: m.page_settings_title },
  component: () => <PagePlaceholder title={m.page_settings_title()} />,
})
