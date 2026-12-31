import {
  confirmedCatalogueWrite,
  useAdminCatalogueSync,
} from './catalogue-sync';
import { LifecyclePanel, lifecycleEnabled } from './lifecycle';
import { CollectionCover } from './collection-cover';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  ApiError,
  apiClient,
  catalogueClient,
  merchandisingClient,
} from '@meloura/api-client';
import type { merchGroup } from '@meloura/contracts';
import { adminBrowserClient } from './supabase';
import { Dialog, Status } from './components/editor';
import { Table } from './components/operations';

const http = apiClient(
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787',
  {
    onConfirmedWrite: confirmedCatalogueWrite,
    token: async () =>
      (await adminBrowserClient().auth.getSession()).data.session?.access_token,
  },
);
const merch = merchandisingClient(http);
const products = catalogueClient(http).admin;
type Kind = 'categories' | 'collections';
type Group = ReturnType<typeof merchGroup.parse>;
type StatusValue = Group['status'];
const pageSize = 15;
const caption = (kind: Kind) =>
  kind === 'categories' ? 'Category' : 'Collection';
const writableEnv = import.meta.env.MODE !== 'staging-local';

function problem(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Sign in again.';
    if (error.status === 403)
      return 'This action requires current staff permissions and MFA.';
    if (error.status === 404) return 'This record is unavailable.';
    if (error.status === 409)
      return 'This record changed or the slug is already used. Review the latest data.';
    if (error.status === 422)
      return 'Check the lifecycle and membership rules before trying again.';
    if (error.status === 400) return 'Check the submitted fields.';
  }
  return 'The request could not be confirmed. Reload to review the saved records.';
}

function useRead<T>(
  key: string,
  read: (signal: AbortSignal) => Promise<T>,
  keepPrevious = false,
) {
  const { revision, review } = useAdminCatalogueSync();
  const generation = key + ':' + (keepPrevious ? review : revision);
  const [result, set] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    const control = new AbortController();
    void read(control.signal)
      .then((data) => {
        if (!control.signal.aborted) set({ key: generation, data });
      })
      .catch((error) => {
        if (!control.signal.aborted)
          set({ key: generation, error: problem(error) });
      });
    return () => control.abort();
  }, [generation]);
  return result?.key === generation || keepPrevious ? result : undefined;
}
function Result({
  value,
  children,
}: {
  value?: { error?: string };
  children: ReactNode;
}) {
  return !value ? (
    <p role="status">Loading…</p>
  ) : value.error ? (
    <p role="alert">{value.error}</p>
  ) : (
    children
  );
}
function Pagination({
  offset,
  next,
  change,
}: {
  offset: number;
  next: number | null;
  change: (value: number) => void;
}) {
  return offset > 0 || next !== null ? (
    <div className="actions">
      <button
        disabled={!offset}
        onClick={() => change(Math.max(0, offset - pageSize))}
      >
        Previous page
      </button>
      <button
        disabled={next === null}
        onClick={() => {
          if (next !== null) change(next);
        }}
      >
        Next page
      </button>
    </div>
  ) : null;
}
function Filters({
  label,
  apply,
}: {
  label: string;
  apply: (
    q: string,
    status?: StatusValue,
    sort?: 'display' | 'name' | 'updated',
  ) => void;
}) {
  return (
    <form
      className="actions"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        apply(
          String(form.get('q') ?? '').trim(),
          (form.get('status') || undefined) as StatusValue | undefined,
          form.get('sort') as 'display' | 'name' | 'updated',
        );
      }}
    >
      <label>
        {label}
        <input name="q" maxLength={80} />
      </label>
      <label>
        Status
        <select name="status">
          <option value="">All statuses</option>
          <option>draft</option>
          <option>published</option>
          <option>archived</option>
        </select>
      </label>
      <label>
        Sort
        <select name="sort">
          <option value="display">Display order</option>
          <option value="name">Name</option>
          <option value="updated">Recently updated</option>
        </select>
      </label>
      <button>Apply filters</button>
    </form>
  );
}
function position(value: FormDataEntryValue | null) {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text) || Number(text) > 2147483647)
    throw Error('Enter a nonnegative whole display position.');
  return Number(text);
}

export function Merchandising({
  path,
  writable,
}: {
  path: string;
  writable: boolean;
}) {
  const { review } = useAdminCatalogueSync();
  const [area, id] = path.slice(1).split('/');
  const kind: Kind = area === 'categories' ? 'categories' : 'collections';
  const canWrite = writable && writableEnv;
  const [filters, setFilters] = useState<{
    q?: string;
    status?: StatusValue;
    sort?: 'display' | 'name' | 'updated';
  }>({});
  const [offset, setOffset] = useState(0);
  const [retry, refresh] = useState(0);
  const result = useRead(
    JSON.stringify([kind, id, filters, offset, retry]),
    (signal) =>
      id
        ? Promise.resolve(null)
        : merch.groups(kind, { ...filters, limit: pageSize, offset }, signal),
  );
  if (id)
    return (
      <GroupDetail
        key={path + ':' + review}
        kind={kind}
        id={id}
        writable={canWrite}
      />
    );
  return (
    <>
      <div className="actions">
        <a href="/categories">Categories</a>
        <a href="/collections">Collections</a>
        {canWrite && (
          <a className="primary" href={path + '/new'}>
            Create {caption(kind).toLowerCase()}
          </a>
        )}
      </div>
      <Filters
        label={'Search ' + kind}
        apply={(q, status, sort) => {
          setFilters({ q, status, sort });
          setOffset(0);
        }}
      />
      <Result value={result}>
        <Table
          heads={[
            'Name',
            'Slug / ID',
            'Status',
            'Products',
            'Order',
            'Updated',
          ]}
          rows={(result?.data?.items ?? []).map((g) => [
            <>
              <a href={path + '/' + g.id}>{g.name}</a>
              {g.description && <p>{g.description}</p>}
              {g.informational && <small>Informational</small>}
              {g.featured && <small>Featured</small>}
            </>,
            <>
              {g.slug}
              <br />
              <small>{g.id}</small>
            </>,
            <Status value={g.status} />,
            g.productCount,
            g.position,
            <time dateTime={g.updatedAt}>
              {new Date(g.updatedAt).toLocaleString()}
            </time>,
          ])}
        />
        {result?.data && (
          <Pagination
            offset={offset}
            next={result.data.nextOffset}
            change={setOffset}
          />
        )}
      </Result>
      {result?.error && (
        <button onClick={() => refresh(retry + 1)}>Retry list</button>
      )}
    </>
  );
}

function GroupDetail({
  kind,
  id,
  writable,
}: {
  kind: Kind;
  id: string;
  writable: boolean;
}) {
  const [revision, refresh] = useState(0);
  const fresh = () => refresh((value) => value + 1);
  const result = useRead(
    id + ':' + revision,
    (signal) =>
      id === 'new' ? Promise.resolve(null) : merch.group(kind, id, signal),
    true,
  );
  const group = result?.data;
  return (
    <>
      <a href={'/' + kind}>Back to {kind}</a>
      <Result value={result}>
        {(group || id === 'new') && (
          <>
            {(group ? writable && group.status !== 'archived' : writable) ? (
              <GroupForm kind={kind} group={group ?? undefined} saved={fresh} />
            ) : (
              <>
                <h2>{group?.name ?? 'Read-only workspace'}</h2>
                {group && (
                  <>
                    <Status value={group.status} />
                    <p>{group.description}</p>
                  </>
                )}
              </>
            )}
            {group && lifecycleEnabled && (
              <LifecyclePanel
                kind={kind}
                id={group.id}
                revision={group.updatedAt}
                writable={writable}
                saved={fresh}
              />
            )}
            {group && kind === 'collections' && (
              <CollectionCover
                key={group.id}
                collectionId={group.id}
                collectionVersion={group.updatedAt}
                writable={writable && group.status !== 'archived'}
                saved={fresh}
              />
            )}
            {group && (
              <Members
                kind={kind}
                group={group}
                writable={
                  writable &&
                  group.status !== 'archived' &&
                  !group.informational
                }
                saved={fresh}
              />
            )}
          </>
        )}
      </Result>
      {result?.error && <button onClick={fresh}>Reload record</button>}
    </>
  );
}

function GroupForm({
  kind,
  group,
  saved,
}: {
  kind: Kind;
  group?: Group;
  saved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [suggested, setSuggested] = useState(group?.slug ?? '');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const val = (field: string) => String(form.get(field) ?? '').trim();
    setBusy(true);
    setError('');
    try {
      const data = {
        name: val('name'),
        slug: val('slug'),
        description: val('description') || null,
        position: position(form.get('position')),
        ...(kind === 'collections'
          ? {
              featured: form.has('featured'),
              informational: form.has('informational'),
              seoTitle: val('seoTitle') || null,
              seoDescription: val('seoDescription') || null,
            }
          : {}),
      };
      if (group) {
        await merch.update(kind, group.id, {
          ...data,
          updatedAt: group.updatedAt,
        });
        saved();
      } else {
        const result = await merch.create(kind, data);
        location.assign('/' + kind + '/' + result.id);
      }
    } catch (e) {
      setError(
        e instanceof ApiError
          ? problem(e)
          : 'Use a name, an unused lowercase URL slug and a valid display order.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h2>{group?.name ?? 'New ' + caption(kind).toLowerCase()}</h2>
      <p>
        {group?.status ?? 'Draft on creation'} · Publication is managed
        separately.
      </p>
      <form className="product-editor" onSubmit={(event) => void save(event)}>
        <fieldset disabled={busy}>
          <legend>{caption(kind)} information</legend>
          <label>
            Name
            <input
              name="name"
              defaultValue={group?.name}
              required
              maxLength={200}
              onChange={(event) => {
                if (!group)
                  setSuggested(
                    event.target.value
                      .normalize('NFKD')
                      .toLowerCase()
                      .replace(/[\u0300-\u036f]/g, '')
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-|-$/g, '')
                      .slice(0, 120)
                      .replace(/-$/, ''),
                  );
              }}
            />
          </label>
          <label>
            Slug
            <input
              name="slug"
              value={suggested}
              onChange={(e) => setSuggested(e.target.value)}
              readOnly={group?.status === 'published'}
              required
              maxLength={120}
            />
          </label>
          <label>
            Description
            <textarea
              name="description"
              defaultValue={group?.description ?? ''}
              maxLength={5000}
            />
          </label>
          <label>
            Display order
            <input
              name="position"
              type="number"
              min="0"
              max="2147483647"
              defaultValue={group?.position ?? 0}
              required
            />
          </label>
          {kind === 'collections' && (
            <>
              <label>
                <input
                  type="checkbox"
                  name="featured"
                  defaultChecked={group?.featured}
                />{' '}
                Featured collection
              </label>
              <label>
                <input
                  type="checkbox"
                  name="informational"
                  defaultChecked={group?.informational}
                />{' '}
                Informational collection
              </label>
              <label>
                SEO page title
                <input
                  name="seoTitle"
                  defaultValue={group?.seoTitle ?? ''}
                  maxLength={120}
                />
              </label>
              <label>
                SEO description
                <textarea
                  name="seoDescription"
                  defaultValue={group?.seoDescription ?? ''}
                  maxLength={320}
                />
              </label>
            </>
          )}
        </fieldset>
        <div className="actions">
          <button disabled={busy}>
            {group ? 'Save changes' : 'Save draft'}
          </button>
          {group && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              Archive {caption(kind).toLowerCase()}
            </button>
          )}
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {confirm && group && (
        <Dialog
          title={'Archive ' + caption(kind).toLowerCase() + '?'}
          close={() => {
            if (!busy) setConfirm(false);
          }}
        >
          <p>
            This removes the record from discovery. Product links and history
            are retained.
          </p>
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await merch.archive(kind, group.id, group.updatedAt);
                saved();
              } catch (e) {
                setError(problem(e));
                setConfirm(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            Confirm archive
          </button>
        </Dialog>
      )}
    </section>
  );
}

function Members({
  kind,
  group,
  writable,
  saved,
}: {
  kind: Kind;
  group: Group;
  writable: boolean;
  saved: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusValue>();
  const [candidateOffset, setCandidateOffset] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  async function addSelected() {
    if (busy || !selected.length) return;
    setBusy(true);
    setError('');
    try {
      await merch.add(kind, group.id, selected, group.updatedAt);
      setSelected([]);
      setMessage('Selected products assigned.');
      saved();
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }
  const [busy, setBusy] = useState(false);
  const members = useRead(group.updatedAt + ':' + offset, (signal) =>
    merch.members(kind, group.id, { limit: pageSize, offset }, signal),
  );
  const candidates = useRead(
    JSON.stringify([
      group.id,
      search,
      status,
      candidateOffset,
      group.updatedAt,
    ]),
    (signal) =>
      writable && search
        ? products.productSummaries(
            { search, status, limit: pageSize, offset: candidateOffset },
            signal,
          )
        : Promise.resolve(null),
  );
  async function change(productId: string, value?: number) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (value === undefined)
        await merch.remove(kind, group.id, productId, group.updatedAt);
      else
        await merch.assign(kind, group.id, productId, group.updatedAt, value);
      setMessage(
        value === undefined ? 'Product removed.' : 'Product membership saved.',
      );
      saved();
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Product memberships">
      <h3>Product memberships</h3>
      {group.informational && (
        <p>Informational collections have no product assignments.</p>
      )}
      {error && (
        <p role="alert">
          {error} <button onClick={saved}>Reload record</button>
        </p>
      )}
      <p role="status">{message}</p>
      <Result value={members}>
        <Table
          heads={['Product', 'Status', 'Position', 'Actions']}
          rows={(members?.data?.items ?? []).map((item) => [
            <a href={'/products/' + item.id}>{item.name}</a>,
            <Status value={item.status} />,
            item.position,
            writable ? (
              <div className="actions">
                {kind === 'collections' && item.status !== 'archived' && (
                  <form
                    key={item.position}
                    className="actions"
                    onSubmit={(event) => {
                      event.preventDefault();
                      try {
                        void change(
                          item.id,
                          position(
                            new FormData(event.currentTarget).get('position'),
                          ),
                        );
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  >
                    <label>
                      Position for {item.name}
                      <input
                        name="position"
                        type="number"
                        min="0"
                        max="2147483647"
                        defaultValue={item.position}
                        required
                      />
                    </label>
                    <button disabled={busy}>Save position</button>
                  </form>
                )}
                <button
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Remove this product membership?'))
                      void change(item.id);
                  }}
                >
                  Remove product
                </button>
              </div>
            ) : (
              'Read-only'
            ),
          ])}
        />
        {members?.data && (
          <Pagination
            offset={offset}
            next={members.data.nextOffset}
            change={setOffset}
          />
        )}
      </Result>
      {writable && (
        <>
          <Filters
            label="Find a product to assign"
            apply={(q, s) => {
              setSearch(q);
              setStatus(s);
              setCandidateOffset(0);
            }}
          />
          {search && (
            <Result value={candidates}>
              <Table
                heads={['Product', 'Status', 'Action']}
                rows={(candidates?.data?.items ?? []).map((item) => [
                  item.name,
                  <Status value={item.status} />,
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.includes(item.id)}
                      disabled={
                        busy ||
                        item.status === 'archived' ||
                        members?.data?.items.some(
                          (member) => member.id === item.id,
                        ) === true ||
                        (selected.length >= 20 && !selected.includes(item.id))
                      }
                      onChange={(event) =>
                        setSelected(
                          event.target.checked
                            ? [...selected, item.id]
                            : selected.filter((id) => id !== item.id),
                        )
                      }
                    />
                    Select {item.name}
                  </label>,
                ])}
              />
              <button
                disabled={busy || selected.length === 0}
                onClick={() => void addSelected()}
              >
                Assign selected products ({selected.length})
              </button>
              {candidates?.data && (
                <Pagination
                  offset={candidateOffset}
                  next={candidates.data.nextOffset}
                  change={setCandidateOffset}
                />
              )}
            </Result>
          )}
        </>
      )}
    </section>
  );
}

export function ProductAssignments({
  productId,
  writable,
}: {
  productId: string;
  writable: boolean;
}) {
  const [kind, setKind] = useState<Kind>('categories');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [revision, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const view = useRead(
    JSON.stringify([kind, productId, query, offset, revision]),
    (signal) =>
      merch.groups(
        kind,
        {
          productId,
          q: query,
          assigned: query ? undefined : '1',
          limit: pageSize,
          offset,
        },
        signal,
      ),
  );
  async function change(group: Group) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (group.membershipPosition === null)
        await merch.add(kind, group.id, [productId], group.updatedAt);
      else await merch.remove(kind, group.id, productId, group.updatedAt);
      refresh(revision + 1);
      setMessage('Product assignments saved.');
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Product classifications and collections">
      <h3>Categories and collections</h3>
      <label>
        Relationship
        <select
          value={kind}
          onChange={(event) => {
            setKind(event.target.value as Kind);
            setOffset(0);
          }}
        >
          <option value="categories">Categories</option>
          <option value="collections">Collections</option>
        </select>
      </label>
      <form
        className="actions"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(
            String(
              new FormData(event.currentTarget).get('search') ?? '',
            ).trim(),
          );
          setOffset(0);
        }}
      >
        <label>
          Find {kind}
          <input name="search" maxLength={80} />
        </label>
        <button>Search</button>
      </form>
      <p>{query ? 'Matching records' : 'Current assignments'}</p>
      <p role="status">{message}</p>
      {error && (
        <p role="alert">
          {error}{' '}
          <button onClick={() => refresh(revision + 1)}>
            Reload assignments
          </button>
        </p>
      )}
      <Result value={view}>
        <Table
          heads={[caption(kind), 'Status', 'Assignment', 'Action']}
          rows={(view?.data?.items ?? []).map((group) => [
            <a href={'/' + kind + '/' + group.id}>{group.name}</a>,
            <Status value={group.status} />,
            group.membershipPosition === null ? 'Unassigned' : 'Assigned',
            writable && group.status !== 'archived' && !group.informational ? (
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    group.membershipPosition === null ||
                    window.confirm('Remove this product membership?')
                  )
                    void change(group);
                }}
              >
                {group.membershipPosition === null ? 'Assign ' : 'Remove from '}
                {group.name}
              </button>
            ) : (
              'Read-only'
            ),
          ])}
        />
        {view?.data && (
          <Pagination
            offset={offset}
            next={view.data.nextOffset}
            change={setOffset}
          />
        )}
      </Result>
    </section>
  );
}
