import { Link } from "react-router-dom";
import { cn } from "../../lib/cn.js";

export interface PipelineStage {
  key: string;
  label: string;
  count: number;
  href?: string;
}

export interface PipelineProps {
  stages: PipelineStage[];
  activeStageKey?: string;
}

/** Horizontal stage tracker for application/hiring pipelines (e.g. Applied -> Screening -> Interview -> Offer -> Hired). */
export function Pipeline({ stages, activeStageKey }: PipelineProps): JSX.Element {
  const total = stages.reduce((sum, s) => sum + s.count, 0);
  const maxCount = Math.max(1, ...stages.map((s) => s.count));

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
      {stages.map((stage) => {
        const isActive = stage.key === activeStageKey;
        const pctOfTotal = total > 0 ? Math.round((stage.count / total) * 100) : 0;
        const barWidth = stage.count > 0 ? Math.max(8, Math.round((stage.count / maxCount) * 100)) : 0;

        const cardBody = (
          <>
            <div className="flex items-center justify-between gap-1">
              <span
                className={cn(
                  "text-xs font-medium uppercase tracking-wide",
                  isActive ? "text-accent-700" : "text-navy-500"
                )}
              >
                {stage.label}
              </span>
              {total > 0 && (
                <span className="text-[11px] tabular-nums text-navy-400">{pctOfTotal}%</span>
              )}
            </div>
            <span
              className={cn(
                "font-display text-xl font-bold tabular-nums",
                isActive ? "text-accent-800" : "text-navy-900"
              )}
            >
              {stage.count}
            </span>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-border/70">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  isActive ? "bg-accent-600" : "bg-navy-700"
                )}
                style={{ width: `${barWidth}%` }}
              />
            </div>
          </>
        );

        const baseClasses = cn(
          "flex flex-col gap-1 rounded-lg border px-3.5 py-3 transition-colors",
          isActive
            ? "border-accent-200 bg-accent-50"
            : "border-surface-border bg-surface-subtle hover:border-navy-200 hover:bg-surface-muted/60"
        );

        return stage.href ? (
          <Link key={stage.key} to={stage.href} className={cn(baseClasses, "focus-ring")}>
            {cardBody}
          </Link>
        ) : (
          <div key={stage.key} className={baseClasses}>
            {cardBody}
          </div>
        );
      })}
    </div>
  );
}
