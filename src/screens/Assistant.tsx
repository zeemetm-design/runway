import { useEffect, useMemo, useRef, useState } from 'react'
import type Anthropic from '@anthropic-ai/sdk'
import { useStore } from '../store'
import { navigate, previousRoute, routeTitle } from '../lib/router'
import { useProviders } from '../lib/hooks'
import { contextBlock, offlineAnswer, runAssistant } from '../lib/ai/assistant'
import { AI_MODELS } from '../lib/ai/models'
import { Markdown } from '../components/Markdown'
import { Banner, Button, Icon, cx } from '../components/ui'

type MessageParam = Anthropic.Beta.Messages.BetaMessageParam

interface Source {
  url: string
  title: string
}
interface Bubble {
  role: 'user' | 'assistant'
  text: string
  links: { path: string; label: string }[]
  tools: { id: string; label: string; status: 'running' | 'done' | 'error' }[]
  sources: Source[]
  note?: string
}

const SUGGESTIONS: Record<string, string[]> = {
  default: ['How does a Roth IRA work?', 'What should I do first: pay off debt or invest?', 'How is the stock market doing today?', 'Explain the 4% rule simply'],
  invest: ['What’s the difference between an ETF and a mutual fund?', 'How do I rebalance a portfolio?', 'What does an expense ratio cost me over time?', 'How did the S&P 500 do today?'],
  plan: ['How is my FI number calculated?', 'What is Coast FI?', 'Am I eligible for a Roth IRA?', 'How much emergency fund do I need?'],
  budget: ['How does the weekly split work?', 'Where do I add a new bill?', 'How do savings goals get funded?', 'Tips to lower my fixed expenses'],
}

const MAX_STORED = 80

/** Drop old turns so the saved chat stays small, cutting only at a plain user message. */
function trim(messages: MessageParam[]): MessageParam[] {
  if (messages.length <= MAX_STORED) return messages
  for (let i = messages.length - MAX_STORED; i < messages.length; i++) {
    const m = messages[i]
    if (m.role === 'user' && (typeof m.content === 'string' || !m.content.some((b) => b.type === 'tool_result'))) return messages.slice(i)
  }
  return messages.slice(-2)
}

/** Keep the saved conversation valid for the next request: it must end with a complete assistant turn. */
function sanitize(messages: MessageParam[]): MessageParam[] {
  const m = [...messages]
  for (;;) {
    const last = m[m.length - 1]
    if (!last) break
    let hasToolUse = false
    if (last.role === 'assistant' && typeof last.content !== 'string') {
      const blocks = last.content as unknown as { type: string; id?: string; tool_use_id?: string }[]
      const answered = new Set(blocks.filter((b) => b.tool_use_id).map((b) => b.tool_use_id))
      hasToolUse = blocks.some((b) => b.type === 'tool_use' || (b.type === 'server_tool_use' && !answered.has(b.id)))
    }
    const unanswered = last.role === 'user'
    if (!unanswered && !hasToolUse) break
    m.pop()
  }
  return m
}

function userText(m: MessageParam): string | null {
  if (typeof m.content === 'string') return m.content
  const blocks = (m.content ?? []) as unknown as { type: string; text?: string }[]
  if (blocks.some((b) => b.type === 'tool_result')) return null
  const visible = blocks.filter((b) => b.type === 'text' && typeof b.text === 'string' && !b.text.startsWith('<app_context>')).map((b) => b.text as string)
  return visible.join('\n') || null
}

/** Turn stored API messages into chat bubbles (tool rounds merge into one assistant bubble). */
function toBubbles(messages: MessageParam[]): Bubble[] {
  const out: Bubble[] = []
  for (const m of messages) {
    if (m.role === 'user') {
      const t = userText(m)
      if (t !== null) out.push({ role: 'user', text: t, links: [], tools: [], sources: [] })
      continue
    }
    let b = out[out.length - 1]
    if (!b || b.role !== 'assistant') {
      b = { role: 'assistant', text: '', links: [], tools: [], sources: [] }
      out.push(b)
    }
    if (typeof m.content === 'string') {
      b.text += m.content
      continue
    }
    for (const block of m.content as unknown as Anthropic.Beta.Messages.BetaContentBlock[]) {
      if (block.type === 'text') {
        b.text += (b.text && !b.text.endsWith('\n') ? '\n\n' : '') + block.text
        for (const c of block.citations ?? []) if (c.type === 'web_search_result_location' && !b.sources.some((s) => s.url === c.url)) b.sources.push({ url: c.url, title: c.title ?? c.url })
      } else if (block.type === 'tool_use') {
        if (block.name === 'open_screen') {
          const inp = block.input as { path?: string; label?: string }
          if (inp?.path && !b.links.some((l) => l.path === inp.path)) b.links.push({ path: inp.path, label: inp.label || routeTitle(inp.path) })
        } else b.tools.push({ id: block.id, label: toolChip(block.name), status: 'done' })
      } else if (block.type === 'server_tool_use') {
        b.tools.push({ id: block.id, label: 'Searched the web', status: 'done' })
      }
    }
  }
  return out
}

function toolChip(name: string) {
  return (
    {
      get_quotes: 'Checked quotes',
      get_market_news: 'Read headlines',
      get_company_news: 'Read company news',
      get_crypto_prices: 'Checked crypto prices',
      get_market_status: 'Checked market hours',
      search_library: 'Searched library',
      get_ira_rules: 'Looked up IRS limits',
      get_app_snapshot: 'Read your numbers',
    } as Record<string, string>
  )[name] ?? name
}

export function Assistant() {
  const { data, update } = useStore()
  const ai = data.settings.ai
  const { finnhub, coins } = useProviders()
  const hasKey = !!ai.anthropicKey
  const [from] = useState(() => {
    const p = previousRoute()
    return p && !p.startsWith('/assistant') ? p : null
  })
  const stored = (data.chat?.messages ?? []) as MessageParam[]
  const [history, setHistory] = useState<MessageParam[]>(stored)
  const [streaming, setStreaming] = useState('')
  const [liveTools, setLiveTools] = useState<Bubble['tools']>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [offline, setOffline] = useState<Bubble[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const bubbles = useMemo(() => (hasKey ? toBubbles(history) : offline), [hasKey, history, offline])
  const section = from?.split('/')[1] ?? ''
  const suggestions = SUGGESTIONS[section] ?? SUGGESTIONS.default

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [bubbles.length, streaming, liveTools.length])
  useEffect(() => () => abortRef.current?.abort(), [])

  function save(messages: MessageParam[]) {
    const t = trim(messages)
    update((d) => ({ ...d, chat: t.length ? { messages: t, updatedAt: Date.now() } : null }))
  }

  async function send(text: string) {
    const q = text.trim().slice(0, 4000)
    if (!q || busy) return
    setInput('')
    setError(null)
    setNotice(null)
    if (!hasKey) {
      const a = offlineAnswer(q)
      setOffline((o) => [...o, { role: 'user', text: q, links: [], tools: [], sources: [] }, { role: 'assistant', text: a.text, links: a.links, tools: [], sources: [], note: 'Offline guide' }])
      return
    }
    const userMsg: MessageParam = { role: 'user', content: [{ type: 'text', text: contextBlock(from) }, { type: 'text', text: q }] }
    const base = [...history, userMsg]
    setHistory(base)
    setBusy(true)
    setStreaming('')
    setLiveTools([])
    const ctrl = new AbortController()
    abortRef.current = ctrl
    const res = await runAssistant({
      apiKey: ai.anthropicKey,
      model: ai.model,
      webSearch: ai.webSearch,
      shareAppData: ai.shareAppData,
      history: base,
      ctx: { data, finnhub, coins },
      signal: ctrl.signal,
      events: {
        onText: (d) => setStreaming((s) => s + d),
        onTool: (t) => setLiveTools((list) => (list.some((x) => x.id === t.id) ? list.map((x) => (x.id === t.id ? { ...x, status: t.status } : x)) : [...list, { id: t.id, label: t.label, status: t.status }])),
        onHistory: (m) => {
          setHistory(m)
          setStreaming('')
        },
      },
    })
    abortRef.current = null
    setBusy(false)
    setStreaming('')
    setLiveTools([])
    let final = res.messages
    if (res.stop === 'error' || res.stop === 'aborted') {
      if (res.stop === 'error') {
        setError(res.error ?? 'Something went wrong.')
        setInput(q)
      } else setNotice('Stopped.')
    } else if (res.stop === 'refusal') setNotice('The assistant declined to answer that. Try rephrasing, or ask about a related topic.')
    else if (res.stop === 'max_tokens') setNotice('The answer hit its length limit. Ask “continue” for the rest.')
    else if (res.stop === 'limit') setNotice('Stopped after several tool steps. Ask again to continue.')
    final = sanitize(final)
    setHistory(final)
    save(final)
    inputRef.current?.focus()
  }

  function newChat() {
    abortRef.current?.abort()
    setHistory([])
    setOffline([])
    setError(null)
    setNotice(null)
    update((d) => ({ ...d, chat: null }))
  }

  const empty = bubbles.length === 0 && !busy

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col lg:min-h-[calc(100dvh-4rem)]">
      <header className="mb-4 flex items-start justify-between gap-3 pt-1">
        <div>
          <h1 className="flex items-center gap-2 text-[26px] font-semibold tracking-tight sm:text-3xl">
            Assistant
            <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold', hasKey ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300')}>{hasKey ? AI_MODELS.find((m) => m.value === ai.model)?.label.split(' (')[0] ?? ai.model : 'Offline guide'}</span>
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">{from ? `Asking from ${routeTitle(from)}` : 'App help, financial education and market info'}</p>
        </div>
        {bubbles.length > 0 && (
          <Button variant="outline" size="sm" onClick={newChat}>
            <Icon name="plus" className="size-4" /> New chat
          </Button>
        )}
      </header>

      {!hasKey && (
        <div className="mb-4">
          <Banner icon="info">
            <b>Offline guide.</b> Answers come from Runway’s built-in lessons and screens. For full conversations, live market answers and web search, add your own Anthropic API key in{' '}
            <button type="button" className="font-semibold underline" onClick={() => navigate('/settings')}>
              Settings
            </button>
            .
          </Banner>
        </div>
      )}

      <div className="flex-1 space-y-5" aria-live="polite">
        {empty && (
          <div className="py-6 text-center">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-600/20">
              <Icon name="sparkle" className="size-7" />
            </div>
            <h2 className="mt-4 text-lg font-semibold">How can I help?</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500">I explain money topics, find things in the app and look up market data. I don’t give personalised investment advice or make predictions.</p>
            <div className="mx-auto mt-6 grid max-w-xl gap-2 sm:grid-cols-2">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => void send(s)} className="tap rounded-xl border border-zinc-200 bg-white px-3.5 py-3 text-left text-sm font-medium hover:border-emerald-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-emerald-800">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {bubbles.map((b, i) => (
          <BubbleView key={i} b={b} />
        ))}

        {busy && (
          <BubbleView
            b={{ role: 'assistant', text: streaming, links: [], tools: liveTools, sources: [] }}
            pending
          />
        )}

        {error && (
          <Banner tone="error">
            {error}{' '}
            {/key|Settings/.test(error) && (
              <button type="button" className="font-semibold underline" onClick={() => navigate('/settings')}>
                Open Settings
              </button>
            )}
          </Banner>
        )}
        {notice && <p className="text-center text-sm text-zinc-500">{notice}</p>}
        <div ref={endRef} />
      </div>

      <form
        className="sticky bottom-[calc(env(safe-area-inset-bottom)+3rem)] z-10 mt-2 bg-linear-to-t from-zinc-50 from-80% to-transparent pb-5 pt-4 lg:bottom-0 lg:pb-4 dark:from-zinc-950"
        onSubmit={(e) => {
          e.preventDefault()
          void send(input)
        }}
      >
        <div className="flex items-end gap-2 rounded-2xl border border-zinc-200 bg-white/95 p-2 shadow-lg shadow-zinc-900/5 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            maxLength={4000}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send(input)
              }
            }}
            placeholder={hasKey ? 'Ask about money or the app…' : 'Search the guide…'}
            aria-label="Message"
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-base outline-none"
          />
          {busy ? (
            <Button type="button" variant="secondary" aria-label="Stop" onClick={() => abortRef.current?.abort()} className="!size-10 !min-h-10 !p-0">
              <Icon name="stop" className="size-4" />
            </Button>
          ) : (
            <Button type="submit" aria-label="Send" disabled={!input.trim()} className="!size-10 !min-h-10 !p-0">
              <Icon name="send" className="size-4" />
            </Button>
          )}
        </div>
        <p className="mt-1.5 text-center text-[11px] text-zinc-500">
          Educational, not financial advice. AI can make mistakes; check important details.{hasKey && ai.shareAppData ? ' Your Runway numbers may be shared with the AI when relevant.' : ''}
        </p>
      </form>
    </div>
  )
}

function BubbleView({ b, pending }: { b: Bubble; pending?: boolean }) {
  if (b.role === 'user')
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-emerald-600 px-4 py-2.5 text-[15px] text-white">{b.text}</div>
      </div>
    )
  return (
    <div className="flex gap-3">
      <div className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white">
        <Icon name="sparkle" className="size-4" />
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        {b.tools.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {b.tools.map((t) => (
              <span key={t.id} className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', t.status === 'error' ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300')}>
                {t.status === 'running' ? <span className="size-2 animate-pulse rounded-full bg-emerald-500" /> : <Icon name={t.status === 'error' ? 'alert' : 'check'} className="size-3" />}
                {t.label}
              </span>
            ))}
          </div>
        )}
        {b.text ? (
          <div className="text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200">
            <Markdown text={b.text} />
          </div>
        ) : pending ? (
          <div className="flex gap-1 py-2" aria-label="Thinking">
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-2 animate-bounce rounded-full bg-zinc-300 dark:bg-zinc-600" style={{ animationDelay: `${i * 0.15}s` }} />
            ))}
          </div>
        ) : null}
        {b.links.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {b.links.map((l) => (
              <Button key={l.path} variant="outline" size="sm" onClick={() => navigate(l.path)}>
                {l.label} <Icon name="chevron" className="size-4" />
              </Button>
            ))}
          </div>
        )}
        {b.sources.length > 0 && (
          <div className="mt-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800/50">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Sources</div>
            <ol className="list-decimal space-y-0.5 pl-5 text-sm">
              {b.sources.slice(0, 8).map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400">
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        )}
        {b.note && <div className="mt-2 text-[11px] font-medium uppercase tracking-wide text-zinc-500">{b.note}</div>}
      </div>
    </div>
  )
}
