import { askVision, llmConfigFromHeaders, type ImageMediaType } from "../../../lib/llm";

export const dynamic = "force-dynamic";

const ALLOWED: ImageMediaType[] = ["image/png", "image/jpeg", "image/gif", "image/webp"];

/** POST /api/parse-image { imageBase64, mediaType } -> { text } (vision OCR of a résumé image). */
export async function POST(request: Request) {
  const llm = llmConfigFromHeaders(request.headers);

  let body: { imageBase64?: string; mediaType?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const imageBase64 = body.imageBase64?.trim();
  const mediaType = body.mediaType as ImageMediaType | undefined;
  if (!imageBase64 || !mediaType || !ALLOWED.includes(mediaType)) {
    return Response.json({ error: "Provide imageBase64 and a supported mediaType (png/jpeg/gif/webp)." }, { status: 400 });
  }

  try {
    const text = await askVision({
      llm,
      system: "You transcribe the full text content of a résumé image accurately. Output plain text, preserving structure. Do not add or invent anything.",
      prompt: "Transcribe this résumé image into plain text.",
      imageBase64,
      mediaType,
      maxTokens: 4000,
    });
    return Response.json({ text });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "OCR failed" }, { status: 500 });
  }
}
