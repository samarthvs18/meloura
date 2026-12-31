'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="no-results" role="alert">
      <h1>Catalogue unavailable</h1>
      <button onClick={reset}>Try again</button> <a href="/">Return home</a>
    </section>
  );
}
