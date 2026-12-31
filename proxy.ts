import { NextResponse, type NextRequest } from "next/server";

// One shared password for the whole site, so strangers can't spend the AI credit.
export function proxy(req: NextRequest) {
  const password = process.env.APP_PASSWORD;
  // No password set: fine on your own computer, but never open on the live site.
  if (!password)
    return process.env.VERCEL ? new NextResponse("APP_PASSWORD is not set.", { status: 503 }) : NextResponse.next();
  const [scheme, value] = (req.headers.get("authorization") ?? "").split(" ");
  if (scheme === "Basic" && value) {
    const given = Buffer.from(value, "base64").toString();
    if (given.slice(given.indexOf(":") + 1) === password) return NextResponse.next(); // any user name
  }
  return new NextResponse("Password needed.", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Policy Proof Finder"' } });
}
