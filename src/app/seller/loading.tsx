export default function SellerLoading() {
  return (
    <section className="container page-section" aria-busy="true" aria-label="Loading seller hub">
      <div className="motion-skeleton" style={{ height: 70, marginBottom: 16 }} />
      <div className="motion-skeleton" style={{ height: 44, marginBottom: 16 }} />
      <div className="motion-skeleton" style={{ height: 300 }} />
    </section>
  );
}
