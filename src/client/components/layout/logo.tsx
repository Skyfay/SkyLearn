import { instance } from "@/lib/instance"
import { cn } from "@/lib/utils"

/**
 * The instance's logo: its own (APP_LOGO_URL) or SkyLearn's gem under a graduation cap on an open
 * book (brand/logo.svg). The gem takes the accent colour (--logo tokens). The reduced mark without
 * the book (brand/mark.svg) is only the favicon.
 */
export function LogoMark({ className }: { className?: string }) {
  if (instance.logoUrl) {
    return <img src={instance.logoUrl} alt="" className={cn("size-[30px] flex-none rounded-[7px] object-contain", className)} />
  }
  return (
    <svg className={cn("size-[30px] flex-none", className)} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M5 43v17c9-3.5 18-2.5 27 3c9-5.5 18-6.5 27-3v-17z" className="fill-logo-deep" />
      <path d="M8 41c8-3.5 16-2.5 24 2.5v16c-8-5-16-6-24-2.5z" className="fill-logo-page" />
      <path d="M56 41c-8-3.5-16-2.5-24 2.5v16c8-5 16-6 24-2.5z" className="fill-logo-page-shade" />
      <path
        d="M12 46c5-1.6 10-1 15 1.6M12 51c5-1.6 10-1 15 1.6M37 47.6c5-2.6 10-3.2 15-1.6M37 52.6c5-2.6 10-3.2 15-1.6"
        fill="none"
        className="stroke-logo-line"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <MarkPaths />
    </svg>
  )
}

/**
 * The reduced mark, the gem under the graduation cap without the book (brand/mark.svg, the
 * favicon). An instance with its own logo shows that instead.
 */
export function CapMark({ className }: { className?: string }) {
  if (instance.logoUrl) {
    return <img src={instance.logoUrl} alt="" className={cn("size-[30px] flex-none rounded-[7px] object-contain", className)} />
  }
  return (
    <svg className={cn("size-[30px] flex-none", className)} viewBox="4 2 56 46" aria-hidden="true">
      <MarkPaths />
    </svg>
  )
}

function MarkPaths() {
  return (
    <>
      <path d="M22 21H42L49 28H15Z" className="fill-logo-light" />
      <path d="M15 28H49L32 45Z" className="fill-logo" />
      <path d="M24.5 28L32 45L39.5 28Z" className="fill-logo-deep" fillOpacity=".55" />
      <path d="M22 21L24.5 28H39.5L42 21Z" fill="white" fillOpacity=".35" />
      <path d="M19.35 10.89v4.64c0 3.53 5.75 6.07 12.65 6.07s12.65 -2.54 12.65 -6.07v-4.64z" className="fill-logo-cap" />
      <path d="M32 4.0464L55 9.57L32 15.09L9 9.57Z" className="fill-logo-cap-top" />
      <path d="M32 9.57L50.40 10.89v10.49" fill="none" className="stroke-logo" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="50.40" cy="21.93" r="2.2" className="fill-logo" />
      <path d="M56 27.6Q56.952 30.048 59.4 31Q56.952 31.952 56 34.4Q55.048 31.952 52.6 31Q55.048 30.048 56 27.6Z" className="fill-logo-light" />
      <path d="M8 24.6Q8.672 26.328 10.4 27Q8.672 27.672 8 29.4Q7.328 27.672 5.6 27Q7.328 26.328 8 24.6Z" className="fill-logo" />
    </>
  )
}
