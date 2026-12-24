"use client";

import { useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { AutoLock } from "@/components/auto-lock";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { VersionRow } from "@/components/version-row";
import {
  EmptyCatalogError,
  selectableVersions,
  useFrontendVersion,
  type FrontendVersionList,
} from "@/features/frontend-version/client";

/**
 * A list that has loaded stays on screen, even if a later refetch fails
 * (React Query keeps the last good `data`). Without one — the page was built
 * while port-server was asleep — this shows the browser's own attempt to
 * fetch it.
 */
export function VersionConsole() {
  const { data, error, refetch } = useFrontendVersion();
  if (data) return <VersionList data={data} />;
  if (error instanceof EmptyCatalogError) return <EmptyState />;
  if (error) return <ErrorState onRetry={() => void refetch()} />;
  return <LoadingState />;
}

/**
 * Owns the channel cursor: arrow keys, Home/End, hover, and native
 * focus all move `selectedIndex` and keep DOM focus in sync with it,
 * so Tab order and the ▶ cursor never disagree about which row is
 * "current". Also tracks hover/focus-within to pause the auto-lock
 * countdown while a visitor is actively interacting with the list.
 */
function VersionList({ data }: { data: FrontendVersionList }) {
  // The fetcher refuses to resolve into an empty catalog (see
  // ../features/frontend-version/client), so `versions` can be derived
  // directly here with no local mirroring or "ignore empty" guard.
  const versions = selectableVersions(data.versions);
  const totalViews = data.totalViews;
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [interacting, setInteracting] = useState(false);
  const rowRefs = useRef<(HTMLAnchorElement | null)[]>([]);

  const focusRow = (index: number) => {
    const clamped = Math.max(0, Math.min(versions.length - 1, index));
    setSelectedIndex(clamped);
    rowRefs.current[clamped]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusRow(selectedIndex + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        focusRow(selectedIndex - 1);
        break;
      case "Home":
        event.preventDefault();
        focusRow(0);
        break;
      case "End":
        event.preventDefault();
        focusRow(versions.length - 1);
        break;
      default:
        break;
    }
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setInteracting(false);
    }
  };

  return (
    <div
      onMouseEnter={() => setInteracting(true)}
      onMouseLeave={() => setInteracting(false)}
      onFocus={() => setInteracting(true)}
      onBlur={onBlur}
    >
      <dl className="mb-4 grid grid-cols-[12ch_1fr] gap-x-4 gap-y-1 border-b border-green-dim/40 pb-3">
        <dt className="text-[11px] uppercase tracking-[0.05em] text-text-muted">
          Total Views
        </dt>
        <dd className="text-[13px] tabular-nums text-green-mid">
          {totalViews}
        </dd>
      </dl>
      <ul onKeyDown={onKeyDown}>
        {versions.map((version, index) => (
          <VersionRow
            key={version.id}
            ref={(el) => {
              rowRefs.current[index] = el;
            }}
            version={version}
            index={index}
            active={index === selectedIndex}
            onMouseEnter={() => setSelectedIndex(index)}
            onFocus={() => setSelectedIndex(index)}
          />
        ))}
      </ul>
      <AutoLock target={versions[0]} targetIndex={0} paused={interacting} />
    </div>
  );
}
