'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import type { Collection, Product } from '@meloura/contracts/catalogue';
import { MenuGrid } from '../home/menu';

export function LiveBrowser({
  items,
  groups,
  categories,
  packs,
  offset,
  limit,
  nextOffset,
  scoped = false,
}: {
  items: Product[];
  groups: Collection[];
  categories: { id: string; name: string }[];
  packs: number[];
  offset: number;
  limit: number;
  nextOffset: number | null;
  scoped?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState(params.get('q') ?? '');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const edits = useRef(new Map<string, string>());
  const currentSearch = params.get('q') ?? '';
  useEffect(() => {
    setText(currentSearch);
  }, [currentSearch]);
  useEffect(() => {
    function onPop() {
      clearTimeout(timer.current);
      edits.current.clear();
    }
    window.addEventListener('popstate', onPop);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('popstate', onPop);
    };
  }, []);
  function change(key: string, value: string, debounce = false) {
    clearTimeout(timer.current);
    edits.current.set(key, value);
    const update = () => {
      const next = new URLSearchParams(location.search);
      for (const [name, edit] of edits.current) {
        if (edit) next.set(name, edit);
        else next.delete(name);
      }
      edits.current.clear();
      next.delete('offset');
      startTransition(() =>
        router.push(pathname + (next.size ? '?' + next : ''), {
          scroll: false,
        }),
      );
    };
    if (debounce) timer.current = setTimeout(update, 300);
    else update();
  }
  function pageLink(target: number) {
    const next = new URLSearchParams(params.toString());
    if (target) next.set('offset', String(target));
    else next.delete('offset');
    return pathname + (next.size ? '?' + next : '');
  }
  function select(key: string, label: string, options: [string, string][]) {
    const selected = params.get(key) ?? '';
    return (
      <label>
        {label}
        <select
          value={options.some(([value]) => value === selected) ? selected : ''}
          onChange={(event) => change(key, event.target.value)}
        >
          {options.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const pack = Number(params.get('pack'));
  const filtered = Array.from(params.keys()).some((key) => key !== 'offset');
  return (
    <section className="browser" aria-label="Browse chocolates">
      <div className="filterbar">
        <label className="search">
          Search the menu
          <input
            type="search"
            maxLength={80}
            placeholder="Chocolate name"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              change('q', event.target.value.trim(), true);
            }}
          />
        </label>
        {!scoped &&
          select('collection', 'Collection', [
            ['', 'All collections'],
            ...groups.map((c): [string, string] => [c.slug, c.title]),
          ])}
        {!!categories.length &&
          select('category', 'Category', [
            ['', 'All categories'],
            ...categories.map((c): [string, string] => [c.id, c.name]),
          ])}
        {select('pack', 'Pack size', [
          ['', 'All sizes'],
          ...packs.map((n): [string, string] => [String(n), n + ' pc']),
        ])}
        <details className="range">
          <summary>
            Price range{params.get('min') || params.get('max') ? ' •' : ''}
          </summary>
          <div>
            {['min', 'max'].map((key) => (
              <label key={key}>
                {key === 'min' ? 'Minimum' : 'Maximum'} ₹
                <input
                  key={params.get(key) ?? ''}
                  type="number"
                  min="0"
                  step=".01"
                  defaultValue={params.get(key) ?? ''}
                  onChange={(event) => change(key, event.target.value, true)}
                />
              </label>
            ))}
          </div>
        </details>
        {select('availability', 'Availability', [
          ['', 'All chocolates'],
          ['available', 'Available to buy'],
          ['unavailable', 'Unavailable'],
        ])}
        {select('sort', 'Sort by', [
          ['', 'Menu order'],
          ['name', 'Name A–Z'],
          ['recent', 'Recently added'],
        ])}
      </div>
      <div className="resultbar">
        <span role="status">
          {pending
            ? 'Updating results…'
            : `${items.length} ${items.length === 1 ? 'chocolate' : 'chocolates'} on this page`}
        </span>
        {!!params.size && (
          <button
            onClick={() => {
              clearTimeout(timer.current);
              setText('');
              startTransition(() => router.push(pathname, { scroll: false }));
            }}
          >
            Reset filters
          </button>
        )}
      </div>
      <div aria-busy={pending}>
        {items.length ? (
          <MenuGrid items={items} pack={pack || undefined} details />
        ) : (
          <div className="no-results">
            <h2>
              {filtered ? 'No chocolates match' : 'No chocolates to display'}
            </h2>
            {filtered && <p>Try another name, pack size or price range.</p>}
          </div>
        )}
      </div>
      {(offset > 0 || nextOffset !== null) && (
        <nav aria-label="Catalogue pages" className="resultbar">
          {offset > 0 && (
            <Link href={pageLink(Math.max(0, offset - limit))}>
              Previous page
            </Link>
          )}
          {nextOffset !== null && (
            <Link href={pageLink(nextOffset)}>Next page</Link>
          )}
        </nav>
      )}
    </section>
  );
}
