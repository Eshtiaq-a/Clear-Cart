export default function AccountLoading() {
  return (
    <section className="container page-section" aria-busy="true" aria-label="Loading">
      <div className="motion-skeleton" style={{ height: 96, marginBottom: 16 }} />
      <div className="motion-skeleton" style={{ height: 220 }} />
    </section>
  );
}
