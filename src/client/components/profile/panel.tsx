import type { ReactNode } from "react"
import { useIsMobile } from "@/hooks/use-mobile"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

/** A dialog on wide screens and a sheet from the bottom on phones (design: map, share hint). */
export function Panel(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  className?: string
  testId?: string
}) {
  const mobile = useIsMobile()
  if (mobile) {
    return (
      <Sheet open={props.open} onOpenChange={props.onOpenChange}>
        <SheetContent side="bottom" className={cn("max-h-[92svh] gap-3 overflow-y-auto rounded-t-2xl px-4 pt-5 pb-6", props.className)} data-testid={props.testId}>
          <SheetTitle className="pr-8 text-base font-semibold">{props.title}</SheetTitle>
          {props.description && <SheetDescription className="-mt-1.5 text-[13px]">{props.description}</SheetDescription>}
          {props.children}
        </SheetContent>
      </Sheet>
    )
  }
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className={cn("gap-3 rounded-2xl p-6 sm:max-w-[620px]", props.className)} data-testid={props.testId}>
        <DialogTitle className="pr-8 text-lg font-semibold">{props.title}</DialogTitle>
        {props.description && <DialogDescription className="-mt-1.5 text-[13px]">{props.description}</DialogDescription>}
        {props.children}
      </DialogContent>
    </Dialog>
  )
}
