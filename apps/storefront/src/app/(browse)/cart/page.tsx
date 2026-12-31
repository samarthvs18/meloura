import { Breadcrumbs } from '../../../components/primitives';
import { CartContents } from '../../../commerce/cart';
export const metadata = {
  title: 'Shopping bag · MÉLOURA',
  robots: { index: false, follow: false },
};
export default function Cart() {
  return (
    <>
      <Breadcrumbs
        items={[{ name: 'Home', href: '/' }, { name: 'Shopping bag' }]}
      />
      <h1>Shopping bag</h1>
      <CartContents />
    </>
  );
}
