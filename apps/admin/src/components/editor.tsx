import { useEffect, useState, type ReactNode } from 'react';
import type { ProductImage } from '@meloura/contracts/catalogue';
import {
  validateProduct,
  type Data,
  type Item,
  type Group,
} from '../repository';
export type Save = (
  data: Data,
  action: string,
  entity: string,
  id: string,
) => Promise<void>;
export function Field({
  label,
  value,
  set,
  type = 'text',
}: {
  label: string;
  value: string | number;
  set: (s: string) => void;
  type?: string;
}) {
  return (
    <label>
      {label}
      <input type={type} value={value} onChange={(e) => set(e.target.value)} />
    </label>
  );
}
export function Status({ value }: { value: string }) {
  return (
    <span className="status" data-status={value}>
      {value}
    </span>
  );
}
export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      aria-label={title}
      onCancel={close}
    >
      <h2>{title}</h2>
      {children}
      <button onClick={close}>Close</button>
    </dialog>
  );
}
const keys = [
  'description',
  'ingredients',
  'allergens',
  'composition',
  'weight',
  'shelfLife',
  'storage',
  'packaging',
  'delivery',
  'alcoholContent',
  'cocoaPercentage',
] as const;
export function MediaEditor({
  images,
  onChange,
}: {
  images: ProductImage[];
  onChange: (images: ProductImage[]) => void;
}) {
  const [error, setError] = useState('');
  function pick(files: FileList | null, replace?: string) {
    if (!files) return;
    const additions: ProductImage[] = [];
    for (const file of Array.from(files)) {
      if (
        !/^image\/(jpeg|png|webp|avif)$/.test(file.type) ||
        file.size > 5 * 1024 * 1024
      ) {
        setError('Choose JPG, PNG, WebP or AVIF files up to 5 MB.');
        return;
      }
    }
    setError('');
    for (const file of Array.from(files))
      additions.push({
        id: crypto.randomUUID(),
        src: URL.createObjectURL(file),
        alt: '',
        ratio: 1,
        placeholder: false,
      });
    if (replace) {
      const old = images.find((i) => i.id === replace);
      onChange(
        images.map((i) =>
          i.id === replace
            ? { ...i, src: additions[0]?.src ?? i.src, placeholder: false }
            : i,
        ),
      );
      if (old?.src.startsWith('blob:')) URL.revokeObjectURL(old.src);
    } else onChange([...images, ...additions]);
  }
  return (
    <section>
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          pick(e.dataTransfer.files);
        }}
      >
        Select or drop images
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/avif"
          onChange={(e) => pick(e.target.files)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="media-grid">
        {images.map((i, n) => (
          <article key={i.id}>
            {i.src ? <img src={i.src} alt={i.alt} /> : <p>Photo pending</p>}
            <Status
              value={
                i.placeholder
                  ? 'Placeholder'
                  : i.primary
                    ? 'Primary'
                    : 'Local preview'
              }
            />
            <Field
              label="Alternative text"
              value={i.alt}
              set={(alt) =>
                onChange(images.map((x) => (x.id === i.id ? { ...x, alt } : x)))
              }
            />
            <button
              onClick={() =>
                onChange(images.map((x) => ({ ...x, primary: x.id === i.id })))
              }
            >
              Make primary
            </button>
            <button
              disabled={!n}
              onClick={() => {
                const copy = [...images];
                [copy[n - 1], copy[n]] = [copy[n], copy[n - 1]];
                onChange(copy);
              }}
            >
              Move earlier
            </button>
            <label>
              Replace image
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={(e) => pick(e.target.files, i.id)}
              />
            </label>
            <button
              onClick={() => {
                onChange(images.filter((x) => x.id !== i.id));
                if (i.src.startsWith('blob:')) URL.revokeObjectURL(i.src);
              }}
            >
              Remove image
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
export function Editor({
  item,
  data,
  save,
}: {
  item: Item;
  data: Data;
  save: Save;
}) {
  const [p, set] = useState(item),
    [groups, setGroups] = useState(
      data.collections
        .filter((c) => c.productIds.includes(item.id))
        .map((c) => c.id),
    ),
    [dirty, dirtySet] = useState(false),
    [error, setError] = useState(''),
    [tab, setTab] = useState('Details');
  function revise(value: Item) {
    set(value);
    dirtySet(true);
  }
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (dirty) e.preventDefault();
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  async function submit(publication: Item['publication']) {
    try {
      const next = { ...p, publication };
      validateProduct(next, data.products);
      await save(
        {
          ...data,
          products: [...data.products.filter((x) => x.id !== p.id), next],
          collections: data.collections.map((c) => ({
            ...c,
            productIds: groups.includes(c.id)
              ? [...new Set([...c.productIds, p.id])]
              : c.productIds.filter((x) => x !== p.id),
          })),
        },
        'Save',
        'product',
        p.id,
      );
      set(next);
      dirtySet(false);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <div className="tabs" aria-label="Editor sections">
        {['Details', 'Variants', 'Images', 'Preview'].map((t) => (
          <button aria-pressed={tab === t} key={t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Details' && (
        <div className="fields">
          <Field
            label="Product name"
            value={p.name}
            set={(name) => revise({ ...p, name })}
          />
          <Field
            label="Slug"
            value={p.slug}
            set={(slug) => revise({ ...p, slug })}
          />
          {keys.map((k) => (
            <Field
              label={k}
              key={k}
              value={p.metadata[k] ?? ''}
              set={(value) =>
                revise({
                  ...p,
                  metadata: { ...p.metadata, [k]: value || undefined },
                })
              }
            />
          ))}
          <Field
            label="Preparation time"
            value={p.prep ?? ''}
            set={(prep) => revise({ ...p, prep })}
          />
          <label>
            <input
              type="checkbox"
              checked={!!p.featured}
              onChange={(e) => revise({ ...p, featured: e.target.checked })}
            />{' '}
            Featured
          </label>
          {data.collections.map((c) => (
            <label key={c.id}>
              <input
                type="checkbox"
                checked={groups.includes(c.id)}
                onChange={(e) => {
                  dirtySet(true);
                  setGroups(
                    e.target.checked
                      ? [...groups, c.id]
                      : groups.filter((id) => id !== c.id),
                  );
                }}
              />
              {c.title}
            </label>
          ))}
        </div>
      )}
      {tab === 'Variants' && (
        <>
          <p>
            Prices are independent. Compare larger packs with smaller
            combinations before publishing.
          </p>
          {p.variants.map((v) => (
            <div className="variant fields" key={v.id}>
              {(
                ['sku', 'pieces', 'pricePaise', 'weight', 'dimensions'] as const
              ).map((k) => (
                <Field
                  key={k}
                  label={
                    k === 'pricePaise'
                      ? 'Price (paise)'
                      : k === 'pieces'
                        ? 'Pack size'
                        : k
                  }
                  value={v[k] ?? ''}
                  set={(s) =>
                    revise({
                      ...p,
                      variants: p.variants.map((x) =>
                        x.id === v.id
                          ? {
                              ...x,
                              [k]:
                                k === 'pieces'
                                  ? Number(s)
                                  : k === 'pricePaise'
                                    ? s === ''
                                      ? null
                                      : Number(s)
                                    : s,
                            }
                          : x,
                      ),
                    })
                  }
                />
              ))}
              <select
                aria-label="Availability"
                value={v.inventory}
                onChange={(e) =>
                  revise({
                    ...p,
                    variants: p.variants.map((x) =>
                      x.id === v.id
                        ? {
                            ...x,
                            inventory: e.target.value as typeof v.inventory,
                          }
                        : x,
                    ),
                  })
                }
              >
                <option value="unknown">Unknown</option>
                <option value="available">Available</option>
                <option value="unavailable">Disabled</option>
              </select>
              <button
                onClick={() =>
                  revise({
                    ...p,
                    variants: p.variants.filter((x) => x.id !== v.id),
                  })
                }
              >
                Remove variant
              </button>
            </div>
          ))}
          <button
            onClick={() =>
              revise({
                ...p,
                variants: [
                  ...p.variants,
                  {
                    id: crypto.randomUUID(),
                    pieces: 1,
                    pricePaise: null,
                    inventory: 'unknown',
                  },
                ],
              })
            }
          >
            Add variant
          </button>
        </>
      )}
      {tab === 'Images' && (
        <MediaEditor
          images={p.images}
          onChange={(images) => revise({ ...p, images })}
        />
      )}
      {tab === 'Preview' && (
        <article className="preview">
          <h2>{p.name || 'Product preview'}</h2>
          {p.images.find((i) => i.primary && i.src)?.src || p.images[0]?.src ? (
            <img
              alt="Product preview"
              src={
                p.images.find((i) => i.primary && i.src)?.src ||
                p.images[0]?.src
              }
            />
          ) : (
            <p>Photograph pending</p>
          )}
          <p>{p.metadata.description}</p>
          {p.variants.map((v) => (
            <p key={v.id}>
              {v.pieces} pieces ·{' '}
              {v.pricePaise === null
                ? 'Price pending'
                : '₹' + v.pricePaise / 100}
            </p>
          ))}
        </article>
      )}
      <p>
        {keys.filter((k) => !p.metadata[k]).length} metadata fields pending ·{' '}
        <Status value={p.publication} />
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        {(['draft', 'published', 'archived'] as const).map((s) => (
          <button key={s} onClick={() => submit(s)}>
            {s === 'draft'
              ? 'Save draft'
              : s === 'published'
                ? 'Publish demo product'
                : 'Archive product'}
          </button>
        ))}
      </div>
    </>
  );
}
export function CollectionEditor({
  item,
  data,
  save,
}: {
  item: Group;
  data: Data;
  save: Save;
}) {
  const [c, set] = useState(item);
  const [error, report] = useState('');
  return (
    <div className="fields">
      {(['title', 'slug', 'description', 'cover', 'order'] as const).map(
        (k) => (
          <Field
            label={k}
            key={k}
            value={c[k] ?? ''}
            set={(s) => set({ ...c, [k]: k === 'order' ? Number(s) : s })}
          />
        ),
      )}
      {(['featured', 'preview'] as const).map((k) => (
        <label key={k}>
          <input
            type="checkbox"
            checked={!!c[k]}
            onChange={(e) => set({ ...c, [k]: e.target.checked })}
          />
          {k}
        </label>
      ))}
      <label>
        Publication
        <select
          value={c.publication}
          onChange={(e) =>
            set({ ...c, publication: e.target.value as Group['publication'] })
          }
        >
          {['draft', 'published', 'archived'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {data.products.map((p) => (
        <label key={p.id}>
          <input
            type="checkbox"
            checked={c.productIds.includes(p.id)}
            onChange={(e) =>
              set({
                ...c,
                productIds: e.target.checked
                  ? [...c.productIds, p.id]
                  : c.productIds.filter((id) => id !== p.id),
              })
            }
          />
          {p.name}
        </label>
      ))}
      <button
        onClick={async () => {
          if (
            !c.title.trim() ||
            !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.slug) ||
            data.collections.some((x) => x.id !== c.id && x.slug === c.slug)
          ) {
            report('Enter a name and unique slug.');
            return;
          }
          await save(
            {
              ...data,
              collections: [
                ...data.collections.filter((x) => x.id !== c.id),
                c,
              ],
            },
            'Save',
            'collection',
            c.id,
          );
        }}
      >
        Save collection
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
