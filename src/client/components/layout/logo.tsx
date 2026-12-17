import { instance } from "@/lib/instance"
import { cn } from "@/lib/utils"

/**
 * The instance's mark: its own logo (APP_LOGO_URL) or SkyLearn's globe under a graduation cap on
 * the accent tile (source in brand/).
 */
export function LogoMark({ className }: { className?: string }) {
  if (instance.logoUrl) {
    return <img src={instance.logoUrl} alt="" className={cn("size-[30px] flex-none rounded-[7px] object-contain", className)} />
  }
  return (
    <span
      className={cn(
        "inline-flex size-[30px] flex-none items-center justify-center rounded-[7px] bg-primary text-primary-foreground",
        className,
      )}
    >
      <svg className="size-full" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 41a14 14 0 1 0 28 0a14 14 0 1 0 -28 0Z" strokeWidth="4.5" />
        <path d="M18 41H46M32 27c-7.82 7.7 -7.82 20.3 0 28c7.82 -7.7 7.82 -20.3 0 -28" strokeWidth="3.7" />
        <path d="M32 8L53 15.5L32 23L11 15.5Z" fill="currentColor" strokeWidth="1.5" />
        <path d="M50 16.5v9" strokeWidth="3.5" />
      </svg>
    </span>
  )
}
