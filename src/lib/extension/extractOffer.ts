import Anthropic from "@anthropic-ai/sdk";

export type ExtractedOffer = {
  poste: string;
  entreprise: string;
  lieu: string;
  type_contrat: string;
};

type PreviewInput = {
  url: string;
  jsonLd?: any;
  rawText?: string;
};

const EMPTY_OFFER: ExtractedOffer = {
  poste: "",
  entreprise: "",
  lieu: "",
  type_contrat: "",
};

export async function extractOffer(input: PreviewInput): Promise<ExtractedOffer | null> {
  if (input.jsonLd) {
    const mapped = mapJsonLd(input.jsonLd);
    if (mapped) return mapped;
  }

  if (input.rawText) {
    return extractWithAI(input.rawText);
  }

  return null;
}

function mapJsonLd(jsonLd: any): ExtractedOffer | null {
  if (!jsonLd || typeof jsonLd !== "object") return null;

  const title = typeof jsonLd.title === "string" ? jsonLd.title : "";
  const org = jsonLd.hiringOrganization;
  const entreprise =
    typeof org === "string" ? org : typeof org?.name === "string" ? org.name : "";
  const lieu = extractLocation(jsonLd.jobLocation);
  const type_contrat =
    typeof jsonLd.employmentType === "string" ? jsonLd.employmentType : "";

  if (!title && !entreprise) return null;

  return {
    poste: title,
    entreprise,
    lieu,
    type_contrat,
  };
}

function extractLocation(jobLocation: any): string {
  if (!jobLocation) return "";
  const location = Array.isArray(jobLocation) ? jobLocation[0] : jobLocation;
  const address = location?.address;
  if (!address) return "";

  const parts = [address.addressLocality, address.addressRegion, address.addressCountry].filter(
    (part: unknown) => typeof part === "string" && part.length > 0
  );

  return parts.join(", ");
}

async function extractWithAI(rawText: string): Promise<ExtractedOffer> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return EMPTY_OFFER;
  }

  const client = new Anthropic({ apiKey });

  const message = await client.messages.create({
    model: "claude-3-5-haiku-20241022",
    max_tokens: 300,
    messages: [
      {
        role: "user",
        content: `Voici le texte d'une page d'offre d'emploi. Extrait les informations suivantes et réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, avec les clés "poste", "entreprise", "lieu", "type_contrat" (toutes en string, mets une chaine vide si tu ne trouves pas) :\n\n${rawText}`,
      },
    ],
  });

  const textBlock = message.content.find((block) => block.type === "text");
  const raw = textBlock && "text" in textBlock && textBlock.text ? textBlock.text : "{}";

  try {
    const parsed = JSON.parse(raw);
    return {
      poste: typeof parsed.poste === "string" ? parsed.poste : "",
      entreprise: typeof parsed.entreprise === "string" ? parsed.entreprise : "",
      lieu: typeof parsed.lieu === "string" ? parsed.lieu : "",
      type_contrat: typeof parsed.type_contrat === "string" ? parsed.type_contrat : "",
    };
  } catch (e) {
    return EMPTY_OFFER;
  }
}
