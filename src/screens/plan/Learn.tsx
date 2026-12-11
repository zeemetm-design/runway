import { useMemo, useState } from 'react'
import { GLOSSARY, LESSONS, searchLibrary, type Lesson as LessonT } from '../../content/lessons'
import { goBack, navigate, routeTitle } from '../../lib/router'
import { Button, Card, Disclaimer, EmptyState, Icon, PageHeader, SectionTitle, cx, inputCls } from '../../components/ui'

const CATS = ['All', 'Foundations', 'Saving', 'Investing', 'Retirement', 'Independence'] as const

export function Learn() {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<(typeof CATS)[number]>('All')
  const results = useMemo(() => (q.trim() ? searchLibrary(q) : null), [q])
  const lessons = results ? results.lessons : LESSONS.filter((l) => cat === 'All' || l.category === cat)
  return (
    <div>
      <PageHeader title="Learn" subtitle="Short, plain-English lessons on money and investing" />
      <div className="relative mb-4">
        <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-zinc-400" />
        <input className={cx(inputCls, 'pl-11')} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search lessons and terms, e.g. “roth withdrawal”" aria-label="Search lessons" type="search" maxLength={80} />
      </div>
      {!results && (
        <div className="-mx-1 mb-4 flex gap-1 overflow-x-auto px-1 pb-1">
          {CATS.map((c) => (
            <button key={c} type="button" onClick={() => setCat(c)} aria-pressed={cat === c} className={cx('tap shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold', cat === c ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300')}>
              {c}
            </button>
          ))}
        </div>
      )}
      {results && results.terms.length > 0 && (
        <Card className="mb-4">
          <SectionTitle>Glossary matches</SectionTitle>
          <dl className="space-y-2 text-sm">
            {results.terms.map((t) => (
              <div key={t.term}>
                <dt className="font-semibold">{t.term}</dt>
                <dd className="text-zinc-600 dark:text-zinc-400">{t.def}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
      {lessons.length === 0 ? (
        <Card>
          <EmptyState icon="book" title="No lessons match" action={<Button variant="outline" onClick={() => navigate('/assistant')}>Ask the assistant</Button>}>
            Try different words, or ask the assistant.
          </EmptyState>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {lessons.map((l) => (
            <button key={l.slug} type="button" onClick={() => navigate(`/plan/learn/${l.slug}`)} className="tap text-left">
              <Card className="h-full transition hover:border-emerald-300 dark:hover:border-emerald-800">
                <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {l.category} · {l.minutes} min
                </div>
                <div className="mt-1 font-semibold">{l.title}</div>
                <div className="mt-1 text-sm text-zinc-500">{l.summary}</div>
              </Card>
            </button>
          ))}
        </div>
      )}
      {!results && (
        <Card className="mt-6">
          <SectionTitle>Glossary</SectionTitle>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            {GLOSSARY.map((t) => (
              <div key={t.term}>
                <dt className="font-semibold">{t.term}</dt>
                <dd className="text-zinc-600 dark:text-zinc-400">{t.def}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
      <Disclaimer className="mt-6">General education, not personalised financial, tax or legal advice.</Disclaimer>
    </div>
  )
}

export function Lesson({ slug }: { slug: string }) {
  const l = LESSONS.find((x) => x.slug === slug)
  if (!l)
    return (
      <EmptyState icon="book" title="Lesson not found" action={<Button onClick={() => navigate('/plan/learn', { replace: true })}>All lessons</Button>}>
        It may have been renamed.
      </EmptyState>
    )
  const idx = LESSONS.indexOf(l)
  const next: LessonT | undefined = LESSONS[idx + 1]
  return (
    <article className="max-w-2xl">
      <PageHeader back={() => goBack('/plan/learn')} title={l.title} subtitle={`${l.category} · ${l.minutes} min read`} />
      <Card>
        <div className="space-y-4 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
          {l.body.map((b, i) =>
            'h' in b ? (
              <h2 key={i} className="pt-2 text-lg font-semibold text-zinc-900 dark:text-white">
                {b.h}
              </h2>
            ) : 'p' in b ? (
              <p key={i}>{b.p}</p>
            ) : 'tip' in b ? (
              <p key={i} className="rounded-xl bg-emerald-50 p-3 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
                💡 {b.tip}
              </p>
            ) : (
              <ul key={i} className="list-disc space-y-1.5 pl-5">
                {b.ul.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            ),
          )}
        </div>
      </Card>
      <div className="mt-4 flex flex-wrap gap-3">
        {l.route && (
          <Button variant="outline" onClick={() => navigate(l.route!)}>
            Open {routeTitle(l.route)}
          </Button>
        )}
        <Button variant="outline" onClick={() => navigate('/assistant')}>
          <Icon name="sparkle" className="size-4" /> Ask a follow-up
        </Button>
        {next && (
          <Button variant="ghost" onClick={() => navigate(`/plan/learn/${next.slug}`)}>
            Next: {next.title} <Icon name="chevron" className="size-4" />
          </Button>
        )}
      </div>
      <Disclaimer className="mt-6">General education, not personalised advice.</Disclaimer>
    </article>
  )
}
