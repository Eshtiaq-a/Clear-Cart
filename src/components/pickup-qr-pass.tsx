function buildQrMatrix(payload: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  function drawFinder(r0: number, c0: number) {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r]![c0 + c] = border || core;
      }
    }
  }

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inFinder =
        (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
      if (inFinder) continue;
      if (r === 6 || c === 6) {
        grid[r]![c] = (r + c) % 2 === 0;
        continue;
      }
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r]![c] = (hash >>> 3) % 2 === 0;
    }
  }
  return grid;
}

export function PickupQrPass({
  code,
  orderId,
  note,
}: {
  code: string;
  orderId: string;
  note?: string;
}) {
  const matrix = buildQrMatrix(`${orderId}:${code}`);
  return (
    <aside className="pickup-qr-card" aria-label="Store pickup verification pass">
      <div className="pickup-qr-visual">
        <svg viewBox="0 0 23 23" width="104" height="104" role="img" aria-label={`QR pass ${code}`}>
          <rect width="23" height="23" rx="1.5" fill="#ffffff" />
          {matrix.map((row, r) =>
            row.map((dark, c) =>
              dark ? (
                <rect
                  key={`${r}-${c}`}
                  x={c + 1}
                  y={r + 1}
                  width="1"
                  height="1"
                  fill="#0c5246"
                />
              ) : null,
            ),
          )}
        </svg>
      </div>
      <div className="pickup-qr-details">
        <span className="pickup-qr-eyebrow">🏪 Free Store Pickup Rescue Pass</span>
        <strong>{code}</strong>
        <p>Show this pickup code at the seller counter and pay cash on collection (৳0 delivery fee).</p>
        {note && <small>Note: {note}</small>}
      </div>
    </aside>
  );
}
