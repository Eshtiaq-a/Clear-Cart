"use client";

import { FormEvent, useEffect, useState } from "react";

type Review = {
  id: string;
  rating: number;
  body: string;
  createdAt: string;
  mine: boolean;
};

type Eligible = { orderItemId: string; orderId: string };

export function ProductReviews({ productId }: { productId: string }) {
  const [available, setAvailable] = useState(true);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [average, setAverage] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const [eligible, setEligible] = useState<Eligible[]>([]);
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function load() {
    const response = await fetch(`/api/products/${productId}/reviews`);
    const payload = await response.json().catch(() => null);
    if (!payload || payload.available === false) {
      setAvailable(false);
      return;
    }
    setAvailable(true);
    setReviews(payload.reviews || []);
    setAverage(payload.average);
    setCount(payload.count || 0);
    setEligible(payload.eligible || []);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/products/${productId}/reviews`);
        const payload = await response.json().catch(() => null);
        if (cancelled || !payload || payload.available === false) {
          if (!cancelled) setAvailable(false);
          return;
        }
        setReviews(payload.reviews || []);
        setAverage(payload.average);
        setCount(payload.count || 0);
        setEligible(payload.eligible || []);
      } catch (error) {
        console.warn("Reviews skipped:", error);
        if (!cancelled) setAvailable(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [productId]);

  if (!available) return null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    const target = editing
      ? { url: `/api/reviews/${editing}`, method: "PATCH", payload: { rating, body } }
      : eligible[0]
        ? { url: `/api/products/${productId}/reviews`, method: "POST", payload: { orderItemId: eligible[0].orderItemId, rating, body } }
        : null;
    if (!target) {
      setMessage("A review can be left after an order for this product is delivered.");
      return;
    }
    const response = await fetch(target.url, {
      method: target.method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(target.payload),
    });
    const payload = await response.json().catch(() => null);
    if (payload?.available === false) {
      setAvailable(false);
      return;
    }
    if (!response.ok) {
      setMessage(payload?.error || "Unable to save the review.");
      return;
    }
    setBody("");
    setEditing(null);
    setMessage(editing ? "Review updated." : "Review saved.");
    await load();
  }

  return (
    <section className="product-reviews" aria-label="Reviews">
      <h2>Reviews</h2>
      <p>
        {count > 0 && average !== null
          ? `${average} out of 5 from ${count} ${count === 1 ? "review" : "reviews"}.`
          : "No reviews yet."}
        {" "}Only buyers with a delivered order for this product can review it. One review per order line.
      </p>
      <ul>
        {reviews.map((review) => (
          <li key={review.id}>
            <strong>{review.rating}/5</strong>
            <span>{review.body}</span>
            {review.mine && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  setEditing(review.id);
                  setRating(review.rating);
                  setBody(review.body);
                }}
              >
                Edit your review
              </button>
            )}
          </li>
        ))}
      </ul>
      {(eligible.length > 0 || editing) && (
        <form onSubmit={(event) => void onSubmit(event)}>
          <label>
            Stars
            <select value={rating} onChange={(event) => setRating(Number(event.target.value))}>
              {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label>
            Review
            <textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={800} required />
          </label>
          <button className="button" type="submit">{editing ? "Update review" : "Publish review"}</button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
