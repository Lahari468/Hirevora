import { useCallback, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Check, CheckCircle2, Circle, FileText, HeartHandshake, X } from "lucide-react";
import { AppShell } from "../../components/layout/AppShell.js";
import { PageHeader } from "../../components/layout/PageHeader.js";
import { Card, CardContent, CardHeader } from "../../components/ui/Card.js";
import { StatusBadge } from "../../components/ui/StatusBadge.js";
import { LoadingSpinner } from "../../components/ui/LoadingSpinner.js";
import { ErrorState } from "../../components/ui/ErrorState.js";
import { Button } from "../../components/ui/Button.js";
import { formatDate, formatDateTime } from "../../lib/format.js";
import { openAuthenticatedFile } from "../../lib/fileAccess.js";
import { resumeService } from "../../services/resumeService.js";
import { offerService } from "../../services/offerService.js";
import { useToast } from "../../context/ToastContext.js";
import { useApplicationDetails } from "../../hooks/useApplicationDetails.js";
import { useAsync } from "../../hooks/useAsync.js";
import { cn } from "../../lib/cn.js";
import type { ApiResponse, ApplicationStatus, Offer, PaginatedResult } from "../../types/index.js";

function isApiResponse(value: unknown): value is ApiResponse {
  return typeof value === "object" && value !== null && "message" in value;
}

const STATUS_ORDER: ApplicationStatus[] = [
  "APPLIED",
  "SCREENING",
  "SHORTLISTED",
  "INTERVIEW",
  "OFFER",
  "HIRED",
];

export function ApplicationDetails(): JSX.Element {
  const { applicationId } = useParams<{ applicationId: string }>();
  const { data: application, isLoading, error, refetch } = useApplicationDetails(applicationId);
  const { showToast } = useToast();
  const [offerActionLoading, setOfferActionLoading] = useState<"accept" | "reject" | null>(null);
  const [offerReloadToken, setOfferReloadToken] = useState(0);

  const offersFetcher = useCallback(() => offerService.listMine(1, 50), []);
  const offersState = useAsync<PaginatedResult<Offer>>(offersFetcher, [offerReloadToken]);
  const applicationOffer = offersState.data?.items.find((o) => o.applicationId === applicationId);

  const handleOfferDecision = async (action: "accept" | "reject"): Promise<void> => {
    if (!applicationOffer) return;
    setOfferActionLoading(action);
    try {
      const res =
        action === "accept"
          ? await offerService.accept(applicationOffer.id)
          : await offerService.reject(applicationOffer.id);
      if (res.success) {
        showToast(
          action === "accept" ? "Offer accepted! Congratulations." : "Offer declined.",
          action === "accept" ? "success" : "info"
        );
        setOfferReloadToken((t) => t + 1);
        refetch();
      } else {
        showToast(res.message, "error");
      }
    } catch (err) {
      showToast(isApiResponse(err) ? err.message : "Unable to update offer.", "error");
    } finally {
      setOfferActionLoading(null);
    }
  };

  const handleOpenResume = async (resumeId: string, fileName: string): Promise<void> => {
    try {
      await openAuthenticatedFile(resumeService.ownFileUrl(resumeId));
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Unable to open ${fileName}.`, "error");
    }
  };

  if (isLoading) {
    return (
      <AppShell title="Application">
        <div className="flex h-64 items-center justify-center">
          <LoadingSpinner size="lg" />
        </div>
      </AppShell>
    );
  }

  if (error || !application) {
    return (
      <AppShell title="Application">
        <ErrorState description={error ?? "This application could not be found."} onRetry={refetch} />
      </AppShell>
    );
  }

  const isRejected = application.status === "REJECTED";
  const currentIndex = STATUS_ORDER.indexOf(application.status);
  const history = application.statusHistory ?? [];

  return (
    <AppShell title="Application">
      <PageHeader
        title={application.job?.title ?? "Application"}
        breadcrumb={application.job?.company.name}
        actions={<StatusBadge status={application.status} />}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Application timeline" />
            <CardContent>
              {isRejected ? (
                <div className="flex items-center gap-3 rounded-md bg-danger-50 px-4 py-3">
                  <StatusBadge status="REJECTED" />
                  <p className="text-sm text-navy-600">
                    This application was not moved forward.
                  </p>
                </div>
              ) : (
                <ol className="space-y-0">
                  {STATUS_ORDER.map((status, idx) => {
                    const isComplete = idx <= currentIndex;
                    const isCurrent = idx === currentIndex;
                    const historyEntry = history.find((h) => h.newStatus === status);
                    return (
                      <li key={status} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          {isComplete ? (
                            <CheckCircle2
                              className={cn(
                                "h-5 w-5",
                                isCurrent ? "text-accent-600" : "text-success-600"
                              )}
                            />
                          ) : (
                            <Circle className="h-5 w-5 text-navy-200" />
                          )}
                          {idx < STATUS_ORDER.length - 1 && (
                            <span
                              className={cn(
                                "my-0.5 h-8 w-px",
                                isComplete ? "bg-success-300" : "bg-surface-border"
                              )}
                            />
                          )}
                        </div>
                        <div className="pb-6">
                          <p
                            className={cn(
                              "text-sm font-medium",
                              isComplete ? "text-navy-800" : "text-navy-400"
                            )}
                          >
                            {status.charAt(0) + status.slice(1).toLowerCase()}
                          </p>
                          {historyEntry && (
                            <p className="text-xs text-navy-400">
                              {formatDateTime(historyEntry.changedAt)}
                            </p>
                          )}
                          {historyEntry?.comment && (
                            <p className="mt-1 text-xs text-navy-500">{historyEntry.comment}</p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>

          {application.coverLetter && (
            <Card>
              <CardHeader title="Cover letter" />
              <CardContent>
                <p className="whitespace-pre-line text-sm leading-relaxed text-navy-700">
                  {application.coverLetter}
                </p>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Application info" />
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-navy-500">Applied</span>
                <span className="text-navy-800">{formatDate(application.appliedAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-navy-500">Last updated</span>
                <span className="text-navy-800">{formatDate(application.updatedAt)}</span>
              </div>
              {application.job && (
                <div className="flex justify-between">
                  <span className="text-navy-500">Location</span>
                  <span className="text-navy-800">{application.job.location}</span>
                </div>
              )}
            </CardContent>
          </Card>

          {application.resume && (
            <Card>
              <CardHeader title="Submitted resume" />
              <CardContent>
                <button
                  type="button"
                  onClick={() => void handleOpenResume(application.resume!.id, application.resume!.fileName)}
                  className="focus-ring flex w-full items-center gap-2 rounded-md border border-surface-border p-3 text-left text-sm text-navy-700 hover:bg-surface-muted"
                >
                  <FileText className="h-4 w-4 text-navy-400" />
                  {application.resume.fileName}
                </button>
              </CardContent>
            </Card>
          )}

          {applicationOffer && (
            <Card>
              <CardHeader
                title="Job offer"
                action={<StatusBadge status={applicationOffer.status} />}
              />
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-center gap-2 text-navy-700">
                  <HeartHandshake className="h-4 w-4 text-accent-600" />
                  <span className="font-medium">
                    {applicationOffer.status === "PENDING"
                      ? "You have received an offer for this role."
                      : `Offer status: ${applicationOffer.status.toLowerCase()}`}
                  </span>
                </div>
                {applicationOffer.salary && (
                  <div className="flex justify-between">
                    <span className="text-navy-500">Salary</span>
                    <span className="text-navy-800">{applicationOffer.salary}</span>
                  </div>
                )}
                {applicationOffer.startDate && (
                  <div className="flex justify-between">
                    <span className="text-navy-500">Start date</span>
                    <span className="text-navy-800">{formatDate(applicationOffer.startDate)}</span>
                  </div>
                )}
                {applicationOffer.expiryDate && (
                  <div className="flex justify-between">
                    <span className="text-navy-500">Expires</span>
                    <span className="text-navy-800">{formatDate(applicationOffer.expiryDate)}</span>
                  </div>
                )}
                {applicationOffer.notes && (
                  <p className="whitespace-pre-line text-xs text-navy-500">
                    {applicationOffer.notes}
                  </p>
                )}
                {applicationOffer.status === "PENDING" && (
                  <div className="flex gap-2 pt-1">
                    <Button
                      size="sm"
                      className="flex-1"
                      isLoading={offerActionLoading === "accept"}
                      disabled={offerActionLoading !== null}
                      onClick={() => void handleOfferDecision("accept")}
                    >
                      <Check className="h-4 w-4" />
                      Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1"
                      isLoading={offerActionLoading === "reject"}
                      disabled={offerActionLoading !== null}
                      onClick={() => void handleOfferDecision("reject")}
                    >
                      <X className="h-4 w-4" />
                      Decline
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {application.job && (
            <Link to={`/candidate/jobs/${application.job.id}`}>
              <Button variant="outline" className="w-full">
                View job posting
              </Button>
            </Link>
          )}
        </div>
      </div>
    </AppShell>
  );
}
