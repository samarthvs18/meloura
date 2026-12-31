import { confirmedCatalogueWrite } from './catalogue-sync';
import { useEffect, useState, useRef } from 'react';
import { ApiError, apiClient } from '@meloura/api-client';
import {
  mediaActions,
  mediaGallery,
  mediaProducts,
  mediaReport,
  mediaSaved,
} from '@meloura/contracts';
import { adminBrowserClient } from './supabase';
import { Dialog } from './components/editor';
const base = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787';
const prefix = '/v1/media/manage';
const token = async () =>
  (await adminBrowserClient().auth.getSession()).data.session?.access_token;
const api = (timeoutMs?: number) =>
  apiClient(base, {
    token,
    timeoutMs,
    onConfirmedWrite: confirmedCatalogueWrite,
  });
type Row = ReturnType<typeof mediaGallery.parse>[number];
type Action = ReturnType<typeof mediaActions.parse>;
const maxBytes = 2 * 1024 * 1024;
export async function normalizePhotograph(file: File) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error('Choose a JPEG, PNG or WebP source up to 10 MiB.');
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const tag = (start: number, end: number) =>
    String.fromCharCode(...head.slice(start, end));
  const signature =
    head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff
      ? 'image/jpeg'
      : head[0] === 0x89 && tag(1, 4) === 'PNG'
        ? 'image/png'
        : tag(0, 4) === 'RIFF' && tag(8, 12) === 'WEBP'
          ? 'image/webp'
          : null;
  if (signature !== file.type)
    throw Error(
      'The file contents do not match a supported photograph format.',
    );
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw Error('This image could not be decoded.');
  }
  try {
    if (
      bitmap.width > 6000 ||
      bitmap.height > 6000 ||
      bitmap.width * bitmap.height > 16000000
    )
      throw Error('Source dimensions exceed the preview limit.');
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Image conversion unavailable.');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    );
    if (!blob || blob.size > maxBytes)
      throw Error('The normalized image exceeds 2 MiB. Use a smaller source.');
    return blob;
  } finally {
    bitmap.close();
  }
}
export function StoredMediaPreview({
  asset,
  alt,
  cover = false,
}: {
  cover?: boolean;
  asset: string | null;
  alt: string | null;
}) {
  const [preview, setPreview] = useState<{ asset: string; url?: string }>();
  useEffect(() => {
    let active = true,
      url = '';
    const controller = new AbortController();
    if (asset)
      void (async () => {
        const key = await token();
        if (!active) return;
        if (!key) throw Error('Preview authorization unavailable');
        const response = await fetch(
          new URL(
            prefix + (cover ? '/cover-preview/' : '/preview/') + asset,
            base,
          ),
          {
            headers: { Authorization: 'Bearer ' + key },
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(8000),
            ]),
          },
        );
        if (!response.ok) throw Error('Preview unavailable');
        const blob = await response.blob();
        if (active) {
          url = URL.createObjectURL(blob);
          setPreview({ asset, url });
        }
      })().catch(() => {
        if (active) setPreview({ asset });
      });
    return () => {
      active = false;
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [asset, cover]);
  const visible = preview?.asset === asset ? preview?.url : undefined;
  return visible ? (
    <img className="stored-media-preview" src={visible} alt={alt ?? ''} />
  ) : (
    <p>
      {asset && preview?.asset !== asset
        ? 'Loading preview…'
        : 'Preview unavailable'}
    </p>
  );
}
function PendingPreview({ file }: { file: File }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    let url = '';
    void normalizePhotograph(file)
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);
  return src ? <img className="stored-media-preview" src={src} alt="" /> : null;
}
export function StorageMedia() {
  const [products, setProducts] = useState<
    ReturnType<typeof mediaProducts.parse>
  >([]);
  const [selected, select] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void api()
      .request(prefix + '/products', mediaProducts)
      .then((r) => {
        if (active) {
          setProducts(r);
          select(r[0]?.id ?? '');
        }
      })
      .catch(() => {
        if (active) setError('Could not load the media catalogue.');
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section>
      <h2>Media library</h2>
      <p>Choose a product to manage its photographs.</p>
      {error && <p role="alert">{error}</p>}
      <label>
        Database product
        <select
          value={selected}
          onChange={(event) => select(event.target.value)}
        >
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name} · {product.status}
            </option>
          ))}
        </select>
      </label>
      {selected && (
        <ProductGallery
          key={selected}
          productId={selected}
          writable={import.meta.env.MODE !== 'staging-local'}
        />
      )}
    </section>
  );
}

export function ProductGallery({
  productId,
  writable,
  onSaved,
}: {
  productId: string;
  writable: boolean;
  onSaved?: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [report, setReport] = useState<ReturnType<
    typeof mediaReport.parse
  > | null>(null);
  const [message, msg] = useState('');
  const [error, err] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [queue, setQueue] = useState<{
    files: File[];
    replace?: string;
  } | null>(null);
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  const route = prefix + '/products/' + productId;
  const revision = rows.every((row) => row.updated_at)
    ? JSON.stringify(rows.map((row) => [row.id, row.updated_at]))
    : undefined;
  function writeRoute(path: string, replace?: string, guard = true) {
    const query = new URLSearchParams();
    if (replace) query.set('replace', replace);
    if (guard && revision) query.set('revision', revision);
    return route + path + (query.size ? '?' + query : '');
  }
  async function refresh() {
    setRows(await api().request(route, mediaGallery));
    setLoaded(true);
    onSaved?.();
  }
  useEffect(() => {
    const controller = new AbortController();
    void api()
      .request(route, mediaGallery, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) {
          setRows(result);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) err('Could not load this gallery.');
      });
    return () => controller.abort();
  }, [route, retry]);
  async function run(work: () => Promise<void>) {
    if (lock.current || !loaded) return;
    lock.current = true;
    setBusy(true);
    err('');
    msg('');
    try {
      await work();
    } catch (e) {
      const message =
        e instanceof ApiError
          ? e.status === 401
            ? 'Your session expired. Sign in again.'
            : e.status === 403
              ? 'Check your media permissions and MFA.'
              : e.status === 409
                ? 'The gallery changed or reached a limit. Review the gallery and media usage before trying again.'
                : 'The upload or update could not be confirmed. Refresh and review the gallery before retrying.'
          : e instanceof Error
            ? e.message
            : 'Media request failed.';
      err(message);
      setLoaded(false);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  function submit(action: Action) {
    return run(async () => {
      await api().request(writeRoute('/actions'), mediaSaved, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      });
      setConfirm(null);
      msg('Gallery saved.');
      await refresh();
    });
  }
  function choose(files: File[], replace?: string) {
    if (!busy && files.length) {
      if (files.length > (replace ? 1 : 10)) {
        err('Select up to ten files, or one replacement.');
        return;
      }
      setQueue({ files, replace });
      err('');
    }
  }
  function upload() {
    return run(async () => {
      if (!queue) return;
      let sent = 0;
      try {
        for (const file of queue.files) {
          msg('Validating image ' + (sent + 1) + '…');
          const blob = await normalizePhotograph(file);
          msg('Uploading image ' + (sent + 1) + '…');
          await api(30_000).request(
            writeRoute('/upload', queue.replace, Boolean(queue.replace)),
            mediaSaved,
            {
              method: 'POST',
              body: blob,
              headers: { 'Content-Type': 'image/png' },
            },
          );
          msg(++sent + ' image(s) stored.');
        }
      } finally {
        setQueue((current) =>
          current ? { ...current, files: current.files.slice(sent) } : null,
        );
      }
      setQueue(null);
      await refresh();
    });
  }
  return (
    <section id="product-photographs" aria-label="Product photographs">
      <h3>Product photographs</h3>
      <p>
        Photographs remain private until the image and its parent product are
        published.
      </p>
      {!loaded && !error && <p role="status">Loading gallery…</p>}
      {error && <p role="alert">{error}</p>}
      {!loaded && error && (
        <button
          onClick={() => {
            err('');
            setConfirm(null);
            setRetry((value) => value + 1);
          }}
        >
          Reload gallery
        </button>
      )}
      {loaded && (
        <>
          {writable && (
            <label
              className="drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                choose(Array.from(e.dataTransfer.files));
              }}
            >
              Select or drop gallery images
              <input
                type="file"
                multiple
                disabled={busy}
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  choose(Array.from(e.target.files ?? []));
                  e.target.value = '';
                }}
              />
            </label>
          )}
          {writable && !!queue?.files.length && (
            <div>
              <p>
                {queue.files.length} image(s) queued{' '}
                {queue.replace
                  ? 'for replacement. The replacement starts private and needs new alt text'
                  : ''}
                .
              </p>
              <ul
                className="media-grid"
                aria-label="Local previews, not stored"
              >
                {queue.files.map((file, index) => (
                  <li key={index}>
                    {index === 0 && <PendingPreview file={file} />}
                    <span>{file.name}</span>{' '}
                    <button
                      disabled={busy}
                      onClick={() =>
                        setQueue({
                          ...queue,
                          files: queue.files.filter(
                            (_, position) => position !== index,
                          ),
                        })
                      }
                    >
                      Remove from queue
                    </button>
                  </li>
                ))}
              </ul>
              <button disabled={busy} onClick={upload}>
                Upload selected images
              </button>{' '}
              <button disabled={busy} onClick={() => setQueue(null)}>
                Clear selection
              </button>
            </div>
          )}
          <p role="status">{message}</p>
          <div className="media-grid">
            {rows.map((r, n) => (
              <article key={r.id}>
                <StoredMediaPreview
                  key={r.media_asset_id}
                  asset={r.media_asset_id}
                  alt={r.alt_text}
                />
                <p>
                  {r.is_primary ? 'Primary · ' : ''}
                  {r.published ? 'Published' : 'Draft'}
                </p>
                <p>
                  Position {(r.sort_order ?? n) + 1} ·{' '}
                  {r.width && r.height
                    ? r.width + ' × ' + r.height + ' px'
                    : 'Dimensions unavailable'}
                </p>
                {r.media_assets && (
                  <p>
                    {r.media_assets.bytes.toLocaleString()} bytes ·{' '}
                    {r.media_assets.state}
                  </p>
                )}
                {r.updated_at && (
                  <p>
                    Updated{' '}
                    <time dateTime={r.updated_at}>
                      {new Date(r.updated_at).toLocaleString()}
                    </time>
                  </p>
                )}
                {writable && (
                  <>
                    <form
                      key={r.updated_at}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const alt = String(
                          new FormData(e.currentTarget).get('alt') ?? '',
                        ).trim();
                        void submit({
                          operation: 'alt',
                          imageId: r.id,
                          alt: alt || null,
                        });
                      }}
                    >
                      <label>
                        Image alternative text
                        <input
                          name="alt"
                          defaultValue={r.alt_text ?? ''}
                          maxLength={500}
                        />
                      </label>
                      <button disabled={busy}>Save alt text</button>
                    </form>
                    <button
                      disabled={busy || r.is_primary}
                      onClick={() =>
                        submit({ operation: 'primary', imageId: r.id })
                      }
                    >
                      Set primary image
                    </button>
                    <button
                      disabled={busy || n === 0}
                      onClick={() => {
                        const ids = rows.map((x) => x.id);
                        [ids[n - 1], ids[n]] = [ids[n], ids[n - 1]];
                        void submit({ operation: 'order', ids });
                      }}
                    >
                      Move image earlier
                    </button>
                    <button
                      disabled={busy || n === rows.length - 1}
                      onClick={() => {
                        const ids = rows.map((item) => item.id);
                        [ids[n], ids[n + 1]] = [ids[n + 1], ids[n]];
                        void submit({ operation: 'order', ids });
                      }}
                    >
                      Move image later
                    </button>
                    {r.published && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          submit({ operation: 'unpublish', imageId: r.id })
                        }
                      >
                        Make image private
                      </button>
                    )}
                    <button
                      disabled={
                        busy || r.published || !r.alt_text || !r.media_asset_id
                      }
                      onClick={() =>
                        submit({ operation: 'publish', imageId: r.id })
                      }
                    >
                      Publish image
                    </button>
                    <label>
                      Replace stored image
                      <input
                        type="file"
                        disabled={busy}
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          choose(Array.from(e.target.files ?? []), r.id);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button disabled={busy} onClick={() => setConfirm(r.id)}>
                      Archive stored image
                    </button>
                  </>
                )}
              </article>
            ))}
          </div>
          {!rows.length && <p>No images in this gallery.</p>}
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                setReport(await api().request(route + '/report', mediaReport));
                msg('Usage checked. No files deleted.');
              })
            }
          >
            Check media usage
          </button>
          {report && (
            <p>
              {report.assets} recorded assets · {report.recordedBytes} recorded
              bytes · {report.review.length} older records to review ·{' '}
              {report.untrackedPrefixes.length} untracked prefixes ·{' '}
              {report.missingPrefixes.length} missing prefixes.{' '}
              {report.truncated ? 'Partial report.' : ''}
            </p>
          )}
          {confirm && (
            <Dialog
              title="Archive this stored image?"
              close={() => setConfirm(null)}
            >
              <p>
                The image will leave the gallery. Its private file is retained.
              </p>
              <button
                disabled={busy}
                onClick={() =>
                  submit({ operation: 'archive', imageId: confirm })
                }
              >
                Confirm image archive
              </button>
            </Dialog>
          )}
        </>
      )}
    </section>
  );
}
