import { useCallback, useMemo, useState } from "react";
import { useAsync } from "./useAsync.js";
import { jobService } from "../services/jobService.js";
import { applicationService } from "../services/applicationService.js";
import type {
  Job,
  RecruiterApplicationListItem,
} from "../types/index.js";

export type IndexedApplication = RecruiterApplicationListItem;

const PAGE_LIMIT = 50;

/**
 * Fetches applications across all jobs owned by the authenticated recruiter
 * via GET /api/recruiters/applications (paginated at the API's 50-item
 * page ceiling), eliminating the previous N+1 per-job fan-out. Also loads
 * the recruiter's jobs list for analytics/filters.
 */
export function useRecruiterApplicationsIndex() {
  const [reloadToken, setReloadToken] = useState(0);

  const jobsFetcher = useCallback(async () => {
    const all: Job[] = [];
    let page = 1;
    let totalPages = 1;

    do {
      const res = await jobService.listMine({ page, limit: PAGE_LIMIT, sort: "newest" });
      if (!res.success || !res.data) {
        return { success: false as const, message: res.message, error: res.error };
      }
      all.push(...res.data.items);
      totalPages = res.data.pagination.totalPages;
      page += 1;
    } while (page <= totalPages);

    return { success: true, message: "", data: all };
  }, []);
  const jobsState = useAsync<Job[]>(jobsFetcher, [reloadToken]);
  const jobs = useMemo(() => jobsState.data ?? [], [jobsState.data]);

  const appsFetcher = useCallback(async () => {
    const all: IndexedApplication[] = [];
    let page = 1;
    let totalPages = 1;

    do {
      const res = await applicationService.listForRecruiter({
        page,
        limit: PAGE_LIMIT,
        sort: "newest",
      });
      if (!res.success || !res.data) {
        return { success: false as const, message: res.message, error: res.error };
      }
      all.push(...res.data.items);
      totalPages = res.data.pagination.totalPages;
      page += 1;
    } while (page <= totalPages);

    return { success: true, message: "", data: all };
  }, []);

  const appsState = useAsync<IndexedApplication[]>(appsFetcher, [reloadToken]);

  return {
    applications: appsState.data ?? [],
    jobs,
    isLoading: jobsState.isLoading || appsState.isLoading,
    error: jobsState.error ?? appsState.error,
    refetch: () => setReloadToken((t) => t + 1),
  };
}
