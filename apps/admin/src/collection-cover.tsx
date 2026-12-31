import { confirmedCatalogueWrite } from './catalogue-sync';
import { useEffect, useState } from 'react';
import { apiClient } from '@meloura/api-client';
import { coverAction, coverGallery, mediaSaved } from '@meloura/contracts';
import { adminBrowserClient } from './supabase';
import { normalizePhotograph, StoredMediaPreview } from './storage-media';

const client = apiClient(
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787',
  {
    onConfirmedWrite: confirmedCatalogueWrite,
    token: async () =>
      (await adminBrowserClient().auth.getSession()).data.session?.access_token,
    timeoutMs: 30000,
  },
);
export function CollectionCover({
  collectionId,
  collectionVersion,
  writable,
  saved,
}: {
  collectionId: string;
  collectionVersion: string;
  writable: boolean;
  saved: () => void;
}) {
  const [loaded, setLoaded] = useState<{
    version: string;
    gallery: ReturnType<typeof coverGallery.parse>;
  }>();
  const data = loaded?.gallery;
  // A membership edit changes the collection revision before the gallery refetch finishes.
  const refreshing = loaded?.version !== collectionVersion;
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const route =
    '/v1/media/manage/collections/' + encodeURIComponent(collectionId);
  useEffect(() => {
    const controller = new AbortController();
    void client
      .request(route, coverGallery, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted)
          setLoaded({ version: collectionVersion, gallery: data });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Could not load collection covers.');
      });
    return () => controller.abort();
  }, [route, retry, collectionVersion]);
  async function run(work: () => Promise<unknown>, message: string) {
    if (busy || refreshing || !writable) return;
    setBusy(true);
    setError('');
    try {
      await work();
      setStatus(message);
      setRetry((value) => value + 1);
      saved();
    } catch {
      setError(
        'The cover could not be saved. Review the image and latest collection before retrying.',
      );
    } finally {
      setBusy(false);
    }
  }
  function action(
    input: ReturnType<typeof coverAction.parse>,
    message: string,
  ) {
    return run(
      () =>
        client.request(route + '/actions', mediaSaved, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(coverAction.parse(input)),
        }),
      message,
    );
  }
  return (
    <section aria-label="Collection cover" aria-busy={busy || refreshing}>
      <h3>Collection cover</h3>
      <p>
        The current public cover stays in place until a new cover is approved.
      </p>
      {!data && !error && <p role="status">Loading cover photographs…</p>}
      {error && (
        <p role="alert">
          {error}{' '}
          <button
            onClick={() => {
              setError('');
              setRetry(retry + 1);
            }}
          >
            Reload covers
          </button>
        </p>
      )}
      <p role="status">{status}</p>
      {data && (
        <>
          {data.items.length === 0 && <p>No cover photograph.</p>}
          <div className="media-grid">
            {data.items.map((item) => (
              <article key={item.id}>
                <p>
                  {item.state === 'draft' ? 'Private draft' : 'Approved cover'}
                </p>
                <StoredMediaPreview asset={item.id} alt={item.alt} cover />
                <p>
                  {item.width} × {item.height} px ·{' '}
                  {item.bytes.toLocaleString()} bytes
                </p>
                {writable && (
                  <>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        const alt =
                          String(
                            new FormData(event.currentTarget).get('alt') ?? '',
                          ).trim() || null;
                        void action(
                          {
                            operation: 'alt',
                            assetId: item.id,
                            updatedAt: data.updatedAt,
                            alt,
                          },
                          'Cover alternative text saved.',
                        );
                      }}
                    >
                      <label>
                        Cover alternative text
                        <input
                          name="alt"
                          defaultValue={item.alt ?? ''}
                          maxLength={500}
                          required={item.state === 'published'}
                        />
                      </label>
                      <button disabled={refreshing || busy}>
                        Save cover alt text
                      </button>
                    </form>
                    {item.state === 'draft' && (
                      <button
                        disabled={refreshing || busy || !item.alt}
                        onClick={() =>
                          void action(
                            {
                              operation: 'publish',
                              assetId: item.id,
                              updatedAt: data.updatedAt,
                            },
                            'Cover approved.',
                          )
                        }
                      >
                        Approve cover
                      </button>
                    )}
                    <button
                      disabled={refreshing || busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            'Archive this cover? Its private file will be retained.',
                          )
                        )
                          void action(
                            {
                              operation: 'archive',
                              assetId: item.id,
                              updatedAt: data.updatedAt,
                            },
                            'Cover archived.',
                          );
                      }}
                    >
                      Archive cover
                    </button>
                  </>
                )}
              </article>
            ))}
          </div>
          {writable && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!file) return;
                void run(async () => {
                  setStatus('Validating cover…');
                  const image = await normalizePhotograph(file);
                  setStatus('Uploading cover…');
                  await client.request(
                    route +
                      '/upload?' +
                      new URLSearchParams({ updatedAt: data.updatedAt }),
                    mediaSaved,
                    {
                      method: 'POST',
                      headers: { 'Content-Type': 'image/png' },
                      body: image,
                    },
                  );
                }, 'Private cover saved.');
              }}
            >
              <label>
                Select a cover photograph
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={refreshing || busy}
                  onChange={(event) => setFile(event.target.files?.[0])}
                />
              </label>
              <button disabled={refreshing || busy || !file}>
                Upload cover
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
