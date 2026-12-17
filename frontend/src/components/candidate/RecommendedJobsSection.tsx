import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles, MapPin, AlertTriangle, ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader } from "../ui/Card.js";
import { Badge } from "../ui/Badge.js";
import { Button } from "../ui/Button.js";
import { LoadingSpinner } from "../ui/LoadingSpinner.js";
import { EmptyState } from "../ui/EmptyState.js";
import { ErrorState } from "../ui/ErrorState.js";
import { Pagination } from "../ui/Pagination.js";
import { useAsync } from "../../hooks/useAsync.js";
import { recommendationService } from "../../services/recommendationService.js";
import { formatEmploymentType } from "../../lib/format.js";
import type { PaginatedResult, RecommendedJobItem } from "../../types/index.js";

export function RecommendedJobsSection(): JSX.Element {
  const [page, setPage] = useState(1);
  const fetcher = useCallback(
    () => recommendationService.getRecommendedJobs({ page, limit: 3 }),
    [page]
  );
  const { data, isLoading, error, refetch } =
    useAsync<PaginatedResult<RecommendedJobItem>>(fetcher, [page]);

  const items = data?.items ?? [];
  const pagination = data?.pagination;

  return (
    <Card className="mb-6">
      <CardHeader
        title="Recommended for you"
        subtitle="Explainable hybrid compatibility based on your confirmed skills, experience, and profile alignment."
        action={
          <Badge variant="info">
            <Sparkles className="mr-1 h-3 w-3" />
            Hybrid Match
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
            title="Unable to load job recommendations"
            description={error}
            onRetry={refetch}
          />
        )}

        {!isLoading && !error && items.length === 0 && (
          <EmptyState
            icon={<Sparkles className="h-5 w-5" />}
            title="No job recommendations yet"
            description="Complete your profile, confirm your skills, or check back as new open roles are published."
          />
        )}

        {!isLoading && !error && items.length > 0 && (
          <>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {items.map((item) => {
                const missingAll = [
                  ...item.missingRequiredSkills,
                  ...item.missingPreferredSkills,
                ];
                return (
                  <div
                    key={item.job.id}
                    className="flex flex-col justify-between rounded-lg border border-surface-border bg-surface-bg p-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            to={`/candidate/jobs/${item.job.id}`}
                            className="text-sm font-semibold text-navy-900 hover:text-accent-600"
                          >
                            {item.job.title}
                          </Link>
                          <p className="text-xs text-navy-600">{item.job.company.name}</p>
                        </div>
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

                      <div className="flex flex-wrap items-center gap-2 text-xs text-navy-500">
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {item.job.location}
                        </span>
                        <span>· {formatEmploymentType(item.job.employmentType)}</span>
                        {item.hasApplied && <Badge variant="info">Applied</Badge>}
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 rounded bg-surface-card p-2 text-center text-[11px] border border-surface-border">
                        <div>
                          <p className="text-navy-500">Semantic</p>
                          <p className="font-semibold text-navy-900">
                            {item.breakdown.semanticSimilarity.available
                              ? `${item.breakdown.semanticSimilarity.score}%`
                              : "N/A"}
                          </p>
                        </div>
                        <div>
                          <p className="text-navy-500">Skills</p>
                          <p className="font-semibold text-navy-900">
                            {item.breakdown.skillOverlap.available
                              ? `${item.breakdown.skillOverlap.score}%`
                              : "Fallback"}
                          </p>
                        </div>
                        <div>
                          <p className="text-navy-500">Experience</p>
                          <p className="font-semibold text-navy-900">
                            {item.breakdown.experienceFit.available
                              ? `${item.breakdown.experienceFit.score}%`
                              : "Fallback"}
                          </p>
                        </div>
                      </div>

                      {item.matchedSkills.length > 0 && (
                        <div>
                          <p className="mb-1 text-[11px] font-medium text-navy-600">
                            Matched skills
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {item.matchedSkills.slice(0, 5).map((s) => (
                              <Badge key={s} variant="success">
                                {s}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}

                      {missingAll.length > 0 && (
                        <div>
                          <p className="mb-1 text-[11px] font-medium text-navy-600">
                            Missing skills
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {item.missingRequiredSkills.slice(0, 4).map((s) => (
                              <Badge key={`req-${s}`} variant="warning">
                                {s} (req)
                              </Badge>
                            ))}
                            {item.missingPreferredSkills.slice(0, 2).map((s) => (
                              <Badge key={`pref-${s}`} variant="neutral">
                                {s}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}

                      <p className="text-xs leading-relaxed text-navy-600">
                        {item.explanation}
                      </p>

                      {!item.dataCompleteness.isComplete && (
                        <div className="flex items-start gap-1.5 rounded border border-warning-200 bg-warning-50 p-2 text-[11px] text-warning-800">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            Incomplete matching data ({item.dataCompleteness.availableComponents}/
                            {item.dataCompleteness.totalComponents} signals available).
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 pt-2 border-t border-surface-border">
                      <Link to={`/candidate/jobs/${item.job.id}`}>
                        <Button size="sm" variant="outline" className="w-full">
                          View job details
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            {pagination && pagination.totalPages > 1 && (
              <div className="mt-4">
                <Pagination
                  page={pagination.page}
                  pageSize={pagination.limit}
                  total={pagination.total}
                  onPageChange={setPage}
                />
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
