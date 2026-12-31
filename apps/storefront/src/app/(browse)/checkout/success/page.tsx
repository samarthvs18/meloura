import { notFound } from 'next/navigation';
import { demoCatalogue } from '../../../../lib/catalogue-server';
import DemoConfirmation from './demo-confirmation';

export default function ConfirmationPage() {
  if (!demoCatalogue()) notFound();
  return <DemoConfirmation />;
}
