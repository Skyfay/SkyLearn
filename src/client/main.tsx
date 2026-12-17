import "./styles.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider } from "@tanstack/react-router"
import { TooltipProvider } from "@/components/ui/tooltip"
import { redirectToChosenLocale } from "@/lib/locale"
import { registerServiceWorker } from "@/lib/push"
import { reloadOnStaleBuild } from "@/lib/stale-build"
import { getLocale } from "@/paraglide/runtime.js"
import { createAppRouter } from "./router"

document.documentElement.lang = getLocale()
registerServiceWorker()
reloadOnStaleBuild()

// The chosen language may live under another address (/de/...): go there before rendering.
const moving = redirectToChosenLocale()

const queryClient = new QueryClient()
const router = createAppRouter(queryClient)

if (!moving) createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
)
