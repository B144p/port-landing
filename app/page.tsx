import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { Monitor } from "@/components/monitor";
import { EmptyState } from "@/components/states";
import { VersionConsole } from "@/components/version-console";
import { selectableVersions } from "@/features/frontend-version/client";
import { frontendVersionKeys } from "@/features/frontend-version/keys";
import { prefetchFrontendVersion } from "@/features/frontend-version/server";
import type { FrontendVersionList } from "@/features/frontend-version/client";
import { getQueryClient } from "@/lib/query-client";

// Regenerate every minute even when the list call never got as far as fetch.
export const revalidate = 60;

export default async function Home() {
  const queryClient = getQueryClient();
  await prefetchFrontendVersion(queryClient);

  // Undefined when the build or dev server couldn't reach port-server.
  const data = queryClient.getQueryData<FrontendVersionList>(
    frontendVersionKeys.all,
  );
  const isEmpty = data && selectableVersions(data.versions).length === 0;

  return (
    <main className="flex min-h-dvh items-center justify-center p-[14px]">
      <Monitor title="FRONTEND VERSION SELECT" className="w-full max-w-2xl">
        {isEmpty ? (
          <EmptyState />
        ) : (
          <HydrationBoundary state={dehydrate(queryClient)}>
            <VersionConsole />
          </HydrationBoundary>
        )}
      </Monitor>
    </main>
  );
}
