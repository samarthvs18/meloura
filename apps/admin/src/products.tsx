import {
  confirmedCatalogueWrite,
  useAdminCatalogueSync,
} from './catalogue-sync';
import { LifecyclePanel, lifecycle, lifecycleEnabled } from './lifecycle';
import { ProductAssignments } from './merchandising';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, apiClient, catalogueClient } from '@meloura/api-client';
import {
  id as uuid,
  catalogueProductCreate,
  catalogueProductUpdate,
  adminProductListQuery,
  type adminCatalogueProduct,
} from '@meloura/contracts';
import { adminBrowserClient } from './supabase';
import { Dialog, Status } from './components/editor';
import { Table } from './components/operations';
import { VariantManager } from './variants';
import { ProductGallery, StoredMediaPreview } from './storage-media';

const origin = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787';
const api = catalogueClient(
  apiClient(origin, {
    onConfirmedWrite: confirmedCatalogueWrite,
    token: async () =>
      (await adminBrowserClient().auth.getSession()).data.session?.access_token,
  }),
).admin;
const limit = 20;
type Product = ReturnType<typeof adminCatalogueProduct.parse>;
type Filters = Parameters<typeof api.productSummaries>[0];
const price = (paise: number | null) =>
  paise === null
    ? 'Price pending'
    : new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2,
      }).format(paise / 100);
const productUrl = (id: string) => '/products/' + encodeURIComponent(id);

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session has expired. Sign in again.';
    if (error.status === 403)
      return 'Access is unavailable. Verify your MFA and staff permissions.';
    if (error.status === 404) return 'Product unavailable.';
    if (error.status === 409)
      return 'The product changed or this slug is already in use. Check the latest data.';
    if (error.status === 400 || error.status === 422)
      return 'Check the product information and try again.';
  }
  return 'Catalogue request failed. Try again.';
}

function useRead<T>(
  key: string,
  read: (signal: AbortSignal) => Promise<T>,
  follow = true,
) {
  const { revision: observed, review } = useAdminCatalogueSync();
  const [result, set] = useState<{ key: string; data?: T; error?: string }>();
  const [retry, setRetry] = useState(0);
  const revision = key + ':' + retry + ':' + (follow ? observed : review);
  useEffect(() => {
    const abort = new AbortController();
    void read(abort.signal)
      .then((data) => {
        if (!abort.signal.aborted) set({ key: revision, data });
      })
      .catch((error) => {
        if (!abort.signal.aborted)
          set({ key: revision, error: errorText(error) });
      });
    return () => abort.abort();
  }, [revision]);
  return {
    ...(result?.key === revision ? result : {}),
    retry: () => setRetry((x) => x + 1),
  };
}

function Failed({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div role="alert">
      <p>{message}</p>
      {retry && <button onClick={retry}>Try again</button>}
    </div>
  );
}

export function ProductCounts({ revision = 0 }: { revision?: number }) {
  const state = useRead(String(revision), api.productCounts);
  if (state.error) return <Failed message={state.error} retry={state.retry} />;
  if (!state.data) return <p role="status">Loading catalogue summary…</p>;
  return (
    <dl className="product-counts" aria-label="Catalogue summary">
      {Object.entries(state.data).map(([label, count]) => (
        <div key={label}>
          <dt>
            {label.replace(/[A-Z]/g, (letter) => ' ' + letter.toLowerCase())}
          </dt>
          <dd>{count}</dd>
        </div>
      ))}
    </dl>
  );
}

function CollectionFilter({
  selected,
  change,
}: {
  selected: string;
  change: (id: string) => void;
}) {
  const list = useRead('collections', (signal) =>
    api.collections({ limit: 100 }, signal),
  );
  return (
    <label>
      Collection
      {list.error && (
        <span role="status"> Collection options unavailable.</span>
      )}
      <select
        value={selected}
        onChange={(e) => change(e.target.value)}
        disabled={!list.data}
      >
        <option value="">All collections</option>
        {list.data?.items.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function List({
  writable,
  canPreview,
}: {
  writable: boolean;
  canPreview: boolean;
}) {
  const [params, setParams] = useState(
    () => new URLSearchParams(location.search),
  );
  const [bulk, setBulk] = useState<'unpublish' | 'suspend'>();
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkNotice, setBulkNotice] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [typed, setTyped] = useState(params.get('q') ?? '');
  const [idSearch, setIdSearch] = useState(params.get('id') ?? '');
  const [searchError, setSearchError] = useState('');
  const [offset, setOffset] = useState(() => {
    const n = Number(params.get('offset'));
    return Number.isSafeInteger(n) && n >= 0 && n <= 10_000 ? n : 0;
  });
  const parsed = adminProductListQuery.safeParse({
    limit: String(limit),
    offset: String(offset),
    ...(params.get('q') ? { search: params.get('q') } : {}),
    ...(params.get('id') ? { productId: params.get('id') } : {}),
    ...(params.get('searchBy') ? { searchBy: params.get('searchBy') } : {}),
    ...(params.get('status') ? { status: params.get('status') } : {}),
    ...(params.get('collection')
      ? { collectionId: params.get('collection') }
      : {}),
    ...(params.get('availability')
      ? { availability: params.get('availability') }
      : {}),
    ...(params.get('inventory') ? { inventory: params.get('inventory') } : {}),
    ...(params.get('sort') ? { sort: params.get('sort') } : {}),
  });
  const filters: Filters = parsed.success ? parsed.data : { limit, offset };
  const list = useRead(JSON.stringify([filters, revision]), (signal) =>
    api.productSummaries(filters, signal),
  );
  const targets = (list.data?.items ?? []).filter(
    (item) => selected.includes(item.id) && item.status === 'published',
  );
  async function submitBulk() {
    if (!bulk || !targets.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      const result = await lifecycle.bulk({
        operation: bulk,
        items: targets.map(({ id, version }) => ({ id, version })),
      });
      const saved = result.filter((item) => item.ok).length;
      setBulkNotice(
        saved + ' saved · ' + (result.length - saved) + ' need review.',
      );
      setSelected([]);
      setRevision((value) => value + 1);
    } catch {
      setBulkNotice(
        'The bulk result could not be confirmed. Review the current catalogue before retrying.',
      );
    } finally {
      setBulkBusy(false);
      setBulk(undefined);
    }
  }
  function update(key: string, value: string) {
    setSelected([]);
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'offset') {
      next.delete('offset');
      setOffset(0);
    } else setOffset(Number(value));
    history.replaceState(null, '', '/products' + (next.size ? '?' + next : ''));
    setParams(next);
  }
  useEffect(() => {
    if (typed === (params.get('q') ?? '')) return;
    const q = typed.trim();
    if (/[%_*\\]/.test(q)) {
      setSearchError('Search without %, _, * or a backslash.');
      return;
    }
    const timer = setTimeout(() => {
      setSearchError('');
      update('q', q);
    }, 260);
    return () => clearTimeout(timer);
  }, [typed, params]);
  function select(key: string, label: string, options: [string, string][]) {
    return (
      <label>
        {label}
        <select
          value={params.get(key) ?? ''}
          onChange={(e) => update(key, e.target.value)}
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
  return (
    <>
      <ProductCounts revision={revision} />
      <div className="actions product-filters">
        <label>
          Search products
          <input
            value={typed}
            maxLength={80}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        {select('searchBy', 'Search field', [
          ['', 'Name'],
          ['slug', 'Slug'],
        ])}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const value = idSearch.trim();
            if (value && !uuid.safeParse(value).success) {
              setSearchError('Enter a valid product identifier.');
              return;
            }
            setSearchError('');
            update('id', value);
          }}
        >
          <label>
            Product ID
            <input
              value={idSearch}
              onChange={(e) => setIdSearch(e.target.value)}
            />
          </label>
          <button>Apply ID</button>
        </form>
        {select('status', 'Status', [
          ['', 'All statuses'],
          ['draft', 'Draft'],
          ['published', 'Published'],
          ['archived', 'Archived'],
        ])}
        <CollectionFilter
          selected={params.get('collection') ?? ''}
          change={(id) => update('collection', id)}
        />
        {lifecycleEnabled &&
          select('availability', 'Purchase availability', [
            ['', 'Any'],
            ['available', 'Available'],
            ['unavailable', 'Unavailable'],
          ])}
        {select('inventory', 'Inventory configuration', [
          ['', 'Any'],
          ['configured', 'Configured'],
          ['unconfigured', 'Unconfigured'],
        ])}
        {select('sort', 'Sort by', [
          ['', 'Display order'],
          ['name', 'Name'],
          ['recent', 'Recently created'],
        ])}
        {writable && (
          <a className="primary" href="/products/new">
            Create product
          </a>
        )}
      </div>
      {writable && lifecycleEnabled && targets.length > 0 && (
        <div className="actions">
          <button onClick={() => setBulk('unpublish')}>
            Unpublish {targets.length} selected
          </button>
          <button onClick={() => setBulk('suspend')}>
            Suspend sales for {targets.length} selected
          </button>
        </div>
      )}
      <p role="status">{bulkNotice}</p>
      {bulk && (
        <Dialog
          title="Confirm bulk catalogue change"
          close={() => {
            if (!bulkBusy) setBulk(undefined);
          }}
        >
          <p>
            {targets.length} published products will be checked individually.
            Their prices and history stay intact.
          </p>
          <button disabled={bulkBusy} onClick={() => void submitBulk()}>
            Confirm bulk change
          </button>
        </Dialog>
      )}
      {searchError && <p role="alert">{searchError}</p>}
      {list.error ? (
        <Failed message={list.error} retry={list.retry} />
      ) : !list.data ? (
        <p role="status">Loading products…</p>
      ) : (
        <>
          {list.data.items.length ? (
            <Table
              heads={[
                'Product',
                'Status',
                'Variants',
                'Eligible price',
                'Availability',
                'Collections',
                'Updated',
                'Actions',
              ]}
              rows={list.data.items.map((p) => [
                <div className="catalogue-title">
                  {p.image && canPreview && (
                    <StoredMediaPreview
                      key={p.image.assetId}
                      asset={p.image.assetId}
                      alt={p.image.alt}
                    />
                  )}
                  {writable && lifecycleEnabled && p.status === 'published' && (
                    <label>
                      <input
                        type="checkbox"
                        checked={selected.includes(p.id)}
                        onChange={(event) =>
                          setSelected(
                            event.target.checked
                              ? [...selected, p.id]
                              : selected.filter((id) => id !== p.id),
                          )
                        }
                      />{' '}
                      Select {p.name}
                    </label>
                  )}
                  <strong>
                    <a href={productUrl(p.id)}>{p.name}</a>
                  </strong>
                  <small>{p.slug}</small>
                </div>,
                <Status value={p.status} />,
                p.variantCount,
                price(p.startingPricePaise),
                p.availability === 'available' ? 'Available' : 'Unavailable',
                p.collectionCount,
                new Date(p.updatedAt).toLocaleDateString('en-IN'),
                <a
                  href={
                    productUrl(p.id) +
                    (writable && p.status !== 'archived' ? '/edit' : '')
                  }
                >
                  {writable && p.status !== 'archived' ? 'Edit' : 'View'}
                </a>,
              ])}
            />
          ) : (
            <p>No products match these filters.</p>
          )}
          <nav className="actions" aria-label="Product pages">
            <button
              onClick={() =>
                update('offset', String(Math.max(0, offset - limit)))
              }
              disabled={offset === 0}
            >
              Previous
            </button>
            <span role="status">Page {Math.floor(offset / limit) + 1}</span>
            <button
              disabled={list.data.nextOffset === null}
              onClick={() =>
                update('offset', String(list.data?.nextOffset ?? offset))
              }
            >
              Next
            </button>
          </nav>
        </>
      )}
    </>
  );
}

const slugify = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-+|-+$)/g, '')
    .slice(0, 120)
    .replace(/-+$/, '');
const fields = [
  ['name', 'Product name'],
  ['slug', 'Slug'],
  ['description', 'Description'],
  ['ingredients', 'Ingredients (one per line)'],
  ['allergens', 'Allergens (one per line)'],
  ['shelfLifeDays', 'Shelf life (days)'],
  ['storageInstructions', 'Storage instructions'],
  ['composition', 'Composition'],
  ['packaging', 'Packaging'],
  ['alcoholContent', 'Alcohol information'],
] as const;
type Key = (typeof fields)[number][0];
function initial(product?: Product, copy = false) {
  return {
    name: copy
      ? (product?.name.slice(0, 190) ?? '') + ' copy'
      : (product?.name ?? ''),
    slug: copy
      ? (product?.slug.slice(0, 110).replace(/-+$/, '') ?? '') + '-copy'
      : (product?.slug ?? ''),
    description: product?.description ?? '',
    ingredients: product?.ingredients?.join('\n') ?? '',
    allergens: product?.allergens?.join('\n') ?? '',
    shelfLifeDays: product?.shelfLifeDays?.toString() ?? '',
    storageInstructions: product?.storageInstructions ?? '',
    composition: product?.composition ?? '',
    packaging: product?.packaging ?? '',
    alcoholContent: product?.alcoholContent ?? '',
  };
}
function Editor({
  product,
  copy,
  onSaved,
}: {
  product?: Product;
  copy?: Product;
  onSaved?: (record: Product) => void;
}) {
  const original = useRef(initial(product ?? copy, !!copy));
  const [form, setForm] = useState(original.current);
  const [slugTouched, setSlugTouched] = useState(!!product || !!copy);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Key, string>>>(
    {},
  );
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [version, setVersion] = useState(product?.version);
  const lock = useRef(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(original.current);
  const unsaved = useRef(dirty);
  unsaved.current = dirty;
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      if (!unsaved.current) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function change(key: Key, value: string) {
    if (key === 'slug') setSlugTouched(true);
    setForm((prev) => ({
      ...prev,
      [key]: value,
      ...(key === 'name' && !slugTouched ? { slug: slugify(value) } : {}),
    }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || uncertain || conflict) return;
    setFieldErrors({});
    setError('');
    setNotice('');
    const none = (value: string) => value.trim() || null;
    const list = (value: string) =>
      value.trim()
        ? value
            .split('\n')
            .map((v) => v.trim())
            .filter(Boolean)
        : null;
    const data = {
      name: form.name,
      slug: form.slug,
      description: none(form.description),
      ingredients: list(form.ingredients),
      allergens: list(form.allergens),
      shelfLifeDays: form.shelfLifeDays.trim()
        ? Number(form.shelfLifeDays)
        : null,
      storageInstructions: none(form.storageInstructions),
      composition: none(form.composition),
      packaging: none(form.packaging),
      alcoholContent: none(form.alcoholContent),
    };
    const schema = catalogueProductCreate.safeParse(data);
    if (!schema.success) {
      const issues: Partial<Record<Key, string>> = {};
      for (const issue of schema.error.issues) {
        const field = fields.find(([key]) => key === issue.path[0]);
        if (field) issues[field[0]] = issue.message;
      }
      setFieldErrors(issues);
      const first = Object.keys(issues)[0];
      if (first) document.getElementById('catalogue-' + first)?.focus();
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      if (product) {
        const changes = Object.fromEntries(
          Object.keys(form)
            .filter((k) => form[k as Key] !== original.current[k as Key])
            .map((k) => [k, data[k as Key]]),
        );
        const patch = catalogueProductUpdate.parse({ ...changes, version });
        await api.updateProduct(product.id, patch);
        original.current = form;
        setNotice('Product changes saved.');
        setVersion(patch.version + 1);
        try {
          const refreshed = await api.product(product.id);
          onSaved?.(refreshed);
          if (refreshed.version !== patch.version + 1) {
            setConflict(true);
            setError(
              'Your changes were saved, then a newer revision arrived. Reload the current product before editing again.',
            );
          }
        } catch {
          setConflict(true);
          setError(
            'Your changes were saved. Reload the record to verify the latest data before editing again.',
          );
        }
      } else {
        const saved = await api.createProduct(schema.data);
        original.current = form;
        unsaved.current = false;
        location.assign(productUrl(saved.id));
      }
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) {
        if (product) setConflict(true);
        setError(
          product
            ? 'Product changed or the slug is already used. Reload the record before editing again.'
            : 'This slug is already in use. Choose another slug.',
        );
      } else if (
        failure instanceof ApiError &&
        (failure.code !== 'http' || (failure.status ?? 0) >= 500)
      ) {
        setUncertain(true);
        setError(
          'The save could not be confirmed. Check the catalogue before trying again; your form is still here.',
        );
      } else setError(errorText(failure));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      {copy && (
        <p>
          Copying general information only. The new draft starts without
          variants, stock, collections or photos.
        </p>
      )}
      {product?.status === 'published' && (
        <p>The published slug is locked to preserve public links.</p>
      )}
      {error && <Failed message={error} />}
      {notice && <p role="status">{notice}</p>}
      {(uncertain || conflict) &&
        (product ? (
          <button
            onClick={() => {
              if (!dirty || confirm('Discard unsaved changes and reload?'))
                location.reload();
            }}
          >
            Reload current product
          </button>
        ) : (
          <button
            onClick={async () => {
              try {
                const candidates = await api.productSummaries({
                  exactSlug: form.slug.trim(),
                  limit: 1,
                });
                const found = candidates.items.find(
                  (p) => p.slug === form.slug,
                );
                if (found) {
                  setError(
                    'A product with that slug exists. Review it before retrying.',
                  );
                  setNotice(
                    'Open the matching product from the product listing.',
                  );
                } else {
                  setUncertain(false);
                  setError(
                    'No matching product was found. Review the draft before retrying.',
                  );
                }
              } catch (e) {
                setError(errorText(e));
              }
            }}
          >
            Check whether draft was saved
          </button>
        ))}
      <form className="product-editor" noValidate onSubmit={submit}>
        <fieldset disabled={busy}>
          <legend>General information</legend>
          {fields.map(([key, label]) => {
            const attrs = {
              id: 'catalogue-' + key,
              value: form[key],
              onChange: (
                e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
              ) => change(key, e.target.value),
              'aria-invalid': !!fieldErrors[key],
              'aria-describedby': fieldErrors[key]
                ? 'catalogue-error-' + key
                : undefined,
            };
            return (
              <label key={key}>
                {label}
                {key === 'name' || key === 'slug' ? ' *' : ''}
                {key === 'name' || key === 'slug' || key === 'shelfLifeDays' ? (
                  <input
                    {...attrs}
                    required={key !== 'shelfLifeDays'}
                    type={key === 'shelfLifeDays' ? 'number' : 'text'}
                    readOnly={key === 'slug' && product?.status === 'published'}
                  />
                ) : (
                  <textarea {...attrs} rows={3} />
                )}
                {fieldErrors[key] && (
                  <span id={'catalogue-error-' + key} role="alert">
                    {fieldErrors[key]}
                  </span>
                )}
              </label>
            );
          })}
          <p>
            Leave unknown information blank. This form saves general information
            only.
          </p>
          {!product && <p>Save the draft before adding product photographs.</p>}
          <div className="actions">
            <button
              disabled={
                busy ||
                uncertain ||
                conflict ||
                (!!notice && !product) ||
                (!!product && !dirty)
              }
            >
              {busy ? 'Saving…' : product ? 'Save changes' : 'Save draft'}
            </button>
            <a href={product ? productUrl(product.id) : '/products'}>Cancel</a>
          </div>
        </fieldset>
      </form>
    </>
  );
}

function Detail({
  product: initialProduct,
  writable,
  canPreview,
  edit,
  preview,
}: {
  product: Product;
  writable: boolean;
  canPreview: boolean;
  edit: boolean;
  preview: boolean;
}) {
  const [product, setProduct] = useState(initialProduct);
  const [readinessRevision, refreshReadiness] = useState(0);
  const refreshLifecycle = () => {
    void api
      .product(initialProduct.id)
      .then((latest) => {
        setProduct(latest);
        if (latest.status !== 'archived') setArchived(false);
      })
      .catch(() =>
        setError(
          'Saved lifecycle state could not be refreshed. Reload this product.',
        ),
      );
  };
  const [archive, setArchive] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [archived, setArchived] = useState(false);
  const lock = useRef(false);
  const canEdit = writable && product.status !== 'archived' && !archived;
  const images = product.images;
  return (
    <>
      <div className="actions">
        <a href="/products">Products</a>
        {!preview && (
          <a href={productUrl(product.id) + '?preview=1'}>Protected preview</a>
        )}
        {preview && <a href={productUrl(product.id)}>Product details</a>}
        {!preview && !edit && canEdit && (
          <a href={productUrl(product.id) + '/edit'}>Edit product</a>
        )}
        {!preview && !edit && writable && (
          <a href={'/products/new?copy=' + product.id}>Duplicate as draft</a>
        )}
        {!preview && !edit && canEdit && (
          <button
            onClick={() => {
              setError('');
              setArchive(true);
            }}
          >
            Archive product
          </button>
        )}
      </div>
      {archived && <p role="status">Product archived.</p>}
      {error && <Failed message={error} />}
      <section className="catalogue-detail">
        <h2>{product.name}</h2>
        <p>
          <Status value={archived ? 'archived' : product.status} /> ·
          {product.availability === 'available'
            ? 'Available for purchase'
            : product.availability === 'paused'
              ? 'Sales temporarily paused'
              : product.availability === 'out_of_stock'
                ? 'Out of stock'
                : 'Unavailable for purchase'}
        </p>
        <p>
          <small>
            {product.slug} · {product.id}
          </small>
        </p>
        {preview && <p>Staff preview. Purchase actions are disabled.</p>}
        {(!edit || !canEdit) && (
          <p>{product.description ?? 'Description not provided.'}</p>
        )}
        {edit && canEdit && <Editor product={product} onSaved={setProduct} />}
        {edit && !canEdit && <p>This product is read-only.</p>}
        {!preview && lifecycleEnabled && (
          <LifecyclePanel
            kind="products"
            id={product.id}
            writable={writable}
            revision={product.version + ':' + readinessRevision}
            channels={{
              local: product.localEnabled === true,
              national: product.nationalEnabled === true,
            }}
            saved={refreshLifecycle}
          />
        )}
        <VariantManager
          key={product.id}
          api={api}
          productId={product.id}
          draft={product.status === 'draft'}
          onSaved={() => refreshReadiness((value) => value + 1)}
          writable={canEdit && !preview}
        />
        {canPreview && !preview ? (
          <ProductGallery
            productId={product.id}
            writable={canEdit}
            onSaved={() => refreshReadiness((value) => value + 1)}
          />
        ) : (
          <>
            <h3>Product photographs</h3>
            {canPreview && images.length ? (
              <StoredMediaPreview
                key={(images.find((i) => i.primary) ?? images[0]).assetId}
                asset={(images.find((i) => i.primary) ?? images[0]).assetId}
                alt={(images.find((i) => i.primary) ?? images[0]).alt}
              />
            ) : (
              <p>
                {images.length
                  ? images.length + ' private media reference(s).'
                  : 'No photographs recorded.'}
              </p>
            )}
          </>
        )}
        {!preview && (
          <ProductAssignments productId={product.id} writable={canEdit} />
        )}
      </section>
      {archive && (
        <Dialog
          title="Archive product?"
          close={() => {
            if (!busy) setArchive(false);
          }}
        >
          <p>
            This removes the product from the public catalogue and keeps its
            historical orders, associations and audit records.
          </p>
          {error && <p role="alert">{error}</p>}
          <button
            disabled={busy}
            onClick={async () => {
              if (lock.current) return;
              lock.current = true;
              setBusy(true);
              setError('');
              try {
                await api.archiveProduct(product.id, {
                  version: product.version,
                });
                setArchived(true);
                refreshLifecycle();
                setArchive(false);
              } catch (e) {
                setError(
                  e instanceof ApiError &&
                    (e.code !== 'http' ||
                      e.status === 409 ||
                      (e.status ?? 0) >= 500)
                    ? 'Archive was not confirmed. Reload this record before retrying.'
                    : errorText(e),
                );
              } finally {
                lock.current = false;
                setBusy(false);
              }
            }}
          >
            Confirm archive
          </button>
        </Dialog>
      )}
    </>
  );
}

export function LiveProducts({
  path,
  role,
}: {
  path: string;
  role: 'owner' | 'manager' | 'fulfilment';
}) {
  const writable =
    role !== 'fulfilment' && import.meta.env.MODE !== 'staging-local';
  if (path === '/products')
    return <List writable={writable} canPreview={role !== 'fulfilment'} />;
  const parts = path.split('/');
  const newProduct = parts[2] === 'new' && parts.length === 3;
  const query = new URLSearchParams(location.search);
  const selected = newProduct ? query.get('copy') : parts[2];
  const valid = selected && uuid.safeParse(selected).success;
  if (newProduct && !writable)
    return (
      <Failed message="This catalogue is read-only for your role or environment." />
    );
  if (newProduct && !selected) return <Editor />;
  if (
    !selected ||
    !valid ||
    (!newProduct &&
      parts.length > 3 &&
      !(parts.length === 4 && parts[3] === 'edit'))
  )
    return <Failed message="Product unavailable." />;
  return (
    <ProductRecord
      id={selected}
      writable={writable}
      canPreview={role !== 'fulfilment'}
      edit={parts[3] === 'edit' && query.get('preview') !== '1'}
      copy={newProduct}
      preview={query.get('preview') === '1'}
    />
  );
}

function ProductRecord({
  id,
  writable,
  canPreview,
  edit,
  copy,
  preview,
}: {
  id: string;
  writable: boolean;
  canPreview: boolean;
  edit: boolean;
  copy: boolean;
  preview: boolean;
}) {
  const loaded = useRead(id, (signal) => api.product(id, signal), false);
  if (loaded.error)
    return <Failed message={loaded.error} retry={loaded.retry} />;
  if (!loaded.data) return <p role="status">Loading product…</p>;
  return copy ? (
    <Editor copy={loaded.data} />
  ) : (
    <Detail
      product={loaded.data}
      writable={writable}
      canPreview={canPreview}
      edit={edit}
      preview={preview}
    />
  );
}
