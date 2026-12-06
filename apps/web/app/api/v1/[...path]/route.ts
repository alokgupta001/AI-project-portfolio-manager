import { NextRequest } from "next/server";

async function proxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const origin = process.env.API_ORIGIN;
  if (!origin)
    return Response.json(
      { error: { message: "API unavailable." } },
      { status: 503 },
    );
  if (path.some((part) => !/^[a-zA-Z0-9_-]+$/.test(part)))
    return new Response(null, { status: 400 });
  const headers = new Headers();
  for (const name of [
    "cookie",
    "content-type",
    "origin",
    "x-csrf-token",
    "if-match",
    "x-organization-id",
    "idempotency-key",
    "x-change-reason",
    "last-event-id",
    "x-hub-signature-256",
    "x-github-delivery",
    "x-github-event",
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  let body: Blob | string | undefined;
  const upload =
    request.method === "POST" && path.length === 1 && path[0] === "documents";
  const hasBody = !["GET", "HEAD"].includes(request.method);
  if (hasBody && (upload || ["integrations", "ml"].includes(path[0]))) {
    const limit = upload ? 11_200_000 : 650_000;
    if (Number(request.headers.get("content-length")) > limit)
      return new Response(null, { status: 413 });
    const reader = request.body?.getReader();
    const chunks: ArrayBuffer[] = [];
    let size = 0;
    if (reader) {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.byteLength;
        if (size > limit) {
          await reader.cancel();
          return new Response(null, { status: 413 });
        }
        chunks.push(Uint8Array.from(next.value).buffer);
      }
      body = new Blob(chunks);
    }
  } else if (hasBody) {
    body = await request.text();
    if (body.length > (path[0] === "assessment" ? 2_097_152 : 16_384))
      return new Response(null, { status: 413 });
  }
  try {
    const result = await fetch(
      `${origin}/api/v1/${path.join("/")}${request.nextUrl.search}`,
      {
        method: request.method,
        headers,
        body,
        cache: "no-store",
        redirect: "error",
        signal:
          path.at(-1) === "events"
            ? request.signal
            : AbortSignal.any([
                request.signal,
                AbortSignal.timeout(
                  path.join("/") === "ai/chat" ? 135_000 : 15_000,
                ),
              ]),
      },
    );
    const output = new Headers({
      "Content-Type": result.headers.get("content-type") || "application/json",
      "Cache-Control": "no-store",
    });
    for (const name of [
      "x-request-id",
      "retry-after",
      "content-disposition",
      "content-security-policy",
      "x-content-type-options",
    ]) {
      const value = result.headers.get(name);
      if (value) output.set(name, value);
    }
    for (const value of result.headers.getSetCookie())
      output.append("Set-Cookie", value);
    return new Response(result.body, {
      status: result.status,
      headers: output,
    });
  } catch {
    return Response.json(
      { error: { message: "API unavailable. Try again shortly." } },
      { status: 503 },
    );
  }
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PATCH,
  proxy as PUT,
  proxy as DELETE,
};
