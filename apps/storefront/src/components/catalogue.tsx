'use client';
import { formatInrPaise } from '@meloura/contracts';
import { useState, useCallback } from 'react';
import type {
  Collection,
  Product,
  ProductImage as ImageRecord,
  Variant,
  Inventory,
} from '@meloura/contracts/catalogue';
import { startingPrice, subtotal } from '@meloura/contracts/catalogue';
import { IconButton, Text } from './primitives';
import { addVerifiedLine, purchaseMessages } from '../product/bag';
import { createLine, maxPacks } from '../product/model';
import { MotionFrame } from './motion';
export function Price({ paise }: { paise: number | null }) {
  return <>{paise === null ? 'Price pending' : formatInrPaise(paise)}</>;
}
export function ProductImage({
  image,
  lazy = false,
  sizes = '(min-width:1024px) 33vw, 90vw',
}: {
  image?: ImageRecord;
  lazy?: boolean;
  sizes?: string;
}) {
  const [result, setResult] = useState<{ src: string; loaded: boolean }>();
  const src = image?.src;
  const inspect = useCallback(
    (node: HTMLImageElement | null) => {
      if (node?.complete && src)
        setResult({ src, loaded: node.naturalWidth > 0 });
    },
    [src],
  );
  const failed = image && result?.src === image.src && !result.loaded;
  return (
    <figure className="media" style={{ aspectRatio: image?.ratio ?? 1.8 }}>
      {image && !failed ? (
        <>
          <img
            ref={inspect}
            loading={lazy ? 'lazy' : undefined}
            decoding="async"
            key={image.src}
            src={image.src}
            srcSet={image.srcSet}
            sizes={sizes}
            alt={image.alt}
            onLoad={() => setResult({ src: image.src, loaded: true })}
            onError={() => setResult({ src: image.src, loaded: false })}
          />
          {result?.src !== image.src && (
            <span className="image-status">Loading image…</span>
          )}
          {image.placeholder && <figcaption>Illustrative study</figcaption>}
        </>
      ) : (
        <span>{failed ? 'Image unavailable' : 'Photograph pending'}</span>
      )}
    </figure>
  );
}
export function Gallery({ images }: { images: ImageRecord[] }) {
  const [id, setId] = useState('');
  const current =
    images.find((i) => i.id === id) ??
    images.find((i) => i.primary) ??
    images[0];
  return (
    <div>
      <ProductImage image={current} />
      {images.length > 1 && (
        <div aria-label="Image selection">
          {images.map((i, n) => (
            <button
              key={i.id}
              aria-pressed={current.id === i.id}
              onClick={() => setId(i.id)}
            >
              View {n + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function Availability({
  inventory,
  state,
}: {
  inventory: Inventory;
  state?: Variant['availability'];
}) {
  return (
    <span className="availability">
      {state === 'paused'
        ? 'Sales temporarily paused'
        : state === 'out_of_stock'
          ? 'Out of stock'
          : {
              unknown: 'Availability pending',
              available: 'Available',
              unavailable: 'Unavailable',
            }[inventory]}
    </span>
  );
}
export function PackSelector({
  variants,
  value,
  change,
}: {
  variants: Variant[];
  value: string;
  change: (id: string) => void;
}) {
  return (
    <label className="field">
      Pack size
      <select value={value} onChange={(e) => change(e.target.value)}>
        {variants.map((v) => (
          <option key={v.id} value={v.id}>
            {v.pieces} {v.pieces === 1 ? 'piece' : 'pieces'}
            {v.pricePaise === null ? ' · price pending' : ''}
            {v.inventory === 'unavailable' ? ' · unavailable' : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
export function QuantitySelector({
  value,
  change,
}: {
  value: number;
  change: (n: number) => void;
}) {
  return (
    <div className="field">
      Quantity
      <div className="step">
        <IconButton
          label="Decrease quantity"
          disabled={value <= 1}
          onClick={() => change(value - 1)}
        >
          −
        </IconButton>
        <output aria-label="Purchase quantity">{value}</output>
        <IconButton label="Increase quantity" onClick={() => change(value + 1)}>
          +
        </IconButton>
      </div>
    </div>
  );
}
export function ProductCard({
  product,
  initialPack,
}: {
  product: Product;
  initialPack?: number;
}) {
  const [id, setId] = useState(
    (
      product.variants.find((v) => v.pieces === initialPack) ??
      product.variants.find((v) => v.pricePaise === product.cataloguePricePaise)
    )?.id ?? '',
  );
  const [quantity, setQuantity] = useState(1);
  const v = product.variants.find((v) => v.id === id) ?? product.variants[0];
  const [feedback, setFeedback] = useState('');
  const [verifying, setVerifying] = useState(false);
  const lowest =
    product.cataloguePricePaise !== undefined
      ? product.cataloguePricePaise
      : startingPrice(product.variants);
  return (
    <article className="product" aria-label={product.name}>
      <Gallery images={product.images} />
      <h3>{product.name}</h3>
      <p>
        {lowest !== null ? 'From ' : ''}
        <Price paise={lowest} />
      </p>
      <div className="controls">
        <PackSelector
          variants={product.variants}
          value={v?.id ?? ''}
          change={setId}
        />
        <QuantitySelector value={quantity} change={setQuantity} />
      </div>
      <p>
        Pack price{' '}
        <strong>
          <Price paise={v?.pricePaise ?? null} />
        </strong>
      </p>
      <p className="total">
        Subtotal{' '}
        <strong>
          <Price paise={subtotal(v, quantity)} />
        </strong>
      </p>
      <button
        disabled={
          !v ||
          verifying ||
          quantity > maxPacks ||
          subtotal(v, quantity) === null
        }
        onClick={async () => {
          const line = v && createLine(product, v, quantity);
          if (!line || verifying) return;
          setVerifying(true);
          const result = await addVerifiedLine(line);
          setVerifying(false);
          setFeedback(
            result === 'added'
              ? 'Added to your shopping bag.'
              : purchaseMessages[result],
          );
        }}
      >
        Add to bag
      </button>
      <p role="status">{feedback}</p>
      <Availability
        inventory={v?.inventory ?? 'unknown'}
        state={v?.availability}
      />
    </article>
  );
}
export function CollectionCard({
  collection,
  href,
}: {
  collection: Collection;
  href?: string;
}) {
  return (
    <article className="collection" id="collection">
      <div className="collection-copy">
        <small>Collection preview</small>
        <h2>{collection.title}</h2>
        <Text>{collection.description}</Text>
        <p className="pending">
          {href ? (
            <a href={href}>Explore the collection →</a>
          ) : (
            'Catalogue details pending'
          )}
        </p>
      </div>
      <MotionFrame parallax>
        <Gallery images={collection.images} />
      </MotionFrame>
    </article>
  );
}
