import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface ListPaginationBarProps {
  totalItems: number;
  page: number;
  pageSize: number;
  showAll: boolean;
  onPageChange: (nextPage: number) => void;
  onToggleShowAll: () => void;
  isDarkMode?: boolean;
  language?: 'km' | 'en';
}

export const ListPaginationBar: React.FC<ListPaginationBarProps> = ({
  totalItems,
  page,
  pageSize,
  showAll,
  onPageChange,
  onToggleShowAll,
  isDarkMode = false,
  language = 'km',
}) => {
  if (totalItems <= pageSize) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startItem = showAll ? 1 : (safePage - 1) * pageSize + 1;
  const endItem = showAll ? totalItems : Math.min(totalItems, safePage * pageSize);

  return (
    <div
      className={`mt-3 px-3 py-2.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs font-bold ${
        isDarkMode
          ? 'bg-slate-900/90 border-slate-800 text-slate-300'
          : 'bg-white border-slate-200 text-slate-700'
      }`}
    >
      <span className="tabular-nums text-[11px] sm:text-xs">
        {language === 'km'
          ? `បង្ហាញ ${startItem}–${endItem} នៃ ${totalItems} នាក់`
          : `Showing ${startItem}–${endItem} of ${totalItems}`}
      </span>

      <div className="flex items-center gap-1.5 flex-wrap">
        {!showAll && (
          <>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => onPageChange(safePage - 1)}
              className={`min-h-[40px] sm:min-h-[34px] px-2.5 rounded-xl border inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                isDarkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline">{language === 'km' ? 'មុន' : 'Prev'}</span>
            </button>

            <span className="px-2 tabular-nums text-[11px] sm:text-xs">
              {safePage} / {totalPages}
            </span>

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(safePage + 1)}
              className={`min-h-[40px] sm:min-h-[34px] px-2.5 rounded-xl border inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                isDarkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
              aria-label="Next page"
            >
              <span className="hidden sm:inline">{language === 'km' ? 'បន្ទាប់' : 'Next'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onToggleShowAll}
          className={`min-h-[40px] sm:min-h-[34px] px-3 rounded-xl border cursor-pointer transition-colors text-[11px] ${
            showAll
              ? 'bg-indigo-600 border-indigo-600 text-white'
              : isDarkMode
                ? 'bg-slate-800 border-slate-700 text-sky-300 hover:bg-slate-700'
                : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
          }`}
        >
          {showAll
            ? language === 'km'
              ? `បង្ហាញ ${pageSize}/ទំព័រ`
              : `Paginate (${pageSize})`
            : language === 'km'
              ? `បង្ហាញទាំងអស់ (${totalItems})`
              : `Show All (${totalItems})`}
        </button>
      </div>
    </div>
  );
};

export default ListPaginationBar;
