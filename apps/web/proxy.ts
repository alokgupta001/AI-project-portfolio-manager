import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const webOrigin = process.env.PPM_WEB_ORIGIN;
  const host = request.headers.get("host");
  const accept = request.headers.get("accept") || "";
  const isDocumentNavigation =
    request.method === "GET" &&
    !request.nextUrl.pathname.startsWith("/api/") &&
    (request.headers.get("sec-fetch-mode") === "navigate" ||
      accept.includes("text/html"));

  if (webOrigin && host && isDocumentNavigation) {
    try {
      const target = new URL(webOrigin);
      const [hostname, port] = host.split(":");
      const targetPort =
        target.port || (target.protocol === "https:" ? "443" : "80");
      if (
        hostname === "127.0.0.1" &&
        target.hostname === "localhost" &&
        (port || "80") === targetPort
      ) {
        const destination = new URL(target.origin);
        destination.pathname = request.nextUrl.pathname;
        destination.search = request.nextUrl.search;
        return NextResponse.redirect(destination, 307);
      }
    } catch {
      // Ignore malformed PPM_WEB_ORIGIN and continue handling the request.
    }
  }
  return NextResponse.next();
}
