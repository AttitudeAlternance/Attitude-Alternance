import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { corsHeaders } from "@/lib/extension/cors";
import { extractOffer } from "@/lib/extension/extractOffer";

export async function OPTIONS(request: NextRequest) {
  const origin = request.headers.get("origin");
  return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const headers = corsHeaders(origin);

  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    return NextResponse.json({ message: "Non authentifié." }, { status: 401, headers });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: authHeader } } }
  );

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData?.user) {
    return NextResponse.json({ message: "Session invalide." }, { status: 401, headers });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body.url !== "string") {
    return NextResponse.json({ message: "Requête invalide." }, { status: 400, headers });
  }

  const offer = await extractOffer({
    url: body.url,
    jsonLd: body.jsonLd,
    rawText: body.rawText,
  });

  if (!offer) {
    return NextResponse.json({ message: "Aucune offre détectée." }, { status: 422, headers });
  }

  return NextResponse.json(offer, { status: 200, headers });
}
