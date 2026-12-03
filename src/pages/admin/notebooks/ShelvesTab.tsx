import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { Link } from 'react-router-dom'
import { NOTEBOOKS_PER_PATH_MAX, PAGES_PER_NOTEBOOK_MIN, type ShelfStatus } from '../../../types/notebooks'
import { notebookIssues, shelfIssues, type ShelfIssue } from '../../../utils/notebooks'
import { NotebookCover } from './components/NotebookCover'

/** "Półki ścieżek": what each path's shelf looks like in the app and what is missing. */
export function ShelvesTab({ status }: { status: ShelfStatus }) {
  return (
    <div className="flex flex-col gap-6">
      <p className="text-[12px] text-dark/50">
        Liczą się tylko strony, których moduł-nagroda stoi w <b>opublikowanym</b> układzie ścieżki. Zasady: od 3 do{' '}
        {NOTEBOOKS_PER_PATH_MAX} zeszytów na półce, co najmniej {PAGES_PER_NOTEBOOK_MIN} stron w zeszycie. Ostrzeżenia nie blokują pracy.
      </p>

      {status.map(shelf => {
        const issues = shelfIssues(shelf)
        const allIssues = issues.length + shelf.notebooks.reduce((n, nb) => n + notebookIssues(nb).filter(i => i.level === 'warning').length, 0)
        return (
          <section key={shelf.path_id} className="rounded-[20px] border border-gray bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <h3 className="text-xl font-manrope font-semibold">{shelf.path_name}</h3>
                <span className="rounded-full bg-neutral border border-gray px-2.5 py-1 text-[11px] font-semibold text-dark/60">
                  {shelf.notebooks.length}/{NOTEBOOKS_PER_PATH_MAX} zeszytów
                </span>
              </div>
              {allIssues === 0 ? (
                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-green-700">
                  <CheckCircle2 className="size-4" /> Półka gotowa
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[#B26B00]">
                  <AlertTriangle className="size-4" /> Do uzupełnienia
                </span>
              )}
            </div>

            <IssueList issues={issues} />

            {shelf.notebooks.length > 0 && (
              <ul className="mt-2 flex flex-col divide-y divide-gray/60">
                {shelf.notebooks.map(nb => (
                  <li key={nb.id} className="flex items-start gap-4 py-3">
                    <NotebookCover colorKey={nb.color_key} size="sm" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-center gap-3">
                        <Link to={`/admin/notebooks/${nb.id}`} className="truncate font-semibold text-dark hover:underline">
                          {nb.name}
                        </Link>
                        <span className="text-[12px] text-dark/50">
                          {nb.published_pages}/{PAGES_PER_NOTEBOOK_MIN}+ stron
                        </span>
                      </div>
                      <IssueList issues={notebookIssues(nb)} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

function IssueList({ issues }: { issues: ShelfIssue[] }) {
  if (issues.length === 0) return null
  return (
    <ul className="flex flex-col gap-1">
      {issues.map((issue, i) => (
        <li
          key={i}
          className={`flex items-start gap-1.5 text-[12px] ${issue.level === 'warning' ? 'text-[#B26B00]' : 'text-dark/50'}`}
        >
          {issue.level === 'warning' ? <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> : <Info className="mt-0.5 size-3.5 shrink-0" />}
          {issue.text}
        </li>
      ))}
    </ul>
  )
}
