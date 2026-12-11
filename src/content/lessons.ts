/**
 * Built-in learning library. Plain educational content, reviewed for general accuracy (US rules where relevant,
 * IRS figures for 2026/2027 live in lib/finance/retirement.ts). No live data here.
 */

export type Block = { h: string } | { p: string } | { ul: string[] } | { tip: string }

export interface Lesson {
  slug: string
  title: string
  summary: string
  category: 'Foundations' | 'Saving' | 'Investing' | 'Retirement' | 'Independence'
  minutes: number
  /** related screen in the app */
  route?: string
  body: Block[]
}

export const LESSONS: Lesson[] = [
  {
    slug: 'budgeting-basics',
    title: 'Budgeting that actually sticks',
    summary: 'Pay bills first, then give every leftover dollar a job.',
    category: 'Foundations',
    minutes: 4,
    route: '/budget',
    body: [
      { p: 'A budget is a plan for money before it arrives. The simplest version that works for most people: cover fixed bills first, then split what’s left between safety (emergency fund), goals, and the future (investing).' },
      { h: 'Why weekly works' },
      { p: 'Checking in every week keeps the plan current without much effort. Irregular income, side gigs and surprise bills get handled within days instead of discovered at month end.' },
      { h: 'Common frameworks' },
      { ul: ['50/30/20: needs, wants, saving. A starting point, not a rule.', 'Pay yourself first: move savings out the day you get paid.', 'Zero-based: every dollar is assigned a purpose, which is what Runway’s weekly split does automatically.'] },
      { tip: 'Review your fixed bills a few times a year. Cancelling one unused $15 subscription frees up $180 a year.' },
    ],
  },
  {
    slug: 'emergency-fund',
    title: 'Your emergency fund',
    summary: 'Why 3–6 months of essential costs comes before investing.',
    category: 'Saving',
    minutes: 3,
    route: '/plan/savings',
    body: [
      { p: 'An emergency fund is cash set aside for job loss, medical bills or urgent repairs. It stops a bad month from turning into credit-card debt or forced selling of investments at a low point.' },
      { h: 'How much?' },
      { ul: ['Starter: $1,000 to absorb small surprises.', 'Full: 3–6 months of essential expenses. Lean toward 6+ if your income is irregular, you’re self-employed, or you support others.'] },
      { h: 'Where to keep it' },
      { p: 'Somewhere safe and reachable within a few days: an FDIC- or NCUA-insured high-yield savings account is the usual choice. It should earn interest but not be tied to the stock market.' },
    ],
  },
  {
    slug: 'compound-interest',
    title: 'Compound interest, explained',
    summary: 'Growth on top of growth, and why starting early matters most.',
    category: 'Foundations',
    minutes: 3,
    route: '/plan/fi',
    body: [
      { p: 'Compounding means your returns earn returns. $10,000 growing at 7% a year becomes about $19,700 after 10 years, $38,700 after 20 and $76,100 after 30. The last decade adds more than the first two combined.' },
      { h: 'The rule of 72' },
      { p: 'Divide 72 by the yearly rate to estimate how many years money takes to double: about 10 years at 7%, 18 years at 4%.' },
      { h: 'It works against you too' },
      { p: 'Debt compounds the same way. A credit card at 24% APR roughly doubles an unpaid balance in about three years.' },
      { tip: 'Time in the market usually matters more than the exact amount. Starting five years earlier can matter more than contributing a bit more later.' },
    ],
  },
  {
    slug: 'hysa',
    title: 'High-yield savings accounts',
    summary: 'APY, FDIC insurance and where an HYSA fits.',
    category: 'Saving',
    minutes: 4,
    route: '/plan/savings',
    body: [
      { p: 'A high-yield savings account (HYSA) pays much more interest than a typical big-bank savings account, usually because it’s offered by an online bank with lower costs.' },
      { h: 'APY vs APR' },
      { p: 'APY includes the effect of compounding; APR doesn’t. Always compare accounts by APY.' },
      { h: 'Is it safe?' },
      { p: 'If the bank is FDIC insured (or the credit union is NCUA insured), deposits are protected up to $250,000 per depositor, per institution, per ownership category.' },
      { h: 'Good uses' },
      { ul: ['Emergency fund', 'Short-term goals (within about 3 years)', 'Money waiting to be invested'] },
      { p: 'Rates are variable and tend to move with the Federal Reserve’s policy rate.' },
    ],
  },
  {
    slug: 'debt-payoff',
    title: 'Getting out of debt',
    summary: 'Avalanche vs snowball, and which debts to tackle first.',
    category: 'Foundations',
    minutes: 4,
    route: '/plan/debt',
    body: [
      { p: 'Pay the minimum on every debt, then put every extra dollar toward one target. When it’s gone, roll its payment into the next one.' },
      { ul: ['Avalanche: highest interest rate first. Lowest total cost.', 'Snowball: smallest balance first. Faster early wins.'] },
      { h: 'What counts as high-interest?' },
      { p: 'Anything well above what you’d reasonably expect from investing. Credit cards (often 20%+) almost always qualify. Low fixed-rate mortgages or student loans usually don’t need to be rushed.' },
      { tip: 'Get any employer 401(k) match even while paying off debt: it’s an immediate 50–100% return on that money.' },
    ],
  },
  {
    slug: 'index-funds',
    title: 'Index funds and ETFs',
    summary: 'Own thousands of companies cheaply in one purchase.',
    category: 'Investing',
    minutes: 4,
    route: '/invest/ideas',
    body: [
      { p: 'An index fund buys every company in a market index, such as the S&P 500 or the total US stock market. You get broad diversification and pay very low fees, because no one is picking stocks.' },
      { h: 'ETF vs mutual fund' },
      { p: 'ETFs trade during the day like stocks and are often tax-efficient. Index mutual funds trade once a day at the closing price. For long-term investors either works; cost and convenience at your brokerage matter more.' },
      { h: 'Why low cost matters' },
      { p: 'Over long periods, most actively managed funds have trailed their index after fees. A 0.03% fund costs $3 a year per $10,000; a 1% fund costs $100, and that gap compounds.' },
    ],
  },
  {
    slug: 'asset-allocation',
    title: 'Asset allocation',
    summary: 'The mix of stocks, bonds and cash drives most of your risk.',
    category: 'Investing',
    minutes: 5,
    route: '/invest',
    body: [
      { p: 'Asset allocation is how you divide money between asset classes. It has a bigger effect on how bumpy your ride is than which specific funds you pick.' },
      { ul: ['Stocks: highest long-run growth, biggest swings (drops of 30–50% have happened).', 'Bonds: lower returns, usually steadier, often cushion stock declines.', 'Cash: stable value, lowest long-run return, loses ground to inflation over time.'] },
      { h: 'Choosing a mix' },
      { p: 'The longer until you need the money, the more ups and downs you can usually ride out. Many people hold mostly stocks for goals decades away and add bonds as the goal approaches. Target-date funds do this automatically.' },
      { h: 'Rebalancing' },
      { p: 'Over time, winners grow into a bigger share. Rebalancing (once a year, or when a class drifts more than ~5 points) brings risk back to your plan. Using new contributions to buy what’s underweight avoids selling.' },
      { tip: 'Pick a mix you could stick with in a bad year. Selling in a panic is how most investors lose money.' },
    ],
  },
  {
    slug: 'risk-and-volatility',
    title: 'Risk, volatility and diversification',
    summary: 'Why spreading money out lowers risk without killing returns.',
    category: 'Investing',
    minutes: 3,
    body: [
      { p: 'Volatility measures how much an investment’s value swings. A single company can go to zero; a fund holding thousands of companies is far less likely to suffer a permanent loss.' },
      { p: 'Diversification across companies, sectors, countries and asset classes is one of the few ways to lower risk without necessarily giving up expected return.' },
      { ul: ['Watch concentration: a single stock above 5–10% of a portfolio adds a lot of risk.', 'Your job is a concentration too: be careful holding lots of your employer’s stock.', 'Crypto has historically been several times more volatile than stocks.'] },
    ],
  },
  {
    slug: 'fees',
    title: 'How fees eat returns',
    summary: 'Small percentages become big dollars over decades.',
    category: 'Investing',
    minutes: 2,
    route: '/invest',
    body: [
      { p: 'Expense ratios, advisory fees and trading costs come out of your returns every year. On $100,000 growing at 7% for 30 years, a 1% annual fee costs well over $150,000 in lost growth compared with almost no fee.' },
      { p: 'Check the expense ratio of each fund. Broad index ETFs often charge 0.03–0.10%.' },
    ],
  },
  {
    slug: 'roth-ira',
    title: 'Roth IRA in plain English',
    summary: 'Pay tax now, never on qualified withdrawals.',
    category: 'Retirement',
    minutes: 5,
    route: '/plan/retirement',
    body: [
      { p: 'A Roth IRA is a retirement account funded with after-tax money. Growth and qualified withdrawals are tax-free.' },
      { h: 'Key rules' },
      { ul: ['You need earned income, and your income must be under the IRS phase-out range.', 'The yearly limit is shared with Traditional IRAs; people 50+ get a catch-up amount.', 'Contributions can be withdrawn any time without tax or penalty.', 'Earnings are tax-free after age 59½ once the account has met the 5-year rule.', 'No required minimum distributions for the original owner.'] },
      { p: 'See the Roth & retirement page for this year’s exact limits from the IRS.' },
    ],
  },
  {
    slug: '401k',
    title: '401(k) and workplace plans',
    summary: 'Employer match, pre-tax vs Roth, and limits.',
    category: 'Retirement',
    minutes: 3,
    route: '/plan/retirement',
    body: [
      { p: 'A 401(k) (or 403(b)/457) lets you invest straight from your paycheck. Many employers match part of what you contribute; that match is free money.' },
      { ul: ['Pre-tax (Traditional) contributions lower your taxable income now; withdrawals are taxed later.', 'Roth 401(k) contributions are after-tax; qualified withdrawals are tax-free.', 'Employee limits are much higher than IRA limits.', 'Choose low-cost index or target-date funds when available.'] },
    ],
  },
  {
    slug: 'fi-basics',
    title: 'Financial independence & the 4% rule',
    summary: 'Your FI number is about 25× your yearly spending.',
    category: 'Independence',
    minutes: 5,
    route: '/plan/fi',
    body: [
      { p: 'Financial independence (FI) means your investments could cover your living costs, so work becomes optional.' },
      { h: 'The 4% rule' },
      { p: 'Historical research on US markets found that withdrawing 4% of a stock/bond portfolio in year one, then adjusting for inflation, lasted at least 30 years in most past periods. That implies a target of 25× annual spending. Early retirees planning for 40–50 years often use 3–3.5% for extra margin.' },
      { h: 'The two levers' },
      { ul: ['Spend less: lowers your target and raises savings at the same time.', 'Save a higher share of income: the savings rate largely determines how many years FI takes.'] },
      { h: 'Coast FI' },
      { p: 'Once you have enough invested that growth alone could reach your FI number by a normal retirement age, you could stop saving and just cover current costs.' },
      { tip: 'These are rules of thumb, not guarantees. Sequence of returns, taxes and healthcare all matter.' },
    ],
  },
  {
    slug: 'net-worth',
    title: 'Why track net worth',
    summary: 'One number that captures your whole financial picture.',
    category: 'Independence',
    minutes: 2,
    route: '/plan/networth',
    body: [
      { p: 'Net worth is assets minus debts. Tracking it monthly shows whether your decisions are moving you forward, even when individual accounts bounce around.' },
      { p: 'Focus on the trend, not the day-to-day value. Paying down debt and saving both raise it.' },
    ],
  },
  {
    slug: 'passive-income',
    title: 'Passive income, realistically',
    summary: 'Dividends, interest and rentals, and the trade-offs of each.',
    category: 'Independence',
    minutes: 4,
    body: [
      { p: '“Passive” income is money that doesn’t require trading hours for it. In practice most of it needs capital, effort up front, or both.' },
      { ul: ['Dividends and interest: truly hands-off once invested, but yields are modest and dividends aren’t guaranteed.', 'Rental property: can produce cash flow, but it’s a part-time job with leverage, repairs and vacancy risk.', 'Selling digital products or content: high effort up front, unpredictable results.'] },
      { p: 'For most people, a diversified portfolio drawn down at a sustainable rate (total return) is simpler than chasing high-yield income, which can carry hidden risk.' },
      { tip: 'Be wary of anything promising high “passive” returns with little risk. That combination doesn’t exist.' },
    ],
  },
  {
    slug: 'taxes-investing',
    title: 'Taxes on investments (US)',
    summary: 'Capital gains, dividends and tax-advantaged accounts.',
    category: 'Investing',
    minutes: 3,
    body: [
      { ul: ['Selling an investment held over a year generally triggers long-term capital gains, taxed at lower rates than wages.', 'Held a year or less: short-term gains, taxed like ordinary income.', 'Qualified dividends get long-term rates; interest from savings and bonds is ordinary income.', 'Inside IRAs and 401(k)s, trades and dividends aren’t taxed each year.'] },
      { p: 'Tax rules change and depend on your situation. Use IRS resources or a tax professional for decisions.' },
    ],
  },
]

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'APY', def: 'Annual percentage yield: what you earn in a year including compounding.' },
  { term: 'APR', def: 'Annual percentage rate: the yearly interest rate before compounding. Used for loans and cards.' },
  { term: 'Asset allocation', def: 'How your money is split between stocks, bonds, cash and other assets.' },
  { term: 'Basis (cost basis)', def: 'What you paid for an investment, used to work out gains and taxes.' },
  { term: 'Benchmark', def: 'An index you compare your returns against, like the S&P 500.' },
  { term: 'Bond', def: 'A loan to a government or company that pays interest.' },
  { term: 'Capital gain', def: 'Profit from selling an investment for more than you paid.' },
  { term: 'Coast FI', def: 'Having enough invested that growth alone should reach your FI number by retirement age.' },
  { term: 'Compound interest', def: 'Earning returns on previous returns, not just your original money.' },
  { term: 'Diversification', def: 'Spreading money across many investments to reduce the impact of any one.' },
  { term: 'Dividend', def: 'A share of company profits paid to shareholders.' },
  { term: 'ETF', def: 'Exchange-traded fund: a basket of investments that trades like a stock.' },
  { term: 'Expense ratio', def: 'A fund’s yearly cost as a percentage of your investment.' },
  { term: 'FDIC insurance', def: 'US government protection for bank deposits, up to $250,000 per depositor, per bank, per ownership category.' },
  { term: 'FI number', def: 'Investments needed to cover your spending; about 25× yearly expenses at a 4% withdrawal rate.' },
  { term: 'Index fund', def: 'A fund that holds all the securities in a market index.' },
  { term: 'Inflation', def: 'The general rise in prices, which reduces what money can buy.' },
  { term: 'MAGI', def: 'Modified adjusted gross income, used to test Roth IRA eligibility.' },
  { term: 'Net worth', def: 'Everything you own minus everything you owe.' },
  { term: 'P/E ratio', def: 'Share price divided by earnings per share; a rough measure of how expensive a stock is.' },
  { term: 'Rebalancing', def: 'Buying or selling to bring your allocation back to its target.' },
  { term: 'RMD', def: 'Required minimum distribution: withdrawals required from many retirement accounts later in life.' },
  { term: 'Roth', def: 'Account type funded with after-tax money; qualified withdrawals are tax-free.' },
  { term: 'Safe withdrawal rate', def: 'The share of a portfolio you can withdraw yearly with a low historical chance of running out.' },
  { term: 'Savings rate', def: 'The share of your income you save or invest.' },
  { term: 'Sequence risk', def: 'The danger of poor returns early in retirement, when withdrawals hurt most.' },
  { term: 'Volatility', def: 'How much an investment’s price moves up and down.' },
]

/** Simple keyword search over lessons and glossary (used by Learn and the offline assistant). */
export function searchLibrary(query: string): { lessons: Lesson[]; terms: { term: string; def: string }[] } {
  const words = query
    .toLowerCase()
    .split(/[^a-z0-9%()]+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
  if (!words.length) return { lessons: [], terms: [] }
  const text = (l: Lesson) => [l.title, l.summary, ...l.body.map((b) => ('p' in b ? b.p : 'h' in b ? b.h : 'tip' in b ? b.tip : b.ul.join(' ')))].join(' ').toLowerCase()
  const scored = LESSONS.map((l) => {
    const t = text(l)
    const title = (l.title + ' ' + l.summary).toLowerCase()
    return { l, score: words.reduce((s, w) => s + (t.includes(w) ? 1 : 0) + (title.includes(w) ? 2 : 0), 0) }
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
  const terms = GLOSSARY.filter((g) => words.some((w) => g.term.toLowerCase().includes(w) || g.def.toLowerCase().includes(w))).slice(0, 5)
  return { lessons: scored.slice(0, 4).map((x) => x.l), terms }
}

const STOP = new Set(['the', 'and', 'for', 'what', 'how', 'does', 'can', 'should', 'with', 'are', 'you', 'your', 'my', 'is', 'why', 'when', 'about', 'this', 'that', 'into', 'from', 'much', 'need'])
