'use client';
import { useSearchParams } from 'next/navigation';
import { useId } from 'react';
import type { Product, Collection } from '@meloura/contracts/catalogue';
import { MenuGrid } from '../home/menu';
import { discover } from './query';
export function Browser({
  items,
  groups,
  scoped = false,
}: {
  items: Product[];
  groups: Collection[];
  scoped?: boolean;
}) {
  const params = useSearchParams();
  const id = useId();
  function set(key: string, value: string) {
    const url = new URL(location.href);
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    history.pushState(null, '', url.pathname + url.search);
  }
  const results = discover(items, groups, params);
  const packs = [
    ...new Set(items.flatMap((p) => p.variants.map((v) => v.pieces))),
  ].sort((a, b) => a - b);
  const select = (key: string, label: string, options: [string, string][]) => (
    <label>
      {label}
      <select
        value={params.get(key) ?? ''}
        onChange={(e) => set(key, e.target.value)}
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="browser" aria-label="Browse chocolates">
      <div className="filterbar">
        <label className="search">
          Search the menu
          <input
            type="search"
            placeholder="Chocolate name"
            value={params.get('q') ?? ''}
            onChange={(e) => set('q', e.target.value)}
          />
        </label>
        {!scoped &&
          select('collection', 'Collection', [
            ['', 'All collections'],
            ...groups.map((c): [string, string] => [c.slug, c.title]),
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
                  type="number"
                  min="0"
                  step=".01"
                  value={params.get(key) ?? ''}
                  onChange={(e) => set(key, e.target.value)}
                />
              </label>
            ))}
          </div>
        </details>
        {select('sort', 'Sort by', [
          ['', 'Menu order'],
          ['asc', 'Price ↑'],
          ['desc', 'Price ↓'],
          ['name', 'Name A–Z'],
        ])}
      </div>
      <div className="resultbar">
        <span role="status" id={id}>
          {results.length} {results.length === 1 ? 'chocolate' : 'chocolates'}
        </span>
        {params.size > 0 && (
          <button
            onClick={() => history.pushState(null, '', location.pathname)}
          >
            Reset filters
          </button>
        )}
      </div>
      {results.length ? (
        <MenuGrid
          items={results}
          pack={Number(params.get('pack')) || undefined}
          details
        />
      ) : (
        <div className="no-results">
          <h2>No chocolates match</h2>
          <p>Try another name, pack size or price range.</p>
        </div>
      )}
    </section>
  );
}
