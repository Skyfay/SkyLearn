import { instance } from "@/lib/instance"
import { cn } from "@/lib/utils"

/**
 * The instance's mark: its own logo (APP_LOGO_URL) or SkyLearn's gem under a graduation cap, the
 * reduced logo for small sizes (brand/mark.svg). The gem takes the accent colour (--logo tokens).
 */
export function LogoMark({ className }: { className?: string }) {
  if (instance.logoUrl) {
    return <img src={instance.logoUrl} alt="" className={cn("size-[30px] flex-none rounded-[7px] object-contain", className)} />
  }
  return (
    <svg className={cn("size-[30px] flex-none", className)} viewBox="0 0 64 64" aria-hidden="true">
      <g transform="translate(32 1) scale(1.36) translate(-32 -4)">
        <path d="M22 21H42L49 28H15Z" className="fill-logo-light" />
        <path d="M15 28H49L32 45Z" className="fill-logo" />
        <path d="M24.5 28L32 45L39.5 28Z" className="fill-logo-deep" fillOpacity=".55" />
        <path d="M19.35 10.89v4.64c0 3.53 5.75 6.07 12.65 6.07s12.65 -2.54 12.65 -6.07v-4.64z" className="fill-logo-cap" />
        <path d="M32 4.0464L55 9.57L32 15.09L9 9.57Z" className="fill-logo-cap-top" />
        <path d="M32 9.57L50.40 10.89v10.49" fill="none" className="stroke-logo" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="50.40" cy="21.93" r="3" className="fill-logo" />
      </g>
    </svg>
  )
}
