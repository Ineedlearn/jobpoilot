/** Shared JSON handling for the POST routes. */
export class BadRequest extends Error {}

export async function handle<T>(request: Request, run: (body: Partial<T>) => Promise<unknown>): Promise<Response> {
  let body: Partial<T>;
  try {
    body = (await request.json()) as Partial<T>;
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return Response.json({ error: "请求格式不对" }, { status: 400 });
  }
  try {
    return Response.json(await run(body));
  } catch (error) {
    const message = error instanceof Error ? error.message : "请求失败";
    return Response.json({ error: message }, { status: error instanceof BadRequest ? 400 : 502 });
  }
}

export function requireResume(resume: unknown): string {
  if (typeof resume !== "string" || resume.trim().length < 30) throw new BadRequest("请先填写简历。");
  return resume.trim();
}
