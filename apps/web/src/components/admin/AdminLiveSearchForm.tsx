'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Loader2, X } from 'lucide-react';

type SearchCategory = 'all' | 'tracks' | 'artists' | 'users';

export function AdminLiveSearchForm({
  locale,
  initialQuery,
  initialType,
  canSearchUsers,
}: {
  locale: 'ar' | 'en';
  initialQuery: string;
  initialType: SearchCategory;
  canSearchUsers: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState<SearchCategory>(initialType);
  const [isPending, startTransition] = useTransition();
  const firstRender = useRef(true);
  const ar = locale === 'ar';

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (query.trim().length === 1) return;
    const timeout = window.setTimeout(() => {
      const params = new URLSearchParams();
      const nextQuery = query.trim().slice(0, 120);
      if (nextQuery) params.set('q', nextQuery);
      if (category !== 'all') params.set('type', category);
      const path = `/${locale}/admin/search${params.size ? `?${params.toString()}` : ''}`;
      if (window.location.pathname + window.location.search !== path) {
        startTransition(() => router.replace(path, { scroll: false }));
      }
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [query, category, locale, router]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim().slice(0, 120));
    if (category !== 'all') params.set('type', category);
    startTransition(() =>
      router.replace(`/${locale}/admin/search${params.size ? `?${params}` : ''}`, {
        scroll: false,
      }),
    );
  }

  return (
    <form onSubmit={submit} role="search" className="mt-5 flex flex-wrap items-end gap-3">
      <label className="min-w-0 flex-[2_1_230px] text-xs text-[#b4cbd3]">
        {ar ? 'العنوان أو الاسم أو المعرّف' : 'Title, name or ID'}
        <div className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-[#48717f] bg-[#0b1d25] px-3 focus-within:border-[#9ad8e7]">
          <Search size={17} className="shrink-0 text-[#82acb9]" />
          <input
            name="q"
            type="search"
            maxLength={120}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={ar ? 'ابدأ الكتابة للبحث...' : 'Start typing to search...'}
            aria-label={ar ? 'البحث في المنصة' : 'Search platform'}
            className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-white outline-none placeholder:text-[#8299a3]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={ar ? 'مسح البحث' : 'Clear search'}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[#b6ccd4] hover:bg-white/10"
            >
              <X size={15} />
            </button>
          ) : null}
          {isPending ? (
            <Loader2
              size={15}
              className="shrink-0 animate-spin text-[#91cbdc]"
              aria-label={ar ? 'جار البحث' : 'Searching'}
            />
          ) : null}
        </div>
      </label>
      <label className="flex-1 text-xs text-[#b4cbd3]">
        {ar ? 'النوع' : 'Category'}
        <select
          name="type"
          value={category}
          onChange={(event) => setCategory(event.currentTarget.value as SearchCategory)}
          className="mt-2 min-h-11 w-full rounded-xl border border-[#48717f] bg-[#102630] px-3 text-sm text-white"
        >
          <option value="all">{ar ? 'الكل' : 'All categories'}</option>
          <option value="tracks">{ar ? 'الأغاني' : 'Tracks'}</option>
          <option value="artists">{ar ? 'الفنانون' : 'Artists'}</option>
          {canSearchUsers ? (
            <option value="users">{ar ? 'المستخدمون' : 'Users'}</option>
          ) : null}
        </select>
      </label>
      <button
        type="submit"
        className="min-h-11 rounded-xl border border-[#4c8ba0] bg-[#185b70] px-6 text-sm font-bold text-white hover:bg-[#25768c]"
      >
        {ar ? 'بحث' : 'Search'}
      </button>
      <p aria-live="polite" className="w-full text-[11px] text-[#92afbb]">
        {query.trim().length === 1
          ? ar
            ? 'اكتب حرفًا آخر لتحسين البحث.'
            : 'Add another character to refine your search.'
          : ar
            ? 'النتائج تتحدث تلقائيًا أثناء الكتابة.'
            : 'Results update automatically as you type.'}
      </p>
    </form>
  );
}
