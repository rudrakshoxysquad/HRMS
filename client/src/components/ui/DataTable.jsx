import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState } from './StateViews.jsx';

export function DataTable({
  columns = [],
  data = [],
  loading = false,
  error = null,
  onRetry,
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Search...',
  filters,
  sortField,
  sortDirection = 'asc',
  onSortChange,
  meta,
  onPageChange,
  emptyTitle = 'No data available',
  emptyDescription = 'There are no records matching your current query.',
  onRowClick,
}) {
  return (
    <div className="card-surface overflow-hidden">
      {(onSearchChange || filters) && (
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          {onSearchChange && (
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="input-field pl-9"
              />
            </div>
          )}
          {filters && <div className="flex flex-wrap items-center gap-2">{filters}</div>}
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <div className="p-5">
          <ErrorState message={error?.message || 'Unable to load records'} onRetry={onRetry} />
        </div>
      ) : data.length === 0 ? (
        <div className="p-5">
          <EmptyState title={emptyTitle} description={emptyDescription} />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
            <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                {columns.map((col) => (
                  <th key={col.key} className={`px-5 py-3.5 ${col.className || ''}`}>
                    {col.sortable && onSortChange ? (
                      <button
                        type="button"
                        onClick={() => onSortChange(col.key)}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                      >
                        {col.label}
                        {sortField === col.key &&
                          (sortDirection === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5" />
                          ))}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/80 dark:bg-slate-900">
              {data.map((row, idx) => (
                <tr
                  key={row._id || row.id || idx}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={
                    onRowClick
                      ? 'cursor-pointer transition hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                      : 'transition hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                  }
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`whitespace-nowrap px-5 py-3.5 text-slate-700 dark:text-slate-300 ${col.cellClassName || ''}`}
                    >
                      {col.render ? col.render(row) : row[col.key] ?? '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <span>
            Showing page <strong>{meta.page}</strong> of <strong>{meta.totalPages}</strong> ({meta.total} records)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!meta.hasPrevPage}
              onClick={() => onPageChange?.(meta.page - 1)}
              className="btn-secondary px-2.5 py-1.5 text-xs"
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </button>
            <button
              type="button"
              disabled={!meta.hasNextPage}
              onClick={() => onPageChange?.(meta.page + 1)}
              className="btn-secondary px-2.5 py-1.5 text-xs"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
