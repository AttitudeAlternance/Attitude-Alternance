export type ExtractedOffer = {
  poste: string;
  entreprise: string;
  lieu: string;
  type_contrat: string;
  description: string;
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
  description: "",
};

export async function extractOffer(input: PreviewInput): Promise<ExtractedOffer | null> {
  if (input.jsonLd) {
    const mapped = mapJsonLd(input.jsonLd);
    if (mapped) {
      if (!mapped.description && input.rawText) {
        mapped.description = input.rawText.slice(0, 4000);
      }
      return mapped;
    }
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
  const description =
    typeof jsonLd.description === "string" ? stripHtml(jsonLd.description) : "";

  if (!title && !entreprise) return null;

  return {
    poste: title,
    entreprise,
    lieu,
    type_contrat,
    description,
  };
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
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
    return { ...EMPTY_OFFER, description: rawText.slice(0, 4000) };
  }

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-3-5-haiku-20241022",
      max_tokens: 1000,
      messages: [
        {
          role: "user",
          content: `Voici le texte d'une page d'offre d'emploi. Extrait les informations suivantes et réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, avec les clés "poste", "entreprise", "lieu", "type_contrat" (toutes en string, mets une chaine vide si tu ne trouves pas) et "description" (le texte complet de la description du poste et des missions, jusqu'à 2000 caractères) :\n\n${rawText}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    return { ...EMPTY_OFFER, description: rawText.slice(0, 4000) };
  }

  const data = await response.json();
  const textBlock = Array.isArray(data.content)
    ? data.content.find((block: any) => block.type === "text")
    : null;
  const raw = textBlock && typeof textBlock.text === "string" ? textBlock.text : "{}";

  try {
    const parsed = JSON.parse(raw);
    return {
      poste: typeof parsed.poste === "string" ? parsed.poste : "",
      entreprise: typeof parsed.entreprise === "string" ? parsed.entreprise : "",
      lieu: typeof parsed.lieu === "string" ? parsed.lieu : "",
      type_contrat: typeof parsed.type_contrat === "string" ? parsed.type_contrat : "",
      description:
        typeof parsed.description === "string" ? parsed.description : rawText.slice(0, 4000),
    };
  } catch (e) {
    return { ...EMPTY_OFFER, description: rawText.slice(0, 4000) };
  }
}
