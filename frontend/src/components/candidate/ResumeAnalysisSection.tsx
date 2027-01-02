import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles, Check, Pencil, Plus, X, FileText } from "lucide-react";
import { Card, CardContent, CardHeader } from "../ui/Card.js";
import { Button } from "../ui/Button.js";
import { Badge } from "../ui/Badge.js";
import { Select } from "../ui/Select.js";
import { Textarea } from "../ui/Textarea.js";
import { Input } from "../ui/Input.js";
import { LoadingSpinner } from "../ui/LoadingSpinner.js";
import { EmptyState } from "../ui/EmptyState.js";
import { ErrorState } from "../ui/ErrorState.js";
import { resumeService } from "../../services/resumeService.js";
import { useAuth } from "../../context/AuthContext.js";
import { useToast } from "../../context/ToastContext.js";
import { formatDateTime } from "../../lib/format.js";
import type {
  ApiResponse,
  ParsedResumeData,
  Resume,
  ResumeAnalysis,
  ResumeAnalysisStatus,
} from "../../types/index.js";

function isApiResponse(value: unknown): value is ApiResponse {
  return typeof value === "object" && value !== null && "message" in value;
}

function formatAnalyzeErrorMessage(err: unknown): string {
  const raw = isApiResponse(err) ? err.message : "Unable to analyze resume.";
  const lower = raw.toLowerCase();
  if (
    lower.includes("high demand") ||
    lower.includes("503") ||
    lower.includes("rate limit") ||
    lower.includes("429") ||
    lower.includes("timed out")
  ) {
    return "The AI resume analysis service is temporarily busy. Please try again in a moment.";
  }
  return raw;
}

const STATUS_META: Record<
  ResumeAnalysisStatus,
  { label: string; variant: "neutral" | "info" | "success" | "danger" }
> = {
  NOT_STARTED: { label: "Not analyzed", variant: "neutral" },
  PENDING: { label: "Analyzing", variant: "info" },
  COMPLETED: { label: "Analyzed", variant: "success" },
  FAILED: { label: "Failed", variant: "danger" },
};

export interface ResumeAnalysisSectionProps {
  resumes: Resume[];
  resumesLoading?: boolean;
}

export function ResumeAnalysisSection({
  resumes,
  resumesLoading = false,
}: ResumeAnalysisSectionProps): JSX.Element {
  const { user } = useAuth();
  const isDemo = Boolean(user?.isDemo);
  const { showToast } = useToast();
  const [selectedResumeId, setSelectedResumeId] = useState("");
  const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSavingEdits, setIsSavingEdits] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<ParsedResumeData | null>(null);
  const [newSkillInput, setNewSkillInput] = useState("");
  const [newToolInput, setNewToolInput] = useState("");

  useEffect(() => {
    if (!selectedResumeId && resumes.length > 0) {
      setSelectedResumeId(resumes[0].id);
    } else if (
      selectedResumeId &&
      resumes.length > 0 &&
      !resumes.some((r) => r.id === selectedResumeId)
    ) {
      setSelectedResumeId(resumes[0].id);
    } else if (resumes.length === 0) {
      setSelectedResumeId("");
      setAnalysis(null);
    }
  }, [resumes, selectedResumeId]);

  const loadAnalysis = async (resumeId: string): Promise<void> => {
    setIsLoading(true);
    setError(null);
    setAnalyzeError(null);
    setIsEditing(false);
    try {
      const res = await resumeService.getAnalysis(resumeId);
      if (res.success && res.data) {
        setAnalysis(res.data);
        setDraft(res.data.parsedData);
      } else {
        setError(res.message);
      }
    } catch (err) {
      setError(isApiResponse(err) ? err.message : "Unable to load resume analysis.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedResumeId) {
      void loadAnalysis(selectedResumeId);
    }
  }, [selectedResumeId]);

  const handleAnalyze = async (): Promise<void> => {
    if (!selectedResumeId || isAnalyzing) return;
    setIsAnalyzing(true);
    setError(null);
    setAnalyzeError(null);
    setIsEditing(false);
    try {
      const res = await resumeService.analyze(selectedResumeId);
      if (res.success && res.data) {
        setAnalysis(res.data);
        setDraft(res.data.parsedData);
        showToast("Resume analyzed successfully", "success");
      } else {
        setAnalyzeError(res.message);
      }
    } catch (err) {
      const msg = formatAnalyzeErrorMessage(err);
      setAnalyzeError(msg);
      showToast(msg, "error");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveEdits = async (): Promise<void> => {
    if (!selectedResumeId || !draft) return;
    setIsSavingEdits(true);
    try {
      const res = await resumeService.updateAnalysis(selectedResumeId, draft);
      if (res.success && res.data) {
        setAnalysis(res.data);
        setDraft(res.data.parsedData);
        setIsEditing(false);
        showToast("Extracted details updated", "success");
      } else {
        showToast(res.message, "error");
      }
    } catch (err) {
      showToast(isApiResponse(err) ? err.message : "Unable to save changes.", "error");
    } finally {
      setIsSavingEdits(false);
    }
  };

  const handleConfirmSkills = async (): Promise<void> => {
    if (!selectedResumeId) return;
    setIsConfirming(true);
    try {
      const combined = draft
        ? [...draft.technicalSkills, ...draft.toolsAndTechnologies]
        : undefined;
      const res = await resumeService.confirmSkills(selectedResumeId, combined);
      if (res.success && res.data) {
        setAnalysis(res.data);
        setDraft(res.data.parsedData);
        showToast("Skills confirmed and saved to your profile", "success");
      } else {
        showToast(res.message, "error");
      }
    } catch (err) {
      showToast(isApiResponse(err) ? err.message : "Unable to confirm skills.", "error");
    } finally {
      setIsConfirming(false);
    }
  };

  const addDraftItem = (field: "technicalSkills" | "toolsAndTechnologies", value: string): void => {
    const trimmed = value.trim();
    if (!trimmed || !draft) return;
    setDraft({
      ...draft,
      [field]: [...draft[field], trimmed],
    });
  };

  const removeDraftItem = (field: "technicalSkills" | "toolsAndTechnologies", idx: number): void => {
    if (!draft) return;
    setDraft({
      ...draft,
      [field]: draft[field].filter((_, i) => i !== idx),
    });
  };

  const parsed = isEditing ? draft : analysis?.parsedData ?? null;
  const statusMeta = analysis ? STATUS_META[analysis.status] : STATUS_META.NOT_STARTED;

  return (
    <Card>
      <CardHeader
        title="AI Resume Analysis & Skill Intelligence"
        subtitle="Extract structured profile details and review skills before saving them to your profile."
        action={analysis && <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>}
      />
      <CardContent className="space-y-5">
        {resumesLoading ? (
          <div className="flex justify-center py-6">
            <LoadingSpinner />
          </div>
        ) : resumes.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-5 w-5" />}
            title="No resume to analyze"
            description="Upload a PDF resume first to run AI extraction and skill normalization."
            action={
              <Link to="/candidate/resume">
                <Button size="sm" variant="outline">
                  Go to Resume page
                </Button>
              </Link>
            }
          />
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <Select
                  label="Select resume"
                  options={resumes.map((r) => ({ value: r.id, label: r.fileName }))}
                  value={selectedResumeId}
                  onChange={(e) => setSelectedResumeId(e.target.value)}
                />
              </div>
              <Button
                onClick={() => void handleAnalyze()}
                isLoading={isAnalyzing}
                disabled={isDemo || !selectedResumeId || isLoading || isAnalyzing}
                title={isDemo ? "Read-only in demo" : undefined}
              >
                <Sparkles className="h-4 w-4" />
                {isAnalyzing
                  ? "Analyzing resume..."
                  : analysis?.status === "COMPLETED"
                  ? "Re-analyze resume"
                  : isDemo
                  ? "Analyze (demo read-only)"
                  : "Analyze resume"}
              </Button>
            </div>

            {isLoading ? (
              <div className="flex justify-center py-8">
                <LoadingSpinner />
              </div>
            ) : error ? (
              <ErrorState description={error} onRetry={() => void loadAnalysis(selectedResumeId)} />
            ) : analyzeError && !parsed ? (
              <ErrorState
                title="Resume analysis temporarily unavailable"
                description={analyzeError}
                onRetry={() => void handleAnalyze()}
              />
            ) : analysis?.status === "FAILED" && !parsed ? (
              <ErrorState
                title="Resume analysis failed"
                description={analysis.errorMessage ?? "Unable to extract details from this PDF."}
                onRetry={() => void handleAnalyze()}
              />
            ) : !parsed ? (
              <EmptyState
                icon={<Sparkles className="h-5 w-5" />}
                title="Ready to analyze"
                description="Click 'Analyze resume' to extract your skills, experience, education, and projects."
              />
            ) : (
              <div className="space-y-5 border-t border-surface-border pt-4">
                {analyzeError && (
                  <ErrorState
                    title="Re-analysis failed"
                    description={analyzeError}
                    onRetry={() => void handleAnalyze()}
                  />
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-navy-500">
                    {analysis?.analyzedAt && (
                      <span>Analyzed {formatDateTime(analysis.analyzedAt)}</span>
                    )}
                    {analysis?.confirmedAt && (
                      <span className="ml-3 text-success-600">
                        · Skills confirmed {formatDateTime(analysis.confirmedAt)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {isEditing ? (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setDraft(analysis?.parsedData ?? null);
                            setIsEditing(false);
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          isLoading={isSavingEdits}
                          disabled={isDemo}
                          title={isDemo ? "Read-only in demo" : undefined}
                          onClick={() => void handleSaveEdits()}
                        >
                          Save edits
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isDemo}
                        title={isDemo ? "Read-only in demo" : undefined}
                        onClick={() => {
                          setDraft(analysis?.parsedData ?? null);
                          setIsEditing(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Review & edit
                      </Button>
                    )}
                    <Button
                      size="sm"
                      isLoading={isConfirming}
                      disabled={isDemo || isEditing}
                      title={isDemo ? "Read-only in demo" : undefined}
                      onClick={() => void handleConfirmSkills()}
                    >
                      <Check className="h-4 w-4" />
                      Confirm & save skills
                    </Button>
                  </div>
                </div>

                {/* Contact & Summary */}
                <div className="grid grid-cols-1 gap-4 rounded-md bg-surface-muted p-4 text-sm sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">
                      Contact
                    </p>
                    <p className="mt-1 font-medium text-navy-900">
                      {parsed.contact.fullName ?? "Not specified"}
                    </p>
                    <p className="text-xs text-navy-600">
                      {[parsed.contact.email, parsed.contact.phone, parsed.contact.location]
                        .filter(Boolean)
                        .join(" · ") || "No contact details extracted"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">
                      Professional Summary
                    </p>
                    {isEditing && draft ? (
                      <Textarea
                        className="mt-1"
                        rows={3}
                        value={draft.summary ?? ""}
                        onChange={(e) =>
                          setDraft({ ...draft, summary: e.target.value || null })
                        }
                      />
                    ) : (
                      <p className="mt-1 text-xs leading-relaxed text-navy-700">
                        {parsed.summary ?? "No summary extracted."}
                      </p>
                    )}
                  </div>
                </div>

                {/* Technical Skills & Tools */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-md border border-surface-border p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-navy-500">
                      Technical Skills
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {parsed.technicalSkills.length === 0 ? (
                        <span className="text-xs text-navy-400">None extracted</span>
                      ) : (
                        parsed.technicalSkills.map((skill, idx) => (
                          <span
                            key={`${skill}-${idx}`}
                            className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2.5 py-0.5 text-xs font-medium text-accent-700"
                          >
                            {skill}
                            {isEditing && (
                              <button
                                type="button"
                                aria-label={`Remove ${skill}`}
                                onClick={() => removeDraftItem("technicalSkills", idx)}
                                className="hover:text-danger-600"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        ))
                      )}
                    </div>
                    {isEditing && (
                      <div className="mt-3 flex gap-2">
                        <Input
                          placeholder="Add technical skill"
                          value={newSkillInput}
                          onChange={(e) => setNewSkillInput(e.target.value)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label="Add technical skill"
                          onClick={() => {
                            addDraftItem("technicalSkills", newSkillInput);
                            setNewSkillInput("");
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="rounded-md border border-surface-border p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-navy-500">
                      Tools & Technologies
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {parsed.toolsAndTechnologies.length === 0 ? (
                        <span className="text-xs text-navy-400">None extracted</span>
                      ) : (
                        parsed.toolsAndTechnologies.map((tool, idx) => (
                          <span
                            key={`${tool}-${idx}`}
                            className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-navy-700"
                          >
                            {tool}
                            {isEditing && (
                              <button
                                type="button"
                                aria-label={`Remove ${tool}`}
                                onClick={() => removeDraftItem("toolsAndTechnologies", idx)}
                                className="hover:text-danger-600"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        ))
                      )}
                    </div>
                    {isEditing && (
                      <div className="mt-3 flex gap-2">
                        <Input
                          placeholder="Add tool or technology"
                          value={newToolInput}
                          onChange={(e) => setNewToolInput(e.target.value)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label="Add tool or technology"
                          onClick={() => {
                            addDraftItem("toolsAndTechnologies", newToolInput);
                            setNewToolInput("");
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Experience & Education */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-navy-500">
                      Experience ({parsed.experience.length})
                    </h3>
                    {parsed.experience.length === 0 ? (
                      <p className="mt-1 text-xs text-navy-400">No work experience extracted.</p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {parsed.experience.map((exp, idx) => (
                          <li
                            key={idx}
                            className="rounded-md border border-surface-border p-3 text-xs"
                          >
                            <p className="font-semibold text-navy-900">
                              {exp.role} · {exp.company}
                            </p>
                            {(exp.startDate || exp.endDate) && (
                              <p className="text-navy-400">
                                {[exp.startDate, exp.endDate].filter(Boolean).join(" – ")}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-navy-500">
                      Education ({parsed.education.length})
                    </h3>
                    {parsed.education.length === 0 ? (
                      <p className="mt-1 text-xs text-navy-400">No education extracted.</p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {parsed.education.map((edu, idx) => (
                          <li
                            key={idx}
                            className="rounded-md border border-surface-border p-3 text-xs"
                          >
                            <p className="font-semibold text-navy-900">{edu.institution}</p>
                            {(edu.degree || edu.fieldOfStudy) && (
                              <p className="text-navy-600">
                                {[edu.degree, edu.fieldOfStudy].filter(Boolean).join(" · ")}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Projects & Certifications */}
                {(parsed.projects.length > 0 || parsed.certifications.length > 0) && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {parsed.projects.length > 0 && (
                      <div>
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-navy-500">
                          Projects ({parsed.projects.length})
                        </h3>
                        <ul className="mt-2 space-y-2">
                          {parsed.projects.map((proj, idx) => (
                            <li
                              key={idx}
                              className="rounded-md border border-surface-border p-3 text-xs"
                            >
                              <p className="font-semibold text-navy-900">{proj.name}</p>
                              {proj.description && (
                                <p className="mt-0.5 text-navy-600">{proj.description}</p>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {parsed.certifications.length > 0 && (
                      <div>
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-navy-500">
                          Certifications ({parsed.certifications.length})
                        </h3>
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-navy-700">
                          {parsed.certifications.map((cert, idx) => (
                            <li key={idx}>{cert}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Saved Candidate Skills */}
                {analysis && analysis.savedSkills.length > 0 && (
                  <div className="rounded-md border border-surface-border bg-surface-muted p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-navy-500">
                      Confirmed Profile Skills ({analysis.savedSkills.length})
                    </p>
                    <p className="mt-0.5 text-[11px] text-navy-400">
                      Candidate-confirmed skills used for matching. Independent verification is tracked separately.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {analysis.savedSkills.map((skill) => (
                        <Badge
                          key={skill.id}
                          variant={skill.isVerified ? "success" : "neutral"}
                        >
                          {skill.name}
                          {!skill.isVerified ? " (Unverified)" : " (Verified)"}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
