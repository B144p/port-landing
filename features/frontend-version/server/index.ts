import "server-only";
import type { QueryClient } from "@tanstack/react-query";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { backendGet } from "@/lib/backend";
import { frontendVersionKeys } from "../keys";
import type { FrontendVersionList } from "../types";

// No view header here — see lib/backend.ts's backendGet doc. The SSR read
// is silent; only the client-side refetch (see ../client, staleTime: 0)
// counts an actual visit.
const getFrontendVersion = () =>
  backendGet<FrontendVersionList>("/v1/frontend-version");

// On a running production server a failure must reach Next.js, so the last
// good page stays. At build time and in dev it must not: a sleeping backend
// would fail the deploy or crash the page, so that page renders without the
// list and the browser fetches it instead.
export async function prefetchFrontendVersion(
  queryClient: QueryClient,
): Promise<void> {
  const options = {
    queryKey: frontendVersionKeys.all,
    queryFn: getFrontendVersion,
  };
  const strict =
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD;
  if (strict) await queryClient.fetchQuery(options);
  else await queryClient.prefetchQuery(options);
}
