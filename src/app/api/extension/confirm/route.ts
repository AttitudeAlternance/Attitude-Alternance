import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { corsHeaders } from "@/lib/extension/cors";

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

  const { error: insertError } = await supabase.from("candidatures").insert({
    user_id: userData.user.id,
    lien_original: body.url,
    poste: body.poste || "",
    entreprise: body.entreprise || "",
    lieu: body.lieu || "",
    type_contrat: body.type_contrat || "",
    source: "extension",
    statut_verification: "a_verifier",
  });

  if (insertError) {
    return NextResponse.json({ message: insertError.message }, { status: 500, headers });
  }

  return NextResponse.json({ ok: true }, { status: 200, headers });
}
