import { PackLifecycle, lifecycleEnabled } from './lifecycle';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, type catalogueClient } from '@meloura/api-client';
import {
  catalogueVariantCreate,
  formatInrPaise,
  inrPriceInput,
  parseInrPrice,
  type adminPack,
} from '@meloura/contracts';
import { Dialog, Status } from './components/editor';
import { Table } from './components/operations';

type Api = ReturnType<typeof catalogueClient>['admin'];
type Pack = ReturnType<typeof adminPack.parse>;
type Page = Awaited<ReturnType<Api['variants']>>;
const limit = 15;

function integer(value: string, minimum: number) {
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < minimum || number > 2147483647)
    throw Error(
      minimum
        ? 'Enter a positive whole pack size.'
        : 'Enter a nonnegative whole display position.',
    );
  return number;
}
function failure(error: unknown, create = false) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Sign in again.';
    if (error.status === 403) return 'Check your staff permissions and MFA.';
    if (error.status === 404)
      return 'This product or pack is no longer available.';
    if (error.status === 409)
      return create
        ? 'This SKU or pack size is already in use.'
        : 'The pack changed, its identity is protected, or the SKU is in use. Check the latest records before retrying.';
    if (error.status === 400 || error.status === 422)
      return 'Check the pack details and try again.';
  }
  return 'The request could not be confirmed. Check the latest records before retrying.';
}
function priceLabel(paise: number | null) {
  if (paise === null) return 'Price pending';
  return formatInrPaise(paise) + (paise % 100 === 0 ? '.00' : '');
}
export function VariantManager({
  api,
  productId,
  draft,
  writable,
  onSaved,
}: {
  api: Api;
  productId: string;
  draft: boolean;
  writable: boolean;
  onSaved?: () => void;
}) {
  const [lifecyclePack, setLifecyclePack] = useState<string>();
  const [editor, setEditor] = useState<{ pack?: Pack }>();
  const [action, setAction] = useState<{ pack: Pack; archive: boolean }>();
  const [page, setPage] = useState<Page>();
  const [offset, setOffset] = useState(0);
  const [revision, refresh] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const reload = () => {
    setPage(undefined);
    setLoadError('');
    refresh((value) => value + 1);
  };
  function finish(message: string) {
    setEditor(undefined);
    setLifecyclePack(undefined);
    onSaved?.();
    setAction(undefined);
    setNotice(message);
    reload();
    heading.current?.focus();
  }
  useEffect(() => {
    const abort = new AbortController();
    void api
      .variants(productId, { limit, offset }, abort.signal)
      .then((value) => {
        if (!abort.signal.aborted) setPage(value);
      })
      .catch((error) => {
        if (!abort.signal.aborted) setLoadError(failure(error));
      });
    return () => abort.abort();
  }, [api, productId, offset, revision]);

  async function confirmAction() {
    if (!action || lock.current) return;
    lock.current = true;
    setBusy(true);
    setActionError('');
    try {
      const { pack, archive } = action;
      if (archive)
        await api.archiveVariant(pack.id, { updatedAt: pack.updatedAt });
      else
        await api.updateVariant(pack.id, {
          updatedAt: pack.updatedAt,
          active: false,
        });
      finish(archive ? 'Variant archived.' : 'Variant deactivated.');
    } catch (error) {
      setActionError(failure(error));
      reload();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="variant-manager" aria-labelledby="variants-heading">
      <h3 id="variants-heading" tabIndex={-1} ref={heading}>
        Variants and pricing
      </h3>
      <p>
        Each pack has its own INR price. Activation and sales availability are
        separate.
      </p>
      <p role="status">{notice}</p>
      {writable && !editor && (
        <button onClick={() => setEditor({})}>Add variant</button>
      )}
      {writable && editor && (
        <VariantForm
          api={api}
          productId={productId}
          pack={editor.pack}
          skuEditable={
            !editor.pack ||
            (draft &&
              editor.pack.state === 'inactive' &&
              editor.pack.identityLocked === false)
          }
          reload={reload}
          close={() => {
            setEditor(undefined);
            heading.current?.focus();
          }}
          saved={() =>
            finish(
              editor.pack ? 'Variant updated.' : 'Variant created as inactive.',
            )
          }
        />
      )}
      {loadError && (
        <>
          <p role="alert">{loadError}</p>
          <button onClick={reload}>Retry variant list</button>
        </>
      )}
      {!page && !loadError && <p role="status">Loading variants…</p>}
      {!!page?.items.length && (
        <p className="variant-scroll-hint">
          Scroll the table to see all columns and actions.
        </p>
      )}
      {page &&
        (page.items.length ? (
          <Table
            heads={[
              'Pack',
              'SKU and ID',
              'Price (INR)',
              'Status',
              'Display order',
              'Inventory',
              'Updated',
              'Actions',
            ]}
            rows={page.items.map((pack) => [
              <>
                {pack.name} · {pack.pieces}{' '}
                {pack.pieces === 1 ? 'piece' : 'pieces'}
              </>,
              <span className="variant-identity">
                {pack.sku}
                <br />
                <small>{pack.id}</small>
              </span>,
              priceLabel(pack.pricePaise),
              <Status value={pack.state} />,
              pack.displayPosition ?? 'Automatic',
              pack.inventory,
              <time dateTime={pack.updatedAt}>
                {new Date(pack.updatedAt).toLocaleString()}
              </time>,
              writable && pack.state !== 'archived' ? (
                <div className="actions">
                  <button
                    disabled={!!editor}
                    aria-label={'Edit variant ' + pack.sku}
                    onClick={() => setEditor({ pack })}
                  >
                    Edit
                  </button>
                  {lifecycleEnabled && (
                    <button
                      disabled={!!editor}
                      onClick={() => setLifecyclePack(pack.id)}
                    >
                      Availability for {pack.sku}
                    </button>
                  )}
                  {pack.state === 'active' && (
                    <button
                      disabled={!!editor}
                      aria-label={'Deactivate ' + pack.sku}
                      onClick={() => {
                        setActionError('');
                        setAction({ pack, archive: false });
                      }}
                    >
                      Deactivate
                    </button>
                  )}
                  <button
                    disabled={!!editor}
                    aria-label={'Archive ' + pack.sku}
                    onClick={() => {
                      setActionError('');
                      setAction({ pack, archive: true });
                    }}
                  >
                    Archive
                  </button>
                </div>
              ) : (
                'Read-only'
              ),
            ])}
          />
        ) : (
          <p>No variants recorded on this page.</p>
        ))}
      {lifecyclePack && (
        <PackLifecycle
          id={lifecyclePack}
          close={() => setLifecyclePack(undefined)}
          onSaved={() => finish('Pack availability saved.')}
        />
      )}
      {page && (offset > 0 || page.nextOffset !== null) && (
        <div className="actions">
          <button
            disabled={!offset}
            onClick={() => {
              setPage(undefined);
              setOffset(offset - limit);
            }}
          >
            Previous variants
          </button>
          <button
            disabled={page.nextOffset === null}
            onClick={() => {
              if (page.nextOffset !== null) {
                setPage(undefined);
                setOffset(page.nextOffset);
              }
            }}
          >
            Next variants
          </button>
        </div>
      )}
      {action && (
        <Dialog
          title={action.archive ? 'Archive variant?' : 'Deactivate variant?'}
          close={() => {
            if (!busy) setAction(undefined);
          }}
        >
          <p>
            {action.pack.name} ({action.pack.sku}) will be removed from purchase
            eligibility. Historical order records are preserved.
          </p>
          {action.archive && (
            <p>Archived variants cannot be restored from this editor.</p>
          )}
          {actionError && <p role="alert">{actionError}</p>}
          <div className="actions">
            <button disabled={busy} onClick={() => setAction(undefined)}>
              Cancel
            </button>
            <button
              disabled={busy || !!actionError}
              onClick={() => void confirmAction()}
            >
              {busy
                ? 'Saving…'
                : 'Confirm ' + (action.archive ? 'archive' : 'deactivation')}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function VariantForm({
  api,
  productId,
  pack,
  skuEditable,
  reload,
  close,
  saved,
}: {
  api: Api;
  productId: string;
  pack?: Pack;
  skuEditable: boolean;
  reload: () => void;
  close: () => void;
  saved: () => void;
}) {
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [blocked, setBlocked] = useState(false);
  const [unconfirmed, setUnconfirmed] =
    useState<ReturnType<typeof catalogueVariantCreate.parse>>();
  const lock = useRef(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || blocked || unconfirmed) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    const nextErrors: Record<string, string> = {};
    function parse<T>(key: string, read: () => T, fallback: T): T {
      try {
        return read();
      } catch (error) {
        nextErrors[key] =
          error instanceof Error ? error.message : 'Check this field.';
        return fallback;
      }
    }
    const sku = skuEditable ? value('sku') : pack!.sku;
    const position = value('displayPosition');
    const label = value('name');
    const priceInput = value('pricePaise');
    const pricePaise =
      pack?.pricePaise === 0 && priceInput === '0.00'
        ? 0
        : parse('pricePaise', () => parseInrPrice(priceInput), null);
    if (pack?.state === 'active' && pricePaise === null)
      nextErrors.pricePaise ??=
        'Deactivate the variant before clearing its price.';
    const checked = catalogueVariantCreate.safeParse({
      name: label,
      sku: skuEditable ? sku : 'UNCHANGED',
      pieces:
        pack?.pieces ?? parse('pieces', () => integer(value('pieces'), 1), 1),
      pricePaise: pricePaise === 0 ? null : pricePaise,
      displayPosition: position
        ? parse('displayPosition', () => integer(position, 0), null)
        : null,
    });
    if (!checked.success)
      for (const issue of checked.error.issues) {
        const key = String(issue.path[0]);
        nextErrors[key] ??=
          key === 'sku'
            ? 'Use 1–64 letters, digits, periods, underscores, hyphens or slashes. Start with a letter or digit.'
            : 'Check this field.';
      }
    setErrors(nextErrors);
    if (!checked.success || Object.keys(nextErrors).length) return;
    const data = checked.data;
    lock.current = true;
    setBusy(true);
    try {
      if (pack) {
        const changes = {
          ...(data.name !== pack.name ? { name: data.name } : {}),
          ...(skuEditable && sku !== pack.sku ? { sku } : {}),
          ...(pricePaise !== pack.pricePaise ? { pricePaise } : {}),
          ...(data.displayPosition !== (pack.displayPosition ?? null)
            ? { displayPosition: data.displayPosition }
            : {}),
        };
        if (Object.keys(changes).length)
          await api.updateVariant(pack.id, {
            ...changes,
            updatedAt: pack.updatedAt,
          });
      } else await api.createVariant(productId, data);
      saved();
    } catch (error) {
      setErrors({ form: failure(error, !pack) });
      if (
        pack &&
        (!(error instanceof ApiError) ||
          error.status === 409 ||
          (error.status ?? 500) >= 500)
      ) {
        setBlocked(true);
        reload();
      }
      if (
        !pack &&
        (!(error instanceof ApiError) || (error.status ?? 500) >= 500)
      )
        setUnconfirmed(data);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function verifyCreation() {
    if (lock.current || !unconfirmed) return;
    lock.current = true;
    setBusy(true);
    try {
      const results = await api.variants(productId, {
        sku: unconfirmed.sku,
        limit: 1,
      });
      const existing = results.items[0];
      if (
        existing?.name === unconfirmed.name &&
        existing.pieces === unconfirmed.pieces &&
        existing.pricePaise === unconfirmed.pricePaise &&
        (existing.displayPosition ?? null) ===
          (unconfirmed.displayPosition ?? null) &&
        existing.state === 'inactive'
      ) {
        saved();
      } else {
        setUnconfirmed(undefined);
        setErrors({
          form: existing
            ? 'This SKU is in use by a different record. Review the listed variant before choosing a new SKU.'
            : 'No variant was found with that SKU. You can retry.',
        });
        if (existing) reload();
      }
    } catch (error) {
      setErrors({ form: failure(error) });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const fields = [
    {
      name: 'name',
      label: 'Variant label',
      value: pack?.name,
      autoFocus: true,
    },
    {
      name: 'pieces',
      label: 'Pieces per pack',
      value: pack?.pieces,
      readOnly: !!pack,
      mode: 'numeric' as const,
    },
    { name: 'sku', label: 'SKU', value: pack?.sku, readOnly: !skuEditable },
    {
      name: 'pricePaise',
      label: 'Pack price (INR)',
      value: pack?.pricePaise == null ? '' : inrPriceInput(pack.pricePaise),
      mode: 'decimal' as const,
    },
    {
      name: 'displayPosition',
      label: 'Display order',
      value: pack?.displayPosition ?? '',
      mode: 'numeric' as const,
    },
  ];
  return (
    <form
      className="product-editor variant-editor"
      aria-label={pack ? 'Edit variant' : 'Add variant'}
      onSubmit={(event) => void submit(event)}
      onChange={() => setDirty(true)}
      noValidate
    >
      <h4>{pack ? 'Edit ' + pack.name : 'New pack variant'}</h4>
      <p>
        Leave the price blank if it is pending. Lower display positions appear
        first; blank positions follow in pack-size order.
      </p>
      {errors.form && <p role="alert">{errors.form}</p>}
      {blocked && (
        <p>Cancel and reopen the variant to work from the latest version.</p>
      )}
      {Object.keys(errors).some((key) => key !== 'form') && (
        <p role="alert">Check the highlighted fields.</p>
      )}
      <fieldset disabled={busy || !!unconfirmed}>
        <legend>Pack details</legend>
        {fields.map((field) => (
          <label key={field.name}>
            {field.label}
            <input
              name={field.name}
              defaultValue={field.value}
              inputMode={field.mode}
              readOnly={field.readOnly}
              autoFocus={field.autoFocus}
              aria-invalid={!!errors[field.name]}
              aria-describedby={
                errors[field.name] ? 'variant-error-' + field.name : undefined
              }
            />
            {errors[field.name] && (
              <small id={'variant-error-' + field.name}>
                {errors[field.name]}
              </small>
            )}
          </label>
        ))}
      </fieldset>
      <div className="actions">
        <button type="submit" disabled={busy || blocked || !!unconfirmed}>
          {busy ? 'Checking…' : 'Save variant'}
        </button>
        {unconfirmed && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void verifyCreation()}
          >
            Check saved SKU
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (!dirty || window.confirm('Discard unsaved variant changes?'))
              close();
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
