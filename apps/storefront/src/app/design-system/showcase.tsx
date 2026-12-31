'use client';
import { useState } from 'react';
import { ProductGallery } from '../../product/gallery';
import {
  atelier,
  products,
  publishedProducts,
} from '@meloura/contracts/development-catalogue';
import {
  ProductCard,
  CollectionCard,
  ProductImage,
} from '../../components/catalogue';
import {
  Breadcrumbs,
  Button,
  Container,
  EmptyState,
  ErrorState,
  Field,
  Footer,
  Header,
  Overlay,
  Section,
  Skeleton,
  Toast,
} from '../../components/primitives';
import { BotanicalPath, MotionFrame } from '../../components/motion';
import '../../components/atelier.css';
export default function Showcase() {
  const [overlay, setOverlay] = useState<'dialog' | 'drawer' | null>(null);
  const [state, setState] = useState('Empty');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  return (
    <div className="atelier-ui" id="top">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header
        links={[
          ['Catalogue', '#catalogue'],
          ['Collection', '#collection'],
          ['Components', '#components'],
        ]}
      />
      <main id="main">
        <Container>
          <Breadcrumbs
            items={[{ name: 'Méloura', href: '/' }, { name: 'Design system' }]}
          />
          <div className="intro">
            <h1>Atelier design system</h1>
            <p>Somewhere between craving and poetry.</p>
          </div>
          <CollectionCard collection={atelier} />
          <Section id="catalogue" title="Chocolate catalogue">
            <div className="product-grid">
              {products.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </Section>
          <Section id="components" title="Component studies">
            <div className="studies">
              <div>
                <h3>Overlays & feedback</h3>
                <Button onClick={() => setOverlay('dialog')}>
                  Open dialog
                </Button>{' '}
                <Button onClick={() => setOverlay('drawer')}>
                  Open drawer
                </Button>
                <Toast message={message} />
              </div>
              <div>
                <h3>Interface states</h3>
                <label className="field">
                  Preview state
                  <select
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                  >
                    {[
                      'Empty',
                      'Loading',
                      'Error',
                      'Image error',
                      'Gallery',
                      'Empty gallery',
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                {state === 'Gallery' || state === 'Empty gallery' ? (
                  <ProductGallery
                    images={
                      state === 'Gallery'
                        ? publishedProducts.flatMap((p) => p.images)
                        : []
                    }
                  />
                ) : state === 'Loading' ? (
                  <Skeleton />
                ) : state === 'Error' ? (
                  <ErrorState
                    message="Example request failed."
                    retry={() => setState('Empty')}
                  />
                ) : state === 'Image error' ? (
                  <ProductImage
                    image={{
                      id: 'error',
                      src: '/missing-study.jpg',
                      alt: 'Missing image test',
                      ratio: 3,
                      placeholder: true,
                    }}
                  />
                ) : (
                  <EmptyState message="No photographs selected." />
                )}
              </div>
              <div>
                <h3>Botanical stroke study</h3>
                <MotionFrame>
                  <BotanicalPath path="M4 34 Q51 28 111 4 Q88 24 65 19 M39 27 Q43 11 65 9 Q56 24 39 27" />
                </MotionFrame>
              </div>
            </div>
          </Section>
        </Container>
      </main>
      <Footer />
      <Overlay
        title={overlay === 'drawer' ? 'Drawer study' : 'Dialog study'}
        open={overlay !== null}
        drawer={overlay === 'drawer'}
        onClose={() => setOverlay(null)}
      >
        <Field
          label="Preview note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Button
          onClick={() => {
            setMessage(
              note
                ? 'Preview note saved locally for this session.'
                : 'Preview closed.',
            );
            setOverlay(null);
          }}
        >
          Done
        </Button>
      </Overlay>
    </div>
  );
}
