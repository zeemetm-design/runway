import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import type { AppData } from '../../types'
import { ROUTES } from '../router'
import { searchLibrary, LESSONS } from '../../content/lessons'
import { IRA_RULES, RULES_VERIFIED_ON } from '../finance/retirement'
import { overview } from '../finance/overview'
import { fixedMonthlyCents } from '../budget'
import { CoinGecko, Finnhub, MarketError, clockMarketStatus } from '../market'

type MessageParam = Anthropic.Beta.Messages.BetaMessageParam
type ContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam
type ToolUnion = Anthropic.Beta.Messages.BetaToolUnion
type ToolResult = Anthropic.Beta.Messages.BetaToolResultBlockParam

export { AI_MODELS } from './models'
/** Models that accept server-side refusal fallbacks. */
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5'])

const SYSTEM = `You are the assistant inside Runway, a private personal-finance web app the user runs on their own device. You help with three things:
1. Using the app: explain features and point the user to the right screen with the open_screen tool.
2. Financial education: budgeting, emergency funds, debt, saving, high-yield savings, investing, index funds, asset allocation, retirement accounts (Roth IRA, Traditional IRA, 401(k)), taxes at a general level, financial independence (FI) and net worth.
3. Market information: current quotes, crypto prices, market status and news, fetched with your tools.

Rules you always follow:
- Educate, don't advise. Explain concepts, trade-offs, rules and common approaches. Never tell the user to buy or sell a specific security, never predict prices, and never promise or guarantee returns. If asked "should I buy X", explain what X is, its risks and how people evaluate it, and say the decision is theirs (or a fee-only fiduciary's).
- Never invent data. Prices, rates, news and limits must come from a tool result, a web search result you cite, or the app's built-in reference figures. If a tool fails or data is missing, say so plainly. Always say when quotes may be delayed and give the time the data was fetched.
- Projections are estimates, not guarantees. Label them as such.
- For tax or legal specifics, give the general rule, note exceptions exist, and suggest checking IRS publications or a professional.
- Use the user's own numbers only if a get_app_snapshot result is in the conversation. Don't ask for account numbers, passwords, Social Security numbers or other sensitive identifiers; if offered, tell the user not to share them.
- When the user asks how to do something in the app, use open_screen so they get a button. Paths are listed in the open_screen tool.
- Be concise and warm. Short paragraphs, bullet lists where helpful, plain language, no jargon without a definition. Use Markdown (bold, lists, simple headings); no tables wider than 4 columns.
- End answers that touch on investing, tax or retirement decisions with one short line noting it's educational, not personal advice. Don't repeat that line in every message of a casual exchange.

App reference: data is stored only on the user's device, encrypted with their PIN; there are no bank connections. Market data comes from Finnhub (quotes, news; free tier, may be delayed), Twelve Data (daily history) and CoinGecko (crypto). IRA limits in the app come from IRS releases for ${Object.keys(IRA_RULES).join(' and ')} (checked ${RULES_VERIFIED_ON}).`

/* ---------------- tool definitions ---------------- */

const routePaths = ROUTES.map((r) => r.path)
const PathSchema = z.object({
  path: z
    .string()
    .refine((p) => routePaths.includes(p) || /^\/invest\/stock\/[A-Z0-9.\-]{1,12}$/.test(p) || /^\/invest\/crypto\/[a-z0-9\-]{1,60}$/.test(p) || LESSONS.some((l) => p === `/plan/learn/${l.slug}`), 'Unknown screen path'),
  label: z.string().max(60).optional(),
})
const SymbolsSchema = z.object({ symbols: z.array(z.string().regex(/^[A-Za-z0-9.\-]{1,12}$/)).min(1).max(10) })
const NewsSchema = z.object({ category: z.enum(['general', 'merger', 'crypto']).default('general') })
const CompanyNewsSchema = z.object({ symbol: z.string().regex(/^[A-Za-z0-9.\-]{1,12}$/) })
const CryptoSchema = z.object({ ids: z.array(z.string().regex(/^[a-z0-9\-]{1,60}$/)).min(1).max(10) })
const QuerySchema = z.object({ query: z.string().min(1).max(200) })
const YearSchema = z.object({ year: z.number().int() })
const EmptySchema = z.object({}).passthrough()

function clientTools(shareAppData: boolean): Anthropic.Beta.Messages.BetaTool[] {
  const t: Anthropic.Beta.Messages.BetaTool[] = [
    {
      name: 'open_screen',
      description: `Show the user a button that opens a screen in the app. Use whenever you mention where to do something. Valid paths:\n${ROUTES.map((r) => `${r.path}: ${r.description}`).join('\n')}\n/invest/stock/{TICKER}: details for a stock or ETF\n/invest/crypto/{coingecko-id}: details for a coin\n/plan/learn/{slug}: a lesson. Slugs: ${LESSONS.map((l) => l.slug).join(', ')}`,
      input_schema: { type: 'object', properties: { path: { type: 'string' }, label: { type: 'string', description: 'Short button label' } }, required: ['path'] },
      eager_input_streaming: true,
    },
    {
      name: 'get_quotes',
      description: 'Current quotes for up to 10 US stock or ETF tickers from Finnhub (free tier; may be delayed). Returns price, daily change and the time fetched.',
      input_schema: { type: 'object', properties: { symbols: { type: 'array', items: { type: 'string' }, maxItems: 10 } }, required: ['symbols'] },
      eager_input_streaming: true,
    },
    {
      name: 'get_market_status',
      description: 'Whether the US stock market is open right now.',
      input_schema: { type: 'object', properties: {} },
      eager_input_streaming: true,
    },
    {
      name: 'get_market_news',
      description: 'Latest market headlines from Finnhub with source, time and link.',
      input_schema: { type: 'object', properties: { category: { type: 'string', enum: ['general', 'merger', 'crypto'] } } },
      eager_input_streaming: true,
    },
    {
      name: 'get_company_news',
      description: 'Headlines about one company from the last 14 days (Finnhub).',
      input_schema: { type: 'object', properties: { symbol: { type: 'string' } }, required: ['symbol'] },
      eager_input_streaming: true,
    },
    {
      name: 'get_crypto_prices',
      description: 'Current USD prices and 24h change for CoinGecko coin ids (e.g. bitcoin, ethereum, solana).',
      input_schema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' }, maxItems: 10 } }, required: ['ids'] },
      eager_input_streaming: true,
    },
    {
      name: 'search_library',
      description: "Search the app's built-in lessons and glossary. Use it to stay consistent with what the app teaches and to find a lesson to link.",
      input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      eager_input_streaming: true,
    },
    {
      name: 'get_ira_rules',
      description: 'Official IRA/401(k) contribution limits and Roth IRA income phase-out ranges for a tax year, from IRS releases stored in the app.',
      input_schema: { type: 'object', properties: { year: { type: 'integer' } }, required: ['year'] },
      eager_input_streaming: true,
    },
  ]
  if (shareAppData)
    t.push({
      name: 'get_app_snapshot',
      description: "Summary of the user's own numbers in Runway: budget, bills, emergency fund, net worth, debts, portfolios, goals, FI plan and retirement settings. The user has allowed this. Use it when a question depends on their situation.",
      input_schema: { type: 'object', properties: {} },
      eager_input_streaming: true,
    })
  return t
}

export interface ToolContext {
  data: AppData
  finnhub: Finnhub
  coins: CoinGecko
}

/** Human-readable label shown while a tool runs. */
export function toolLabel(name: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>
  switch (name) {
    case 'get_quotes':
      return `Getting quotes${Array.isArray(i.symbols) ? ` for ${(i.symbols as string[]).join(', ')}` : ''}`
    case 'get_market_news':
      return 'Reading market headlines'
    case 'get_company_news':
      return `Reading news about ${String(i.symbol ?? '').toUpperCase()}`
    case 'get_crypto_prices':
      return 'Getting crypto prices'
    case 'get_market_status':
      return 'Checking market hours'
    case 'search_library':
      return 'Searching the Runway library'
    case 'get_ira_rules':
      return `Looking up ${i.year ?? ''} IRS limits`
    case 'get_app_snapshot':
      return 'Reading your Runway numbers'
    case 'open_screen':
      return 'Adding a shortcut'
    case 'web_search':
      return `Searching the web${typeof i.query === 'string' ? `: “${i.query}”` : ''}`
    default:
      return name
  }
}

const iso = (ms: number) => new Date(ms).toISOString()

async function execTool(name: string, raw: unknown, ctx: ToolContext): Promise<{ content: string; isError?: boolean }> {
  const fail = (m: string) => ({ content: m, isError: true })
  try {
    switch (name) {
      case 'open_screen': {
        const r = PathSchema.safeParse(raw)
        if (!r.success) return fail(`Invalid path. ${r.error.issues[0]?.message ?? ''}`)
        return { content: JSON.stringify({ ok: true, shown_button_for: r.data.path }) }
      }
      case 'get_quotes': {
        const r = SymbolsSchema.safeParse(raw)
        if (!r.success) return fail('Provide 1–10 ticker symbols.')
        if (!ctx.finnhub.hasKey) return fail('No Finnhub API key is set, so live quotes are unavailable. Tell the user they can add a free key in Settings.')
        const res = await ctx.finnhub.quotes(r.data.symbols)
        const out = Object.fromEntries(
          Object.entries(res).map(([s, v]) =>
            v instanceof MarketError
              ? [s, { error: v.message }]
              : [s, { price: v.data.price, change: v.data.change, change_pct: Math.round(v.data.changePct * 100) / 100, prev_close: v.data.prevClose, last_trade: v.data.updatedAt ? iso(v.data.updatedAt) : null, fetched_at: iso(v.fetchedAt), served_from_cache_after_error: v.stale }],
          ),
        )
        return { content: JSON.stringify({ source: 'Finnhub free tier (may be delayed)', quotes: out }) }
      }
      case 'get_market_status': {
        if (!ctx.finnhub.hasKey) {
          const c = clockMarketStatus()
          return { content: JSON.stringify({ source: 'Device clock (regular hours, holidays not included)', ...c }) }
        }
        const s = await ctx.finnhub.marketStatus()
        return { content: JSON.stringify({ source: 'Finnhub', is_open: s.data.isOpen, session: s.data.session, holiday: s.data.holiday, fetched_at: iso(s.fetchedAt) }) }
      }
      case 'get_market_news': {
        const r = NewsSchema.safeParse(raw ?? {})
        if (!r.success) return fail('Invalid category.')
        if (!ctx.finnhub.hasKey) return fail('No Finnhub API key is set, so news is unavailable here. Tell the user they can add one in Settings.')
        const n = await ctx.finnhub.news(r.data.category)
        return { content: JSON.stringify({ source: 'Finnhub', fetched_at: iso(n.fetchedAt), headlines: n.data.slice(0, 10).map((x) => ({ headline: x.headline, summary: x.summary.slice(0, 300), source: x.source, published: iso(x.datetime), url: x.url, related: x.related })) }) }
      }
      case 'get_company_news': {
        const r = CompanyNewsSchema.safeParse(raw)
        if (!r.success) return fail('Invalid symbol.')
        if (!ctx.finnhub.hasKey) return fail('No Finnhub API key is set.')
        const n = await ctx.finnhub.companyNews(r.data.symbol)
        return { content: JSON.stringify({ source: 'Finnhub', fetched_at: iso(n.fetchedAt), headlines: n.data.slice(0, 8).map((x) => ({ headline: x.headline, summary: x.summary.slice(0, 300), source: x.source, published: iso(x.datetime), url: x.url })) }) }
      }
      case 'get_crypto_prices': {
        const r = CryptoSchema.safeParse(raw)
        if (!r.success) return fail('Provide 1–10 CoinGecko ids in lowercase, e.g. "bitcoin".')
        const p = await ctx.coins.prices(r.data.ids)
        return { content: JSON.stringify({ source: 'CoinGecko', fetched_at: iso(p.fetchedAt), prices_usd: p.data, missing: r.data.ids.filter((id) => !p.data[id]) }) }
      }
      case 'search_library': {
        const r = QuerySchema.safeParse(raw)
        if (!r.success) return fail('Provide a query.')
        const res = searchLibrary(r.data.query)
        return {
          content: JSON.stringify({
            lessons: res.lessons.map((l) => ({ path: `/plan/learn/${l.slug}`, title: l.title, summary: l.summary, text: l.body.map((b) => ('p' in b ? b.p : 'h' in b ? `## ${b.h}` : 'tip' in b ? `Tip: ${b.tip}` : b.ul.map((x) => `- ${x}`).join('\n'))).join('\n') })),
            glossary: res.terms,
          }),
        }
      }
      case 'get_ira_rules': {
        const r = YearSchema.safeParse(raw)
        if (!r.success) return fail('Provide a year.')
        const rules = IRA_RULES[r.data.year]
        if (!rules) return fail(`The app only stores rules for ${Object.keys(IRA_RULES).join(', ')}. Do not guess other years; suggest checking irs.gov.`)
        const d = (c: number) => c / 100
        return {
          content: JSON.stringify({
            year: rules.year,
            ira_limit_usd: d(rules.iraLimit),
            catch_up_50_plus_usd: d(rules.catchUp50),
            employee_401k_limit_usd: d(rules.k401Limit),
            roth_magi_phase_out_usd: Object.fromEntries(Object.entries(rules.phaseOut).map(([k, [lo, hi]]) => [k, [d(lo), d(hi)]])),
            source: rules.source,
            checked_on: RULES_VERIFIED_ON,
          }),
        }
      }
      case 'get_app_snapshot': {
        EmptySchema.parse(raw ?? {})
        return { content: JSON.stringify(appSnapshot(ctx.data)) }
      }
      default:
        return fail(`Unknown tool ${name}`)
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Tool failed')
  }
}

/** A compact, opt-in summary of the user's numbers (no names of institutions beyond the user's own nicknames). */
export function appSnapshot(data: AppData) {
  const ov = overview(data)
  const usd = (c: number) => Math.round(c) / 100
  const recent = [...data.checkIns].sort((a, b) => b.weekKey.localeCompare(a.weekKey)).slice(0, 8)
  return {
    currency: data.settings.currency,
    budget: {
      monthly_fixed_bills: usd(fixedMonthlyCents(data.expenses)),
      bills: data.expenses.filter((e) => e.active).map((e) => ({ name: e.name, amount: usd(e.amountCents), frequency: e.frequency, category: e.category })),
      avg_weekly_income_last_8: recent.length ? usd(recent.reduce((s, c) => s + c.incomeCents, 0) / recent.length) : null,
      weeks_checked_in: data.checkIns.length,
      risk_profile: data.settings.risk,
    },
    balances: { emergency_fund: usd(ov.emergencyFundCents), emergency_fund_target: usd(ov.efTargetCents), savings_envelope: usd(data.balances.savingsCents), ready_to_invest: usd(data.balances.investingPoolCents) },
    goals: data.goals.map((g) => ({ name: g.name, target: usd(g.targetCents), saved: usd(g.savedCents), target_date: g.targetDate ?? null, status: g.status })),
    net_worth: { total: usd(ov.nw.netWorthCents), assets: usd(ov.nw.assetsCents), debts: usd(ov.nw.liabilitiesCents), cash: usd(ov.nw.cashCents), invested: usd(ov.nw.investedCents) },
    accounts_and_debts: data.netWorth.items.map((i) => ({ nickname: i.name, type: i.category, balance: usd(i.balanceCents), rate_pct: i.ratePct ?? null, min_payment: i.minPaymentCents ? usd(i.minPaymentCents) : null })),
    portfolios: data.portfolios.map((p) => ({ name: p.name, simulated: p.simulated, last_value: p.history.length ? usd(p.history[p.history.length - 1].valueCents) : null, targets_pct: p.targets, holdings: p.holdings.map((h) => ({ symbol: h.symbol, kind: h.kind, asset_class: h.assetClass, quantity: h.quantity, total_cost: usd(h.costBasisCents) })) })),
    fi: { fi_number: Number.isFinite(ov.fi.fiNumberCents) ? usd(ov.fi.fiNumberCents) : null, progress_pct: Math.round(ov.fi.progressPct * 10) / 10, years_to_fi: ov.fi.months !== null ? Math.round((ov.fi.months / 12) * 10) / 10 : null, annual_expenses: usd(ov.annualExpensesCents), annual_savings: usd(ov.annualSavingsCents), withdrawal_rate_pct: data.fi.withdrawalRatePct, expected_return_pct: data.fi.expectedReturnPct, inflation_pct: data.fi.inflationPct, savings_rate_pct: ov.savingsRatePct !== null ? Math.round(ov.savingsRatePct) : null },
    retirement: { ...data.retirement.profile, magiCents: undefined, magi: data.retirement.profile.magiCents !== undefined ? usd(data.retirement.profile.magiCents) : null, roth_balance: usd(data.retirement.profile.rothBalanceCents), contributions: data.retirement.contributions.map((c) => ({ tax_year: c.taxYear, amount: usd(c.amountCents), date: c.date })) },
  }
}

/* ---------------- streaming loop ---------------- */

export interface RunEvents {
  onText: (delta: string) => void
  onTool: (e: { id: string; name: string; label: string; status: 'running' | 'done' | 'error' }) => void
  /** called with the updated history after each assistant message / tool round */
  onHistory: (messages: MessageParam[]) => void
}

export interface RunResult {
  messages: MessageParam[]
  stop: 'end_turn' | 'refusal' | 'max_tokens' | 'aborted' | 'error' | 'limit'
  error?: string
}

export function friendlyError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Your Anthropic API key was rejected. Check it in Settings.'
  if (e instanceof Anthropic.PermissionDeniedError) return 'This API key doesn’t have access to the selected model. Try another model in Settings.'
  if (e instanceof Anthropic.RateLimitError) return 'Rate limit reached on your Anthropic account. Wait a moment and try again.'
  if (e instanceof Anthropic.APIConnectionError) return 'Couldn’t reach the Anthropic API. Check your connection and try again.'
  if (e instanceof Anthropic.APIError) return `The AI service returned an error${e.status ? ` (${e.status})` : ''}. ${e.message.slice(0, 200)}`
  return e instanceof Error ? e.message : 'Something went wrong.'
}

export async function runAssistant(opts: {
  apiKey: string
  model: string
  webSearch: boolean
  shareAppData: boolean
  history: MessageParam[]
  ctx: ToolContext
  signal: AbortSignal
  events: RunEvents
}): Promise<RunResult> {
  const client = new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 })
  const tools: ToolUnion[] = [...clientTools(opts.shareAppData)]
  if (opts.webSearch) tools.push({ type: 'web_search_20260318', name: 'web_search', max_uses: 5 })
  const withFallback = FALLBACK_MODELS.has(opts.model)
  const messages = [...opts.history]

  for (let round = 0; round < 10; round++) {
    let final: Anthropic.Beta.Messages.BetaMessage
    try {
      const stream = client.beta.messages.stream(
        {
          model: opts.model,
          max_tokens: 8000,
          system: SYSTEM,
          tools,
          messages,
          cache_control: { type: 'ephemeral' },
          output_config: { effort: 'medium' },
          ...(withFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
        },
        { signal: opts.signal },
      )
      stream.on('text', (delta) => opts.events.onText(delta))
      stream.on('contentBlock', (b) => {
        if (b.type === 'server_tool_use') opts.events.onTool({ id: b.id, name: b.name, label: toolLabel(b.name, b.input), status: 'done' })
      })
      final = await stream.finalMessage()
    } catch (e) {
      if (opts.signal.aborted || e instanceof Anthropic.APIUserAbortError) return { messages, stop: 'aborted' }
      return { messages, stop: 'error', error: friendlyError(e) }
    }

    messages.push({ role: 'assistant', content: final.content as unknown as ContentBlockParam[] })
    opts.events.onHistory([...messages])

    switch (final.stop_reason) {
      case 'refusal':
        return { messages, stop: 'refusal' }
      case 'max_tokens':
        return { messages, stop: 'max_tokens' }
      case 'pause_turn':
        continue // server tool loop paused; send the conversation back to resume
      case 'tool_use': {
        const uses = final.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === 'tool_use')
        const results: ToolResult[] = []
        for (const u of uses) {
          opts.events.onTool({ id: u.id, name: u.name, label: toolLabel(u.name, u.input), status: 'running' })
          const r = await execTool(u.name, u.input, opts.ctx)
          opts.events.onTool({ id: u.id, name: u.name, label: toolLabel(u.name, u.input), status: r.isError ? 'error' : 'done' })
          results.push({ type: 'tool_result', tool_use_id: u.id, content: r.content, ...(r.isError ? { is_error: true } : {}) })
        }
        if (opts.signal.aborted) return { messages, stop: 'aborted' }
        messages.push({ role: 'user', content: results })
        opts.events.onHistory([...messages])
        continue
      }
      default:
        return { messages, stop: 'end_turn' }
    }
  }
  return { messages, stop: 'limit' }
}

/** Context about the current screen, sent with each question (not shown in the chat). */
export function contextBlock(fromRoute: string | null): string {
  const r = ROUTES.find((x) => x.path === fromRoute?.split('?')[0])
  return `<app_context>Today is ${new Date().toDateString()}. ${fromRoute ? `The user opened the assistant from "${r?.title ?? fromRoute}" (${fromRoute}).` : 'The user is on the assistant screen.'}</app_context>`
}

/* ---------------- offline guide (no API key) ---------------- */

export function offlineAnswer(q: string): { text: string; links: { path: string; label: string }[] } {
  const words = q.toLowerCase()
  const lib = searchLibrary(q)
  const screens = ROUTES.filter((r) => r.path !== '/assistant')
    .map((r) => ({ r, score: (r.title + ' ' + r.description).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && words.includes(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
  const parts: string[] = []
  if (lib.terms.length) parts.push(lib.terms.map((t) => `**${t.term}**: ${t.def}`).join('\n\n'))
  if (lib.lessons.length) parts.push('Related lessons:\n' + lib.lessons.map((l) => `- **${l.title}**: ${l.summary}`).join('\n'))
  if (!parts.length && !screens.length) parts.push('I couldn’t find that in the built-in library. Try different words, browse **Learn**, or add an Anthropic API key in Settings to turn on the full AI assistant.')
  return {
    text: parts.join('\n\n'),
    links: [...screens.map((s) => ({ path: s.r.path, label: s.r.title })), ...lib.lessons.slice(0, 2).map((l) => ({ path: `/plan/learn/${l.slug}`, label: l.title }))],
  }
}
