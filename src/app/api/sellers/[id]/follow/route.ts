import { connection, NextResponse } from "next/server";
import { isProductUuid } from "@/lib/product-id";
import { isMissingSchema } from "@/lib/schema-availability";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function clientOrEmpty() {
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isProductUuid(id)) {
    return NextResponse.json({ following: false, available: false });
  }
  try {
    const { supabase, user } = await clientOrEmpty();
    if (!user) return NextResponse.json({ following: false, available: true, signedIn: false });
    const { data, error } = await supabase
      .from("seller_follows")
      .select("seller_id")
      .eq("follower_id", user.id)
      .eq("seller_id", id)
      .maybeSingle();
    if (error) {
      if (isMissingSchema(error)) return NextResponse.json({ following: false, available: false, signedIn: true });
      console.warn("Follow lookup skipped:", error.message);
      return NextResponse.json({ following: false, available: false, signedIn: true });
    }
    return NextResponse.json({ following: Boolean(data), available: true, signedIn: true });
  } catch (error) {
    console.warn("Follow lookup failed:", error);
    return NextResponse.json({ following: false, available: false });
  }
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isProductUuid(id)) return NextResponse.json({ error: "Seller not found" }, { status: 404 });
  try {
    const { supabase, user } = await clientOrEmpty();
    if (!user) return NextResponse.json({ error: "Sign in to follow a seller." }, { status: 401 });
    if (user.id === id) return NextResponse.json({ error: "You cannot follow your own seller profile." }, { status: 400 });
    const { error } = await supabase.from("seller_follows").insert({
      follower_id: user.id,
      seller_id: id,
    });
    if (error) {
      if (isMissingSchema(error)) return NextResponse.json({ available: false, following: false });
      if (error.code === "23505") return NextResponse.json({ following: true, available: true });
      console.warn("Follow insert skipped:", error.message);
      return NextResponse.json({ error: "Unable to follow this seller." }, { status: 400 });
    }
    return NextResponse.json({ following: true, available: true });
  } catch (error) {
    console.warn("Follow insert failed:", error);
    return NextResponse.json({ available: false, following: false });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isProductUuid(id)) return NextResponse.json({ error: "Seller not found" }, { status: 404 });
  try {
    const { supabase, user } = await clientOrEmpty();
    if (!user) return NextResponse.json({ error: "Sign in to change follows." }, { status: 401 });
    const { error } = await supabase
      .from("seller_follows")
      .delete()
      .eq("follower_id", user.id)
      .eq("seller_id", id);
    if (error) {
      if (isMissingSchema(error)) return NextResponse.json({ available: false, following: false });
      console.warn("Unfollow skipped:", error.message);
      return NextResponse.json({ error: "Unable to unfollow this seller." }, { status: 400 });
    }
    return NextResponse.json({ following: false, available: true });
  } catch (error) {
    console.warn("Unfollow failed:", error);
    return NextResponse.json({ available: false, following: false });
  }
}
