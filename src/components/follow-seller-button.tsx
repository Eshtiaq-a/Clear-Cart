"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export function FollowSellerButton({ sellerId }: { sellerId?: string | null }) {
  const [available, setAvailable] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [following, setFollowing] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!sellerId) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/sellers/${sellerId}/follow`);
        const body = await response.json().catch(() => null);
        if (cancelled || !body) return;
        setAvailable(body.available !== false);
        setSignedIn(Boolean(body.signedIn));
        setFollowing(Boolean(body.following));
      } catch (error) {
        console.warn("Follow state skipped:", error);
        if (!cancelled) setAvailable(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sellerId]);

  if (!sellerId || !available) return null;

  async function toggle() {
    if (!sellerId || pending) return;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/sellers/${sellerId}/follow`, {
        method: following ? "DELETE" : "POST",
      });
      const body = await response.json().catch(() => null);
      if (response.status === 401) {
        setMessage("Sign in to follow this seller.");
        return;
      }
      if (body?.available === false) {
        setAvailable(false);
        return;
      }
      if (!response.ok) {
        setMessage(body?.error || "Unable to update this follow.");
        return;
      }
      setFollowing(Boolean(body?.following));
      setSignedIn(true);
    } catch (error) {
      console.warn("Follow update failed:", error);
      setMessage("Unable to update this follow.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="follow-seller">
      <button className="button button-secondary" type="button" onClick={() => void toggle()} disabled={pending}>
        {following ? "Unfollow seller" : "Follow seller"}
      </button>
      <Link href={`/sellers/${sellerId}`}>Seller listings</Link>
      {!signedIn && <span>Following is saved on your account. No emails or texts.</span>}
      {message && <span role="status">{message}</span>}
    </div>
  );
}
