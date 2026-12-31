import { Checkout } from '../../../commerce/checkout';
import { LiveCheckout } from '../../../commerce/live-checkout';
import { demoCatalogue } from '../../../lib/catalogue-server';

export const metadata = {
  title: 'Checkout · MÉLOURA',
  robots: { index: false, follow: false },
};
export default function CheckoutPage() {
  return demoCatalogue() ? <Checkout /> : <LiveCheckout />;
}
