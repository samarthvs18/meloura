'use client';
import { useState } from 'react';
import {
  acceptChanges,
  clearBag,
  importSavedBag,
  discardSavedBag,
  retryBagUpdate,
  removeItem,
  setQuantity,
  sharedStockWarning,
  useCart,
  useBagReady,
} from '../product/bag';
import { maxPacks } from '../product/model';
import { Price } from '../components/catalogue';
import { Overlay } from '../components/primitives';
import { totals, type CartLine, type Cart } from './pricing';
export function Summary({
  lines,
  fee,
  authoritative,
}: {
  lines: CartLine[];
  fee?: number;
  authoritative?: Cart['authoritative'];
}) {
  const t = authoritative
    ? { ...authoritative, payable: authoritative.merchandise }
    : totals(lines, fee);
  if (t.payable === null)
    return (
      <p role="alert">
        This bag total is above the supported limit. Reduce quantities to see a
        total.
      </p>
    );
  return (
    <aside className="commerce-summary">
      <h2>Order summary</h2>
      <p>
        {t.packs} packs · {t.pieces} chocolate pieces
      </p>
      <p>
        Merchandise{' '}
        <strong>
          <Price paise={t.merchandise} />
        </strong>
      </p>
      <p>
        {fee === undefined
          ? 'Delivery calculated in demo checkout'
          : 'Simulated delivery'}{' '}
        {fee !== undefined && <Price paise={fee} />}
      </p>
      {fee !== undefined && (
        <p>
          Simulated total{' '}
          <strong>
            <Price paise={t.payable} />
          </strong>
        </p>
      )}
    </aside>
  );
}
export function CartContents({
  drawer = false,
  onClose,
}: {
  drawer?: boolean;
  onClose?: () => void;
}) {
  const { lines, warnings, authoritative, notice, pending, savedSelections } =
    useCart();
  const ready = useBagReady();
  const [confirm, setConfirm] = useState(false);

  if (!ready)
    return (
      <p className="commerce-loading" role="status">
        Loading shopping bag…
      </p>
    );
  return (
    <div className={'cart-contents ' + (drawer ? 'compact' : '')}>
      <div>
        {warnings.length > 0 && (
          <div role="alert">
            {warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
            {!pending &&
              warnings.some(
                (w) =>
                  w !== sharedStockWarning &&
                  (!authoritative || /price/i.test(w)),
              ) && <button onClick={acceptChanges}>Accept bag updates</button>}
          </div>
        )}
        {pending && (
          <button onClick={retryBagUpdate}>Retry same bag update</button>
        )}
        {!pending &&
          warnings.some((w) => w.includes('could not be verified')) && (
            <button onClick={retryBagUpdate}>Refresh bag</button>
          )}
        {savedSelections && (
          <div>
            <p>Saved selections from this browser are available for review.</p>
            {!lines.length && (
              <button disabled={pending} onClick={importSavedBag}>
                Import saved selections
              </button>
            )}
            <button disabled={pending} onClick={discardSavedBag}>
              Discard saved selections
            </button>
          </div>
        )}
        {!lines.length && !warnings.length && <h2>Your bag is empty</h2>}
        {lines.map((l) => (
          <article className="bag-line" key={l.variantId}>
            {l.image ? (
              <img src={l.image} alt="" width="88" height="88" />
            ) : (
              <span>Photo pending</span>
            )}
            <div>
              <h3>
                {l.slug ? (
                  <a
                    href={
                      '/products/' +
                      l.slug +
                      '?variant=' +
                      encodeURIComponent(l.variantId)
                    }
                  >
                    {l.name}
                  </a>
                ) : (
                  l.name
                )}
              </h3>
              <p>
                {l.pieces}-piece pack ·{' '}
                <Price paise={l.missingPrice ? null : l.pricePaise} /> per pack
                {l.unavailable && ' · Unavailable'}
              </p>
              <div className="edit-line">
                <button
                  aria-label={'Decrease ' + l.name + ' quantity'}
                  disabled={
                    pending ||
                    (!authoritative &&
                      warnings.some((w) => w !== sharedStockWarning)) ||
                    l.quantity <= 1
                  }
                  onClick={() => {
                    setQuantity(l.variantId, l.quantity - 1);
                  }}
                >
                  −
                </button>
                <output>{l.quantity}</output>
                <button
                  aria-label={'Increase ' + l.name + ' quantity'}
                  disabled={
                    pending || !!warnings.length || l.quantity >= maxPacks
                  }
                  onClick={() => {
                    setQuantity(l.variantId, l.quantity + 1);
                  }}
                >
                  +
                </button>
                <button
                  disabled={
                    pending ||
                    (!authoritative &&
                      warnings.some((w) => w !== sharedStockWarning))
                  }
                  onClick={() => {
                    removeItem(l.variantId);
                  }}
                >
                  Remove
                </button>
              </div>
            </div>
            <strong>
              <Price
                paise={
                  l.missingPrice ||
                  !Number.isSafeInteger(l.quantity * l.pricePaise)
                    ? null
                    : l.quantity * l.pricePaise
                }
              />
            </strong>
          </article>
        ))}
        {!!lines.length && !drawer && (
          <button onClick={() => setConfirm(true)}>Clear bag</button>
        )}
        <p role="status">{notice}</p>
      </div>
      <div>
        {!!lines.length && (
          <Summary lines={lines} authoritative={authoritative} />
        )}
        <div className="bag-actions">
          {!!lines.length &&
            !warnings.length &&
            (authoritative
              ? authoritative.ready
              : totals(lines).payable !== null) && (
              <a className="primary-action" href="/checkout">
                {authoritative
                  ? 'Proceed to checkout'
                  : 'Proceed to demo checkout'}
              </a>
            )}
          {drawer && <a href="/cart">View shopping bag</a>}
          {drawer ? (
            <button onClick={onClose}>Continue shopping</button>
          ) : (
            <a href="/shop">Continue shopping</a>
          )}
        </div>
      </div>
      {!drawer && (
        <Overlay
          open={confirm}
          title="Clear your shopping bag?"
          onClose={() => setConfirm(false)}
        >
          <button onClick={() => setConfirm(false)}>Keep items</button>{' '}
          <button
            onClick={() => {
              clearBag();
              setConfirm(false);
            }}
          >
            Clear all items
          </button>
        </Overlay>
      )}
    </div>
  );
}
