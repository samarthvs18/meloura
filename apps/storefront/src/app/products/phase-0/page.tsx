import Image from 'next/image';
import { getHealth } from '@meloura/api-client';
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'MÉLOURA runtime fixture',
  robots: { index: false },
};
export default async function Fixture() {
  const health = await getHealth(
    process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8787',
  ).catch(() => null);
  return (
    <main>
      <h1>Storefront runtime fixture</h1>
      <Image
        src="/runtime-fixture.svg"
        alt="Runtime image fixture"
        width={240}
        height={60}
        unoptimized
        style={{ maxWidth: '100%', height: 'auto' }}
      />
      <p>API status: {health?.data.status ?? 'unavailable'}</p>
    </main>
  );
}
