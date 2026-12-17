import Markdown, { type Components } from "react-markdown"

// Markdown of the legal pages, written by the instance's admins. react-markdown renders no raw HTML
// and drops unsafe link targets; the elements get the app's type scale.

const components: Components = {
  h1: ({ children }) => <h1 className="mt-2 mb-4 text-[28px] leading-tight font-semibold tracking-[-0.03em]">{children}</h1>,
  h2: ({ children }) => <h2 className="mt-8 mb-3 text-xl font-semibold tracking-[-0.02em]">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-6 mb-2 text-base font-semibold">{children}</h3>,
  p: ({ children }) => <p className="mb-4 leading-relaxed text-foreground/90">{children}</p>,
  ul: ({ children }) => <ul className="mb-4 flex list-disc flex-col gap-1.5 pl-5 leading-relaxed">{children}</ul>,
  ol: ({ children }) => <ol className="mb-4 flex list-decimal flex-col gap-1.5 pl-5 leading-relaxed">{children}</ol>,
  a: ({ href, children }) => (
    <a href={href} className="text-brand-text underline underline-offset-2 hover:no-underline" rel="noreferrer">
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  hr: () => <hr className="my-8 border-border" />,
  blockquote: ({ children }) => <blockquote className="mb-4 border-l-2 border-brand-line pl-4 text-muted-foreground">{children}</blockquote>,
  code: ({ children }) => <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">{children}</code>,
  img: () => null,
}

export function LegalMarkdown({ children }: { children: string }) {
  return (
    <div className="text-[15px]">
      <Markdown components={components} skipHtml>
        {children}
      </Markdown>
    </div>
  )
}
