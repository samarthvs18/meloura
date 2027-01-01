import {
  reviewCatalogue,
  useAdminCatalogueSync,
  useCatalogueObserver,
} from './catalogue-sync';
import { lazy, Suspense } from 'react';
import { AuthGate, SignOut, StaffDirectory } from './auth';
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { getHealth } from '@meloura/api-client';
import { startingPrice } from '@meloura/contracts/catalogue';
import '@meloura/design-tokens/tokens.css';
import {
  repo,
  settingsDefaults,
  type Data,
  type Item,
  type Group,
  type Role,
} from './repository';
import {
  Editor,
  CollectionEditor,
  MediaEditor,
  Dialog,
  Status,
  type Save,
} from './components/editor';
import {
  Customers,
  Discounts,
  Inventory,
  money,
  OrderDetail,
  Orders,
  RecordForm,
  Reports,
  Table,
} from './components/operations';
import './theme.css';
const LiveOrders = lazy(() =>
  import('./live-orders').then((m) => ({ default: m.LiveOrders })),
);
const InventoryCatalogue = lazy(() =>
  import('./inventory-catalogue').then((m) => ({
    default: m.InventoryCatalogue,
  })),
);
const Merchandising = lazy(() =>
  import('./merchandising').then((m) => ({ default: m.Merchandising })),
);
const LiveProducts = lazy(() =>
  import('./products').then((m) => ({ default: m.LiveProducts })),
);
const ProductCounts = lazy(() =>
  import('./products').then((m) => ({ default: m.ProductCounts })),
);
const StorageMedia = lazy(() =>
  import('./storage-media').then((m) => ({ default: m.StorageMedia })),
);
const nav = [
  ['/', 'Overview'],
  ['/products', 'Products'],
  ['/collections', 'Collections'],
  ['/categories', 'Categories'],
  ['/media', 'Media'],
  ['/orders', 'Orders'],
  ['/inventory', 'Inventory'],
  ['/delivery', 'Delivery'],
  ['/discounts', 'Discounts'],
  ['/customers', 'Customers'],
  ['/content', 'Content'],
  ['/analytics', 'Analytics'],
  ['/staff', 'Staff'],
  ['/settings', 'Settings'],
  ['/audit-logs', 'Audit logs'],
] as const;
const ownerOnly = [
  '/staff',
  '/settings',
  '/audit-logs',
  '/discounts',
  '/analytics',
  '/customers',
  '/delivery',
];
const demoProducts =
  import.meta.env.DEV &&
  import.meta.env.MODE !== 'staging-local' &&
  import.meta.env.VITE_ADMIN_PRODUCT_MODE === 'demo';
const fulfilment = [
  '/',
  '/orders',
  '/inventory',
  ...(!demoProducts ? ['/products'] : []),
];
function allowed(path: string, role: Role) {
  return (
    role === 'owner' ||
    (role === 'manager' && !ownerOnly.includes(path)) ||
    (role === 'fulfilment' && fulfilment.includes(path))
  );
}
function Products({ data, save }: { data: Data; save: Save }) {
  const [q, setQ] = useState(''),
    [status, setStatus] = useState(''),
    [sort, setSort] = useState('menu'),
    [page, setPage] = useState(0),
    [archive, setArchive] = useState<Item | null>(null);
  const rows = data.products.filter(
    (p) =>
      p.name.toLowerCase().includes(q.toLowerCase()) &&
      (!status || p.publication === status),
  );
  if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <div className="actions">
        <label>
          Search products
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <label>
          Publication
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All</option>
            {['draft', 'published', 'archived'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="menu">Catalogue order</option>
            <option value="name">Name A–Z</option>
          </select>
        </label>
        <a className="primary" href="/products/new">
          Create product
        </a>
      </div>
      <Table
        heads={[
          'Photo',
          'Product',
          'Collections',
          'Packs',
          'From',
          'Status',
          'Completeness',
          'Actions',
        ]}
        rows={rows.slice(page * 8, page * 8 + 8).map((p) => {
          const price = startingPrice(p.variants);
          return [
            p.images[0]?.src ? (
              <img className="thumbnail" src={p.images[0].src} alt="" />
            ) : (
              'Pending'
            ),
            <>
              <strong>{p.name}</strong>
              <small>{p.id}</small>
            </>,
            data.collections
              .filter((c) => c.productIds.includes(p.id))
              .map((c) => c.title)
              .join(', '),
            p.variants.length,
            price === null ? 'Pending' : money(price),
            <Status value={p.publication} />,
            p.metadata.ingredients &&
            p.metadata.allergens &&
            p.images.some((i) => i.src)
              ? 'Core details present'
              : 'Review pending',
            <>
              <a href={'/products/' + p.id + '/edit'}>Edit</a>{' '}
              <button onClick={() => setArchive(p)}>Archive</button>
            </>,
          ];
        })}
      />
      <p className="actions">
        <button disabled={!page} onClick={() => setPage(page - 1)}>
          Previous
        </button>{' '}
        Page {page + 1} · {rows.length} products{' '}
        <button
          disabled={(page + 1) * 8 >= rows.length}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </p>
      {archive && (
        <Dialog
          title={'Archive ' + archive.name + '?'}
          close={() => setArchive(null)}
        >
          <button
            onClick={async () => {
              await save(
                {
                  ...data,
                  products: data.products.map((p) =>
                    p.id === archive.id ? { ...p, publication: 'archived' } : p,
                  ),
                },
                'Archive',
                'product',
                archive.id,
              );
              setArchive(null);
            }}
          >
            Confirm archive
          </button>
        </Dialog>
      )}
    </>
  );
}
const newProduct = (): Item => ({
  id: crypto.randomUUID(),
  slug: '',
  name: '',
  publication: 'draft',
  metadata: {},
  variants: [],
  images: [],
});
const newCollection = (): Group => ({
  id: crypto.randomUUID(),
  slug: '',
  title: '',
  description: '',
  preview: true,
  publication: 'draft',
  productIds: [],
  images: [],
});
function App({
  role,
  finance,
  refund,
}: {
  role: Role;
  finance: boolean;
  refund: boolean;
}) {
  const requestedPath = location.pathname.replace(/\/$/, '') || '/';
  const path = requestedPath === '/dashboard' ? '/' : requestedPath;
  const area = '/' + (path.split('/')[1] ?? '');
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(''),
    [toast, setToast] = useState(''),
    [collapsed, collapse] = useState(false),
    [reset, setReset] = useState(false),
    [health, setHealth] = useState(''),
    [group, setGroup] = useState<Group | null>(null),
    [media, setMedia] = useState(''),
    [draft] = useState(() => newProduct());
  const liveProducts = !demoProducts && area === '/products';
  const liveMerch =
    !demoProducts && (area === '/collections' || area === '/categories');
  const liveInventory = !demoProducts && path === '/inventory';
  const liveSync =
    !demoProducts &&
    (liveProducts ||
      liveMerch ||
      liveInventory ||
      area === '/media' ||
      path === '/');
  useCatalogueObserver(liveSync);
  const sync = useAdminCatalogueSync();
  const editorDirtyRisk =
    path.split('/').filter(Boolean).length > 1 || area === '/media';
  useEffect(() => {
    if (liveProducts || liveMerch || liveInventory) return;
    repo
      .read()
      .then(setData)
      .catch((e) => setError(e.message));
  }, [liveProducts, liveMerch, liveInventory]);
  const save: Save = async (next, action, entity, id) => {
    setData(await repo.write(next, role, action, entity, id));
    setToast(action + ' · ' + entity + ' saved locally.');
  };
  const title =
    path === '/login'
      ? 'Mock sign-in'
      : path === '/products/new'
        ? 'Create product'
        : path.endsWith('/edit')
          ? 'Edit product'
          : path.startsWith('/orders/')
            ? 'Order detail'
            : (nav.find(([r]) => r === path)?.[1] ??
              (path === '/runtime'
                ? 'Runtime check'
                : liveMerch
                  ? area === '/categories'
                    ? 'Category details'
                    : 'Collection details'
                  : area === '/products'
                    ? 'Product details'
                    : 'Page unavailable'));
  const edit = path.match(/^\/products\/([^/]+)\/edit$/)?.[1],
    orderId = path.match(/^\/orders\/([^/]+)$/)?.[1];
  let body;
  if (!demoProducts && (path === '/orders' || orderId))
    body = <LiveOrders orderId={orderId} canCancel={refund} />;
  else if (liveProducts) body = <LiveProducts path={path} role={role} />;
  else if (liveMerch)
    body = <Merchandising path={path} writable={role !== 'fulfilment'} />;
  else if (liveInventory)
    body = (
      <InventoryCatalogue
        revision={sync.revision}
        editable={role !== 'fulfilment'}
        owner={role === 'owner'}
      />
    );
  else if (error) body = <p role="alert">{error}</p>;
  else if (!data) body = <p role="status">Loading demo data…</p>;
  else if (!allowed(area, role) && path !== '/runtime')
    body = <p role="alert">This staff role cannot access this workspace.</p>;
  else if (path === '/' || path === '/runtime')
    body = (
      <>
        <div className="actions">
          <a className="primary" href="/orders">
            Review orders
          </a>
          {role !== 'fulfilment' && <a href="/products/new">Create product</a>}
          <button
            onClick={async () => {
              try {
                setHealth(
                  (
                    await getHealth(
                      import.meta.env.VITE_API_BASE_URL ||
                        'http://127.0.0.1:8787',
                    )
                  ).data.status,
                );
              } catch {
                setHealth('Unavailable');
              }
            }}
          >
            Check API connection
          </button>
          <span role="status" aria-label="API status">
            {health}
          </span>
        </div>
        {!demoProducts && <ProductCounts />}
        {demoProducts && role === 'owner' && <Reports data={data} />}
        <h2>{demoProducts ? 'Recent demo orders' : 'Orders'}</h2>
        {demoProducts ? (
          <Orders orders={data.orders.slice(0, 5)} finance={finance} />
        ) : (
          <a href="/orders">Open local order management</a>
        )}
      </>
    );
  else if (path === '/products') body = <Products data={data} save={save} />;
  else if (path === '/products/new' || edit) {
    const item = edit ? data.products.find((p) => p.id === edit) : draft;
    body = item ? (
      <Editor item={item} data={data} save={save} />
    ) : (
      <p>Product unavailable.</p>
    );
  } else if (path === '/collections')
    body = (
      <>
        <button onClick={() => setGroup(newCollection())}>
          Create collection
        </button>
        <Table
          heads={['Collection', 'Status', 'Products', 'Edit']}
          rows={[...data.collections]
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
            .map((c) => [
              c.title,
              <Status value={c.publication} />,
              c.productIds.length,
              <button onClick={() => setGroup(c)}>Edit {c.title}</button>,
            ])}
        />
        {group && (
          <Dialog
            title={group.title || 'New collection'}
            close={() => setGroup(null)}
          >
            <CollectionEditor
              item={group}
              data={data}
              save={async (...args) => {
                await save(...args);
                setGroup(null);
              }}
            />
          </Dialog>
        )}
      </>
    );
  else if (path === '/media' && !demoProducts)
    body = <StorageMedia key={sync.review} />;
  else if (path === '/media') {
    const p = data.products.find((x) => x.id === media) ?? data.products[0];
    body = (
      <>
        <h2>Prototype media</h2>
        <p>
          Select a product to manage its images. Local file previews expire on
          reload.
        </p>
        <label>
          Product
          <select
            value={p?.id ?? ''}
            onChange={(e) => setMedia(e.target.value)}
          >
            {data.products.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        {p && (
          <MediaEditor
            images={p.images}
            onChange={(images) =>
              void save(
                {
                  ...data,
                  products: data.products.map((x) =>
                    x.id === p.id ? { ...x, images } : x,
                  ),
                },
                'Update',
                'media',
                p.id,
              )
            }
          />
        )}
      </>
    );
  } else if (path === '/orders')
    body = <Orders orders={data.orders} finance={finance} />;
  else if (orderId) {
    const o = data.orders.find((x) => x.id === orderId);
    body = o ? (
      <OrderDetail item={o} data={data} save={save} owner={refund} />
    ) : (
      <p>Order unavailable.</p>
    );
  } else if (path === '/inventory')
    body = (
      <Inventory data={data} save={save} editable={role !== 'fulfilment'} />
    );
  else if (path === '/delivery' || path === '/settings') {
    const keys =
      path === '/delivery'
        ? [
            'pickup',
            'radius',
            'hours',
            'cutoff',
            'preparation',
            'zones',
            'packaging',
            'eligibility',
            'channels',
          ]
        : [
            'identity',
            'contact',
            'hours',
            'currency',
            'timezone',
            'order',
            'notifications',
          ];
    const value = Object.fromEntries(
      keys.map((k) => [k, data.settings[k as keyof typeof settingsDefaults]]),
    );
    body = (
      <>
        {path === '/delivery' && (
          <>
            <p>
              Future channels: Shiprocket Quick and Domestic. Shipment actions
              are simulated in Orders.
            </p>
            <Orders orders={data.orders} finance={finance} />
          </>
        )}
        <RecordForm
          value={value}
          onSave={(v) =>
            void save(
              {
                ...data,
                settings: { ...data.settings, ...v, currency: 'INR' },
              },
              'Update',
              'settings',
              area,
            )
          }
        />
      </>
    );
  } else if (path === '/discounts')
    body = <Discounts data={data} save={save} />;
  else if (path === '/customers') body = <Customers data={data} />;
  else if (path === '/content')
    body = (
      <RecordForm
        value={data.content}
        preview
        onSave={(content) =>
          void save({ ...data, content }, 'Update', 'content', 'home')
        }
      />
    );
  else if (path === '/analytics') body = <Reports data={data} full />;
  else if (path === '/staff') body = <StaffDirectory />;
  else if (path === '/audit-logs')
    body = (
      <Table
        heads={['Time', 'Actor', 'Action', 'Entity', 'ID', 'Summary']}
        rows={data.audit.map((a) => [
          new Date(a.time).toLocaleString('en-IN'),
          a.actor,
          a.action,
          a.entity,
          a.id,
          a.summary,
        ])}
      />
    );
  else
    body = (
      <p>
        That admin page is unavailable. <a href="/">Return to overview</a>
      </p>
    );
  return (
    <div
      data-theme="admin"
      className={'admin ' + (collapsed ? 'collapsed' : '')}
    >
      <a className="skip" href="#work">
        Skip to workspace
      </a>
      <aside className="rail">
        <a href="/" className="wordmark">
          MÉLOURA
        </a>
        <button
          aria-controls="admin-nav"
          aria-expanded={!collapsed}
          onClick={() => collapse(!collapsed)}
        >
          Navigation
        </button>
        <nav id="admin-nav" aria-label="Admin workspace">
          {nav
            .filter(
              ([r]) =>
                (r !== '/categories' || !demoProducts) && allowed(r, role),
            )
            .map(([r, l]) => (
              <a
                key={r}
                href={r}
                aria-current={area === r ? 'page' : undefined}
              >
                {l}
              </a>
            ))}
        </nav>
      </aside>
      <div className="workspace">
        <header>
          <span>
            {liveProducts || liveMerch
              ? 'Live catalogue'
              : 'Workspace · prototype modules'}
          </span>
          <div>
            {role} · <a href="/account/security">Account security</a>{' '}
            <SignOut />
          </div>
        </header>
        <main id="work">
          <nav aria-label="Breadcrumb">
            <a href="/">Workspace</a> / {title}
          </nav>
          <h1>{title}</h1>
          {liveSync && sync.status === 'delayed' && (
            <p role="status">
              Catalogue synchronization is delayed. Saved data stays in the
              database.
            </p>
          )}
          {liveSync && sync.revision > sync.review && editorDirtyRisk && (
            <p role="status">
              New catalogue changes are available.{' '}
              <button
                onClick={() => {
                  if (
                    window.confirm(
                      'Refresh this catalogue record? Unsaved editor changes will be discarded.',
                    )
                  )
                    reviewCatalogue();
                }}
              >
                Review latest saved data
              </button>
            </p>
          )}
          <Suspense fallback={<p role="status">Loading workspace…</p>}>
            {body}
          </Suspense>
          <p role="status" aria-live="polite">
            {toast}
          </p>
          {role === 'owner' && !liveProducts && !liveMerch && (
            <button className="reset" onClick={() => setReset(true)}>
              Reset demo data
            </button>
          )}
          {reset && (
            <Dialog title="Reset demo data?" close={() => setReset(false)}>
              <p>Local demo edits will be replaced by the starting fixtures.</p>
              <button
                onClick={async () => {
                  setData(await repo.reset(role));
                  setReset(false);
                  setError('');
                  setGroup(null);
                  setToast('Demo data reset.');
                }}
              >
                Confirm reset
              </button>
            </Dialog>
          )}
        </main>
      </div>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(
  <AuthGate>
    {(role, access, identity) => (
      <App
        key={identity + '/:' + role}
        role={role}
        finance={access.finance}
        refund={access.refund}
      />
    )}
  </AuthGate>,
);
