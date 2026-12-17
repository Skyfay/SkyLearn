import "./styles.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider } from "@tanstack/react-router"
import { TooltipProvider } from "@/components/ui/tooltip"
import { registerServiceWorker } from "@/lib/push"
import { reloadOnStaleBuild } from "@/lib/stale-build"
import { getLocale } from "@/paraglide/runtime.js"
import { createAppRouter } from "./router"

document.documentElement.lang = getLocale()
registerServiceWorker()
reloadOnStaleBuild()

const queryClient = new QueryClient()
const router = createAppRouter(queryClient)

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
)
