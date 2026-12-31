'use client';
import { useState } from 'react';
import type { ProductImage as Record } from '@meloura/contracts/catalogue';
import { ProductImage } from '../components/catalogue';
import { Overlay } from '../components/primitives';
import { primaryIndex } from './model';
export function ProductGallery({ images }: { images: Record[] }) {
  const [selected, select] = useState<string>();
  const match = images.findIndex((item) => item.id === selected);
  const index = match >= 0 ? match : primaryIndex(images);
  const [open, setOpen] = useState(false);
  const image = images[index];
  const step = (n: number) =>
    select(images[(index + n + images.length) % images.length]?.id);
  const controls = images.length > 1 && (
    <div className="gallery-actions">
      <button onClick={() => step(-1)}>Previous image</button>
      <button onClick={() => step(1)}>Next image</button>
    </div>
  );
  return (
    <section className="detail-gallery" aria-label="Product photographs">
      <div key={image?.id}>
        <ProductImage image={image} sizes="(max-width:767px) 94vw, 52vw" />
      </div>
      {image && (
        <button className="enlarge" onClick={() => setOpen(true)}>
          Enlarge image ↗
        </button>
      )}
      {images.length > 1 && (
        <div className="thumbs" aria-label="Select photograph">
          {images.map((i, n) => (
            <button
              key={i.id}
              aria-label={'View image ' + (n + 1)}
              aria-pressed={n === index}
              onClick={() => select(i.id)}
            >
              <img
                src={i.src}
                alt=""
                width="56"
                height="56"
                loading="lazy"
                decoding="async"
              />
            </button>
          ))}
        </div>
      )}
      <Overlay
        title="Product photograph"
        open={open}
        onClose={() => setOpen(false)}
      >
        <div
          onKeyDown={(e) => {
            if (images.length > 1 && e.key === 'ArrowRight') step(1);
            if (images.length > 1 && e.key === 'ArrowLeft') step(-1);
          }}
        >
          <ProductImage image={image} sizes="90vw" />
          {controls}
        </div>
      </Overlay>
    </section>
  );
}
