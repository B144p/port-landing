import { proxyGet } from "@/lib/backend";

// Above proxyGet's own timeout, so the platform doesn't stop the function first.
export const maxDuration = 15;

export async function GET(request: Request) {
  return proxyGet(request, "/v1/frontend-version");
}
