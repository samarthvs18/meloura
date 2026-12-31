import { confirmedCatalogueWrite } from './catalogue-sync';
import { useEffect, useRef, useState } from 'react';
import { ApiError, apiClient, lifecycleClient } from '@meloura/api-client';
import type {
  lifecycleInput,
  lifecycleReadiness,
  variantLifecycle,
} from '@meloura/contracts';
import { adminBrowserClient } from './supabase';
import { Dialog, Status } from './components/editor';

export const lifecycle = lifecycleClient(
  apiClient(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787', {
    onConfirmedWrite: confirmedCatalogueWrite,
    token: async () =>
      (await adminBrowserClient().auth.getSession()).data.session?.access_token,
  }),
);
export const lifecycleEnabled = import.meta.env.MODE !== 'staging-local';
type Readiness = ReturnType<typeof lifecycleReadiness.parse>;
type Variant = ReturnType<typeof variantLifecycle.parse>;
type Command = ReturnType<typeof lifecycleInput.parse>;
type Kind = 'products' | 'collections' | 'categories';
const messages: Record<string, string> = {
  description: 'Add the approved description.',
  ingredients: 'Enter the approved ingredients.',
  allergens:
    'Enter the verified allergen declaration, including an explicit declaration when appropriate.',
  storage: 'Enter shelf life and storage instructions.',
  packaging: 'Enter the approved packaging information.',
  alcohol:
    'Enter the verified alcohol declaration or confirmed non-applicability.',
  active_pack: 'Activate at least one independently priced pack.',
  pack_dimensions:
    'Enter verified net weight, packed weight and all dimensions for active packs.',
  approved_photo:
    'Approve at least one validated product photograph with alt text.',
  delivery_channel: 'Purchase requires an approved delivery channel.',
  no_confirmed_stock: 'No confirmed ready stock is currently available.',
  sales_paused: 'Sales are temporarily suspended.',
  collection_cover: 'An approved collection cover can be added.',
  empty_collection: 'The commercial collection has no published products.',
};
function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Sign in again.';
    if (error.status === 403) return 'Check your role and MFA.';
    if (error.status === 409)
      return 'This record changed. Reload its current state and review before retrying.';
    if (error.status === 422)
      return 'The operation did not meet the current readiness or lifecycle rules.';
  }
  return 'The request could not be confirmed. Review the saved state before retrying.';
}

export function LifecyclePanel({
  kind,
  id,
  writable,
  revision,
  saved,
  channels,
}: {
  kind: Kind;
  id: string;
  writable: boolean;
  revision?: string | number;
  saved: () => void;
  channels?: { local: boolean; national: boolean };
}) {
  // The readiness request temporarily unmounts the form. Preserve only edited
  // fields so a refreshed value on the other channel is still respected.
  const [draft, setDraft] = useState<{
    id: string;
    local?: boolean;
    national?: boolean;
  }>();
  const edits = draft?.id === id ? draft : undefined;
  const [loaded, setLoaded] = useState<{ key: string; value: Readiness }>();
  const [attempt, reload] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Command['operation']>();
  const [history, setHistory] =
    useState<Awaited<ReturnType<typeof lifecycle.history>>>();
  const [historyOpen, setHistoryOpen] = useState(false);
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const key = JSON.stringify([kind, id, revision, attempt]);
  const readiness = loaded?.key === key ? loaded.value : undefined;
  useEffect(() => {
    const abort = new AbortController();
    void lifecycle
      .readiness(kind, id, abort.signal)
      .then((result) => {
        if (!abort.signal.aborted) setLoaded({ key, value: result });
      })
      .catch((error) => {
        if (!abort.signal.aborted) setError(errorText(error));
      });
    return () => abort.abort();
  }, [key]);
  useEffect(() => {
    if (!historyOpen) return;
    const abort = new AbortController();
    void lifecycle
      .history(kind, id, abort.signal)
      .then((result) => {
        if (!abort.signal.aborted) setHistory(result);
      })
      .catch((error) => {
        if (!abort.signal.aborted) setError(errorText(error));
      });
    return () => abort.abort();
  }, [kind, id, historyOpen, attempt]);
  async function update(
    operation: Command['operation'],
    extra: Partial<Command> = {},
  ) {
    if (!readiness || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await lifecycle.update(kind, id, {
        operation,
        ...(kind === 'products'
          ? { version: readiness.version ?? undefined }
          : { updatedAt: readiness.updatedAt }),
        ...(operation === 'publish' ? { confirmed: true } : {}),
        ...extra,
      });
      setConfirm(undefined);
      if (operation === 'channels') setDraft(undefined);
      setNotice('Lifecycle change saved.');
      reload((value) => value + 1);
      saved();
      heading.current?.focus();
    } catch (error) {
      setConfirm(undefined);
      setError(errorText(error));
      reload((value) => value + 1);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  const label = kind === 'categories' ? 'category' : kind.slice(0, -1);
  const action = (
    operation: Command['operation'],
    text: string,
    disabled = false,
  ) => (
    <button disabled={busy || disabled} onClick={() => setConfirm(operation)}>
      {text}
    </button>
  );
  return (
    <section aria-label="Publication readiness">
      <h3 tabIndex={-1} ref={heading}>
        Publication readiness
      </h3>
      <p role="status">{notice}</p>
      {error && (
        <p role="alert">
          {error}{' '}
          <button
            onClick={() => {
              setError('');
              reload(attempt + 1);
            }}
          >
            Reload readiness
          </button>
        </p>
      )}
      {!readiness && !error && <p role="status">Checking readiness…</p>}
      {readiness && (
        <>
          <p>
            <Status value={readiness.status} /> ·{' '}
            {readiness.blockers.length
              ? 'Publication requirements outstanding'
              : 'Publication requirements checked'}
          </p>
          {!!readiness.blockers.length && (
            <>
              <h4>Blockers</h4>
              <ul>
                {readiness.blockers.map((code) => (
                  <li key={code}>{messages[code] ?? code}</li>
                ))}
              </ul>
            </>
          )}
          {!!readiness.warnings.length && (
            <>
              <h4>Operational notes</h4>
              <ul>
                {readiness.warnings.map((code) => (
                  <li key={code}>{messages[code] ?? code}</li>
                ))}
              </ul>
            </>
          )}
          {kind === 'products' && (
            <p>
              Publication controls visibility. Checkout, delivery and launch
              approvals are separate.
            </p>
          )}
          {writable && (
            <>
              <div className="actions">
                {readiness.status === 'draft' &&
                  action(
                    'publish',
                    'Publish ' + label,
                    readiness.blockers.length > 0,
                  )}
                {readiness.status === 'published' &&
                  action('unpublish', 'Unpublish ' + label)}
                {readiness.status === 'archived' &&
                  action('restore', 'Restore ' + label + ' as draft')}
                {kind === 'products' &&
                  readiness.status !== 'archived' &&
                  action(
                    readiness.suspended ? 'resume' : 'suspend',
                    readiness.suspended
                      ? 'Resume product sales'
                      : 'Suspend product sales',
                  )}
                <button onClick={() => setHistoryOpen(!historyOpen)}>
                  {historyOpen
                    ? 'Hide publication history'
                    : 'View publication history'}
                </button>
              </div>
              {channels && readiness.status !== 'archived' && (
                <form
                  className="actions"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    void update('channels', {
                      localEnabled: data.has('local'),
                      nationalEnabled: data.has('national'),
                    });
                  }}
                >
                  <label>
                    <input
                      name="local"
                      type="checkbox"
                      checked={edits?.local ?? channels.local}
                      disabled={busy}
                      onChange={(event) =>
                        setDraft({
                          ...edits,
                          id,
                          local: event.currentTarget.checked,
                        })
                      }
                    />{' '}
                    Approved local sales channel
                  </label>
                  <label>
                    <input
                      name="national"
                      type="checkbox"
                      checked={edits?.national ?? channels.national}
                      disabled={busy}
                      onChange={(event) =>
                        setDraft({
                          ...edits,
                          id,
                          national: event.currentTarget.checked,
                        })
                      }
                    />{' '}
                    Approved national sales channel
                  </label>
                  <button disabled={busy}>Save sales channels</button>
                </form>
              )}
            </>
          )}
          {kind === 'products' && (
            <div className="actions">
              <a href="#variants-heading">Go to pack variants</a>
              <a href="#product-photographs">Go to product photographs</a>
            </div>
          )}
          {historyOpen &&
            (history ? (
              history.length ? (
                <ul>
                  {history.map((item, index) => (
                    <li key={index}>
                      {item.action.replaceAll('_', ' ')} ·{' '}
                      <time dateTime={item.createdAt}>
                        {new Date(item.createdAt).toLocaleString()}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No recorded activity.</p>
              )
            ) : (
              <p role="status">Loading publication history…</p>
            ))}
        </>
      )}
      {confirm && (
        <Dialog
          title={'Confirm ' + confirm}
          close={() => {
            if (!busy) setConfirm(undefined);
          }}
        >
          <p>
            {confirm === 'publish'
              ? 'Confirm that the details and media are approved for customer-facing publication.'
              : confirm === 'restore'
                ? 'This restores a private draft. Publication and sales are separate actions.'
                : 'This changes catalogue visibility or eligibility while retaining prices and history.'}
          </p>
          <button disabled={busy} onClick={() => void update(confirm)}>
            Confirm {confirm}
          </button>
        </Dialog>
      )}
    </section>
  );
}

export function PackLifecycle({
  id,
  onSaved,
  close,
}: {
  id: string;
  onSaved: () => void;
  close: () => void;
}) {
  const [variant, setVariant] = useState<Variant>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    void lifecycle
      .variant(id, abort.signal)
      .then((value) => {
        if (!abort.signal.aborted) setVariant(value);
      })
      .catch((error) => {
        if (!abort.signal.aborted) setError(errorText(error));
      });
    return () => abort.abort();
  }, [id]);
  async function submit(
    operation: Command['operation'],
    extra: Partial<Command> = {},
  ) {
    if (!variant || busy) return;
    setBusy(true);
    setError('');
    try {
      await lifecycle.update('variants', id, {
        operation,
        updatedAt: variant.updatedAt,
        ...extra,
      });
      onSaved();
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="Pack availability and logistics"
      close={() => {
        if (!busy) close();
      }}
    >
      {error && <p role="alert">{error}</p>}
      {!variant && !error && <p role="status">Loading pack…</p>}
      {variant && (
        <>
          <p>
            {variant.active ? 'Active' : 'Inactive'} ·{' '}
            {variant.suspended ? 'Sales paused' : 'Sales not paused'}
          </p>
          <div className="actions">
            {!variant.active && (
              <button disabled={busy} onClick={() => void submit('activate')}>
                Activate pack
              </button>
            )}
            <button
              disabled={busy}
              onClick={() =>
                void submit(variant.suspended ? 'resume' : 'suspend')
              }
            >
              {variant.suspended ? 'Resume pack sales' : 'Suspend pack sales'}
            </button>
          </div>
          <form
            className="product-editor"
            onSubmit={(event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              const number = (key: string) => {
                const value = String(values.get(key) ?? '');
                return value ? Number(value) : null;
              };
              const fulfilment = values.get('fulfilment') as
                Variant['fulfilment'] | '';
              void submit('configure', {
                fulfilment: fulfilment || null,
                netWeight: number('netWeight'),
                packagedWeight: number('packagedWeight'),
                width: number('width'),
                height: number('height'),
                length: number('length'),
                prepMinutes: number('prepMinutes'),
              });
            }}
          >
            <fieldset disabled={busy}>
              <legend>Verified pack specifications</legend>
              <label>
                Fulfilment model
                <select
                  name="fulfilment"
                  defaultValue={variant.fulfilment ?? ''}
                >
                  <option value="">Pending confirmation</option>
                  <option value="ready_stock">Ready stock</option>
                  <option value="made_to_order">Made to order</option>
                </select>
              </label>
              {(
                [
                  ['netWeight', 'Net weight (g)'],
                  ['packagedWeight', 'Packaged weight (g)'],
                  ['width', 'Width (mm)'],
                  ['height', 'Height (mm)'],
                  ['length', 'Length (mm)'],
                  ['prepMinutes', 'Preparation (minutes)'],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    name={key}
                    type="number"
                    min={key === 'prepMinutes' ? 0 : 1}
                    max={2147483647}
                    defaultValue={variant[key] ?? ''}
                  />
                </label>
              ))}
              <button>Save pack specifications</button>
            </fieldset>
          </form>
        </>
      )}
    </Dialog>
  );
}
