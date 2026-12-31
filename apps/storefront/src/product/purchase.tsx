'use client';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Product } from '@meloura/contracts/catalogue';
import { Price } from '../components/catalogue';
import { addVerifiedLine, purchaseMessages } from './bag';
import { chooseVariant, createLine, maxPacks, purchase } from './model';
export function Purchase({ product }: { product: Product }) {
  const params = useSearchParams();
  const urlVariant = params.get('variant');
  const [requested, setRequested] = useState(urlVariant);
  useEffect(() => setRequested(urlVariant), [urlVariant]);
  const chosen = product.variants.find(
    (variant) => variant.id === requested && variant.pricePaise !== null,
  );
  const withdrawn =
    !chosen &&
    !!requested &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requested);
  const v = withdrawn
    ? undefined
    : (chosen ??
      chooseVariant(product.variants, null) ??
      product.variants.find((variant) => variant.pricePaise !== null));
  const [quantity, setQuantity] = useState(1);
  const [feedback, setFeedback] = useState('');
  const [verifying, setVerifying] = useState(false);
  function change(id: string) {
    setRequested(id);
    const u = new URL(location.href);
    u.searchParams.set('variant', id);
    history.pushState(null, '', u.pathname + u.search);
    setFeedback('');
  }
  const totals = purchase(v, quantity);
  return (
    <div className="purchase">
      <p className="pack-price" key={v?.id} aria-live="polite">
        <Price paise={v?.pricePaise ?? null} />
      </p>
      <fieldset>
        <legend>Pack size</legend>
        <div className="pack-options">
          {product.variants.map((item) => (
            <label key={item.id}>
              <input
                type="radio"
                name="pack"
                checked={v?.id === item.id}
                disabled={item.pricePaise === null}
                onChange={() => change(item.id)}
              />
              <span>
                {item.pieces} {item.pieces === 1 ? 'piece' : 'pieces'}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {withdrawn && (
        <p role="status">
          This pack is no longer offered. Choose a pack to continue.
        </p>
      )}
      {v?.inventory === 'unavailable' && (
        <p>
          {v.availability === 'paused'
            ? 'Sales temporarily paused'
            : v.availability === 'out_of_stock'
              ? 'Out of stock'
              : 'Currently unavailable'}
        </p>
      )}
      <div className="quantity-row">
        <span>Quantity</span>
        <div className="step">
          <button
            aria-label="Decrease quantity"
            disabled={quantity <= 1}
            onClick={() => {
              setQuantity(quantity - 1);
              setFeedback('');
            }}
          >
            −
          </button>
          <output aria-label="Purchase quantity">{quantity}</output>
          <button
            aria-label="Increase quantity"
            disabled={quantity >= maxPacks}
            onClick={() => {
              setQuantity(quantity + 1);
              setFeedback('');
            }}
          >
            +
          </button>
        </div>
      </div>
      <p className="pdp-total" aria-live="polite">
        <span>{totals ? totals.pieces + ' pieces' : 'Subtotal pending'}</span>
        <strong>
          Subtotal <Price paise={totals?.subtotal ?? null} />
        </strong>
      </p>
      <button
        className="add"
        disabled={!totals || verifying}
        onClick={async () => {
          const line = v && createLine(product, v, quantity);
          if (!line || verifying) return;
          setVerifying(true);
          const result = await addVerifiedLine(line);
          setVerifying(false);
          setFeedback(
            result === 'added'
              ? `Added ${quantity} × ${v.pieces}-piece ${product.name} to the bag.`
              : purchaseMessages[result],
          );
        }}
      >
        Add to bag <span aria-hidden="true">→</span>
      </button>
      <p className="bag-feedback" role="status">
        {feedback}
      </p>
    </div>
  );
}
