'use client';
import { startTransition, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { observeCatalogue } from '@meloura/api-client';
import {
  catalogueRevision,
  revisionTag,
  type CatalogueRevision,
} from '@meloura/contracts';
import { refreshBag } from '../product/bag';

export function CatalogueSync({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const activePath = useRef(path);
  activePath.current = path;
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let last: CatalogueRevision | undefined;
    const observer = observeCatalogue({
      initial: true,
      async read(signal) {
        const response = await fetch('/api/catalogue-revision', {
          cache: 'no-store',
          signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
          headers: last ? { 'If-None-Match': revisionTag(last) } : {},
        });
        if (response.status === 404) return null;
        if (response.status === 304 && last) return last;
        if (!response.ok) throw Error('Revision unavailable');
        last = catalogueRevision.parse(await response.json());
        return last;
      },
      status(status) {
        setDelayed(status === 'delayed');
      },
      changed(domains) {
        if (domains.some((domain) => domain !== 'merchandising'))
          void refreshBag();
        if (
          /^\/(?:$|shop(?:\/|$)|products(?:\/|$)|collections(?:\/|$))/.test(
            activePath.current,
          )
        )
          startTransition(() => router.refresh());
      },
    });
    return observer.stop;
  }, [enabled, router]);
  return enabled && delayed ? (
    <p className="demo-banner" role="status">
      Catalogue updates are delayed. Current prices and availability are checked
      before adding items.
    </p>
  ) : null;
}
