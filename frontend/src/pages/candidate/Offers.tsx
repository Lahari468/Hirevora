import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, HeartHandshake, X } from "lucide-react";
import { AppShell } from "../../components/layout/AppShell.js";
import { PageHeader } from "../../components/layout/PageHeader.js";
import { Card } from "../../components/ui/Card.js";
import { Button } from "../../components/ui/Button.js";
import { Modal } from "../../components/ui/Modal.js";
import { StatusBadge } from "../../components/ui/StatusBadge.js";
import { EmptyState } from "../../components/ui/EmptyState.js";
import { ErrorState } from "../../components/ui/ErrorState.js";
import { LoadingSpinner } from "../../components/ui/LoadingSpinner.js";
import { useAsync } from "../../hooks/useAsync.js";
import { offerService } from "../../services/offerService.js";
import { applicationService } from "../../services/applicationService.js";
import { useToast } from "../../context/ToastContext.js";
import { useAuth } from "../../context/AuthContext.js";
import { formatDate } from "../../lib/format.js";
import type { ApiResponse, Application, Offer, PaginatedResult } from "../../types/index.js";

function isApiResponse(value: unknown): value is ApiResponse {
  return typeof value === "object" && value !== null && "message" in value;
}

export function Offers(): JSX.Element {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [reloadToken, setReloadToken] = useState(0);
  const [pendingAction, setPendingAction] = useState<{
    offer: Offer;
    action: "accept" | "reject";
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const offersFetcher = useCallback(() => offerService.listMine(1, 50), []);
  const appsFetcher = useCallback(
    () => applicationService.listMine({ page: 1, limit: 50, sort: "newest" }),
    []
  );

  const offersState = useAsync<PaginatedResult<Offer>>(offersFetcher, [reloadToken]);
  const appsState = useAsync<PaginatedResult<Application>>(appsFetcher, [reloadToken]);

  const appMap = useMemo(() => {
    const map = new Map<string, Application>();
    for (const app of appsState.data?.items ?? []) {
      map.set(app.id, app);
    }
    return map;
  }, [appsState.data]);

  const offers = offersState.data?.items ?? [];
  const isLoading = offersState.isLoading || appsState.isLoading;
  const error = offersState.error ?? appsState.error;

  const handleConfirm = async (): Promise<void> => {
    if (!pendingAction) return;
    setIsSubmitting(true);
    try {
      const { offer, action } = pendingAction;
      const res =
        action === "accept"
          ? await offerService.accept(offer.id)
          : await offerService.reject(offer.id);

      if (res.success) {
        showToast(
          action === "accept" ? "Offer accepted! Congratulations." : "Offer declined.",
          action === "accept" ? "success" : "info"
        );
        setPendingAction(null);
        setReloadToken((t) => t + 1);
      } else {
        showToast(res.message, "error");
      }
    } catch (err) {
      showToast(isApiResponse(err) ? err.message : "Unable to update offer.", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppShell title="Offers">
      <PageHeader title="Job Offers" description="Review and respond to offers you've received." />

      {error ? (
        <ErrorState description={error} onRetry={() => setReloadToken((t) => t + 1)} />
      ) : isLoading ? (
        <div className="flex h-48 items-center justify-center">
          <LoadingSpinner size="lg" />
        </div>
      ) : offers.length === 0 ? (
        <Card>
          <EmptyState
            icon={<HeartHandshake className="h-5 w-5" />}
            title="No offers yet"
            description="When a recruiter extends you an offer, you'll be able to review and respond to it here."
          />
        </Card>
      ) : (
        <div className="overflow-hidden rounded-lg border border-surface-border bg-surface-card shadow-card">
          <ul className="divide-y divide-surface-border">
            {offers.map((offer) => {
              const app = appMap.get(offer.applicationId);
              return (
                <li
                  key={offer.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/candidate/applications/${offer.applicationId}`}
                        className="text-sm font-semibold text-navy-900 hover:text-accent-700"
                      >
                        {app?.job?.title ?? "Job Offer"}
                      </Link>
                      <StatusBadge status={offer.status} />
                    </div>
                    {app?.job?.company && (
                      <p className="text-xs text-navy-500">{app.job.company.name}</p>
                    )}
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-navy-600">
                      {offer.salary && <span>Salary: {offer.salary}</span>}
                      {offer.startDate && <span>Starts {formatDate(offer.startDate)}</span>}
                      {offer.expiryDate && <span>Expires {formatDate(offer.expiryDate)}</span>}
                    </div>
                    {offer.notes && (
                      <p className="mt-1.5 whitespace-pre-line text-xs text-navy-500">
                        {offer.notes}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-navy-400">
                      Received {formatDate(offer.createdAt)}
                    </p>
                  </div>

                  {offer.status === "PENDING" && (
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        size="sm"
                        disabled={Boolean(user?.isDemo)}
                        title={user?.isDemo ? "Disabled in read-only demo" : undefined}
                        onClick={() => setPendingAction({ offer, action: "accept" })}
                      >
                        <Check className="h-4 w-4" />
                        Accept
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={Boolean(user?.isDemo)}
                        title={user?.isDemo ? "Disabled in read-only demo" : undefined}
                        onClick={() => setPendingAction({ offer, action: "reject" })}
                      >
                        <X className="h-4 w-4" />
                        Decline
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <Modal
        isOpen={pendingAction !== null}
        onClose={() => !isSubmitting && setPendingAction(null)}
        title={pendingAction?.action === "accept" ? "Accept job offer?" : "Decline job offer?"}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setPendingAction(null)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              variant={pendingAction?.action === "accept" ? "primary" : "danger"}
              isLoading={isSubmitting}
              onClick={() => void handleConfirm()}
            >
              {pendingAction?.action === "accept" ? "Confirm accept" : "Confirm decline"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-navy-600">
          {pendingAction?.action === "accept"
            ? "Accepting this offer will mark your application as hired and notify the recruiter."
            : "Declining this offer will mark your application as rejected and cannot be undone."}
        </p>
      </Modal>
    </AppShell>
  );
}
