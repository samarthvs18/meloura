import { GuestOrder } from '../../../commerce/guest-order';

export const metadata = {
  title: 'Order status · MÉLOURA',
  robots: { index: false, follow: false },
};
export default function OrderPage() {
  return <GuestOrder />;
}
