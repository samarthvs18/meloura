import { notFound } from 'next/navigation';
import Showcase from './showcase';
export const metadata = {
  title: 'Atelier design system · MÉLOURA',
  robots: { index: false, follow: false },
};
export default function Page() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <Showcase />;
}
