import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles, AlertTriangle, GraduationCap, MapPin } from "lucide-react";
import { Card, CardContent, CardHeader } from "../ui/Card.js";
import { Badge } from "../ui/Badge.js";
import { StatusBadge } from "../ui/StatusBadge.js";
import { LoadingSpinner } from "../ui/LoadingSpinner.js";
import { EmptyState } from "../ui/EmptyState.js";
import { ErrorState } from "../ui/ErrorState.js";
import { Pagination } from "../ui/Pagination.js";
import { useAsync } from "../../hooks/useAsync.js";
import { recommendationService } from "../../services/recommendationService.js";
import type { RecruiterRecommendedCandidatesResult } from "../../types/index.js";

export interface RecommendedCandidatesSectionProps {
  jobId: string;
}

export function RecommendedCandidatesSection({
  jobId,
}: RecommendedCandidatesSectionProps): JSX.Element {
  const [page, setPage] = useState(1);
  const fetcher = useCallback(
    () => recommendationService.getRecommendedCandidates(jobId, { page, limit: 5 }),
    [jobId, page]
  );
  const { data, isLoading, error, refetch } =
    useAsync<RecruiterRecommendedCandidatesResult>(fetcher, [jobId, page]);

  const items = data?.items ?? [];
  const pagination = data?.pagination;

  return (
    <Card className="mt-6">
      <CardHeader
        title="AI-Ranked Applicant Recommendations"
        subtitle="Ranked compatibility across applicants for this role using confirmed skills, experience, and semantic profile alignment."
        action={
          <Badge variant="info">
            <Sparkles className="mr-1 h-3 w-3" />
            Applicants only
          </Badge>
        }
      />
      <CardContent>
        {isLoading && (
          <div className="flex justify-center py-6">
            <LoadingSpinner />
          </div>
        )}

        {!isLoading && error && (
          <ErrorState
            title="Unable to load candidate recommendations"
            description={error}
            onRetry={refetch}
          />
        )}

        {!isLoading && !error && items.length === 0 && (
          <EmptyState
            icon={<Sparkles className="h-5 w-5" />}
            title="No applicants to rank yet"
            description="Candidate recommendations appear once candidates apply to this job."
          />
        )}

        {!isLoading && !error && items.length > 0 && (
          <div className="space-y-3">
            {items.map((item, idx) => {
              const rank = ((pagination?.page ?? 1) - 1) * (pagination?.limit ?? 5) + idx + 1;
              return (
                <div
                  key={item.applicationId}
                  className="rounded-lg border border-surface-border bg-surface-bg p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-navy-500">#{rank}</span>
                        <span className="text-sm font-semibold text-navy-900">
                          {item.candidate.name}
                        </span>
                        <StatusBadge status={item.applicationStatus} />
                        <Badge
                          variant={
                            item.dataCompleteness.availableComponents === 0
                              ? "neutral"
                              : item.matchScore >= 70
                              ? "success"
                              : item.matchScore >= 45
                              ? "info"
                              : "neutral"
                          }
                        >
                          {item.dataCompleteness.availableComponents === 0
                            ? "Insufficient data"
                            : `${item.matchScore}% match`}
                        </Badge>
                      </div>
                      {item.candidate.headline && (
                        <p className="mt-0.5 text-xs text-navy-600">{item.candidate.headline}</p>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-navy-500">
                        {item.candidate.experienceYears !== null && (
                          <span className="flex items-center gap-1">
                            <GraduationCap className="h-3.5 w-3.5" />
                            {item.candidate.experienceYears} yrs experience
                          </span>
                        )}
                        {item.candidate.location && (
                          <span className="flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" />
                            {item.candidate.location}
                          </span>
                        )}
                      </div>
                    </div>

                    <Link
                      to={`/recruiter/applications/${item.applicationId}`}
                      className="text-sm font-medium text-accent-600 hover:text-accent-700"
                    >
                      Review application
                    </Link>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-4 text-xs">
                    {item.matchedSkills.length > 0 && (
                      <div>
                        <span className="font-medium text-navy-600 mr-1.5">Matching:</span>
                        <span className="inline-flex flex-wrap gap-1">
                          {item.matchedSkills.map((s) => (
                            <Badge key={s} variant="success">
                              {s}
                            </Badge>
                          ))}
                        </span>
                      </div>
                    )}
                    {(item.missingRequiredSkills.length > 0 ||
                      item.missingPreferredSkills.length > 0) && (
                      <div>
                        <span className="font-medium text-navy-600 mr-1.5">Missing:</span>
                        <span className="inline-flex flex-wrap gap-1">
                          {item.missingRequiredSkills.map((s) => (
                            <Badge key={`req-${s}`} variant="warning">
                              {s} (req)
                            </Badge>
                          ))}
                          {item.missingPreferredSkills.map((s) => (
                            <Badge key={`pref-${s}`} variant="neutral">
                              {s}
                            </Badge>
                          ))}
                        </span>
                      </div>
                    )}
                  </div>

                  <p className="mt-2 text-xs text-navy-600">{item.explanation}</p>

                  {!item.dataCompleteness.isComplete && (
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-warning-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Partial evidence ({item.dataCompleteness.availableComponents}/
                        {item.dataCompleteness.totalComponents} signals available)
                      </span>
                    </div>
                  )}
                </div>
              );
            })}

            {pagination && pagination.totalPages > 1 && (
              <Pagination
                page={pagination.page}
                pageSize={pagination.limit}
                total={pagination.total}
                onPageChange={setPage}
              />
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
