import { Children, isValidElement, memo, type ReactElement, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CopyButton } from './CopyButton'

/**
 * Renders assistant replies as GitHub-flavoured Markdown (tables, nested lists, task lists, strikethrough, links).
 * Raw HTML in the text is NOT rendered, and only safe link protocols are kept.
 */
function build(codeExtra?: (code: string, lang: string) => ReactNode): Components {
  return {
    h1: ({ children }) => <h3 className="mb-1 mt-3 text-base font-semibold first:mt-0">{children}</h3>,
    h2: ({ children }) => <h3 className="mb-1 mt-3 text-[15px] font-semibold first:mt-0">{children}</h3>,
    h3: ({ children }) => <h4 className="mb-1 mt-2.5 text-sm font-semibold first:mt-0">{children}</h4>,
    h4: ({ children }) => <h4 className="mb-0.5 mt-2 text-sm font-semibold first:mt-0">{children}</h4>,
    h5: ({ children }) => <h5 className="mt-2 text-sm font-medium">{children}</h5>,
    h6: ({ children }) => <h6 className="mt-2 text-sm font-medium text-muted">{children}</h6>,
    p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
    strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
    em: ({ children }) => <em className="italic">{children}</em>,
    del: ({ children }) => <del className="text-muted">{children}</del>,
    a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 hover:opacity-80">{children}</a>,
    ul: ({ children, className }) => <ul className={className?.includes('contains-task-list') ? 'my-1.5 space-y-0.5' : 'my-1.5 ml-5 list-disc space-y-0.5 marker:text-muted'}>{children}</ul>,
    ol: ({ children }) => <ol className="my-1.5 ml-5 list-decimal space-y-0.5 marker:text-muted">{children}</ol>,
    li: ({ children, className }) => <li className={className?.includes('task-list-item') ? 'flex items-start gap-1.5' : 'pl-0.5 [&>ol]:my-0.5 [&>p]:my-0.5 [&>ul]:my-0.5'}>{children}</li>,
    input: ({ checked }) => <input type="checkbox" checked={checked} disabled readOnly className="mt-1.5 accent-[rgb(var(--primary))]" />,
    blockquote: ({ children }) => <blockquote className="my-2 border-l-2 border-primary/50 pl-3 text-muted [&>p]:my-1">{children}</blockquote>,
    hr: () => <hr className="my-3 border-border" />,
    table: ({ children }) => <div className="my-2 overflow-x-auto rounded-lg border border-border"><table className="w-full border-collapse text-xs">{children}</table></div>,
    thead: ({ children }) => <thead className="bg-elevated">{children}</thead>,
    th: ({ children, style }) => <th style={style} className="border-b border-border px-2.5 py-1.5 text-left font-semibold">{children}</th>,
    td: ({ children, style }) => <td style={style} className="border-b border-border/60 px-2.5 py-1.5 align-top">{children}</td>,
    // Inline code (block code is handled by `pre`, which never renders this element)
    code: ({ children }) => <code className="break-words rounded bg-elevated px-1 py-px font-mono text-[11.5px]">{children}</code>,
    pre: ({ children }) => {
      const child = Children.toArray(children).find(isValidElement) as ReactElement<{ className?: string; children?: ReactNode }> | undefined
      const code = String(child?.props.children ?? '').replace(/\n$/, '')
      const lang = /language-([\w-]+)/.exec(child?.props.className ?? '')?.[1] ?? ''
      return (
        <div className="my-2 overflow-hidden rounded-lg border border-border bg-bg">
          <div className="flex items-center justify-between border-b border-border bg-surface px-2 py-0.5">
            <span className="font-mono text-2xs text-muted">{lang || 'text'}</span>
            <div className="flex items-center gap-1">{codeExtra?.(code, lang)}<CopyButton text={code} label="Copy code" toast="Code copied" className="h-5 w-5" /></div>
          </div>
          <pre className="overflow-x-auto p-2.5 font-mono text-xs leading-[18px]"><code>{code}</code></pre>
        </div>
      )
    },
  }
}

export const Markdown = memo(function Markdown({ text, codeExtra }: { text: string; codeExtra?: (code: string, lang: string) => ReactNode }) {
  return (
    <div className="break-words text-sm leading-6">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={build(codeExtra)}>{text}</ReactMarkdown>
    </div>
  )
})
