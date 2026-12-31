import type { ReactNode } from 'react';
import type {
  Product,
  Collection,
  Variant,
  ProductImage,
  Publication,
} from '@meloura/contracts/catalogue';
// The future authenticated screen supplies these commands. The read-only shell
// takes only data and navigation callbacks.
export interface CatalogueCommands {
  saveProduct: (product: Product) => Promise<void>;
  saveCollection: (collection: Collection) => Promise<void>;
  setVariants: (productId: string, variants: Variant[]) => Promise<void>;
  uploadImage: (productId: string, file: File) => Promise<ProductImage>;
  setImages: (
    productId: string,
    orderedImages: ProductImage[],
  ) => Promise<void>;
  setPublication: (productId: string, status: Publication) => Promise<void>;
}
export function DashboardPanel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
export function CatalogueTable({
  items,
  onInspect,
}: {
  items: Product[];
  onInspect: (p: Product) => void;
}) {
  return (
    <table>
      <thead>
        <tr>
          <th>Product</th>
          <th>Packs</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {items.map((p) => (
          <tr key={p.id}>
            <th scope="row">
              <button onClick={() => onInspect(p)}>{p.name}</button>
            </th>
            <td>{p.variants.length}</td>
            <td>{p.publication}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
