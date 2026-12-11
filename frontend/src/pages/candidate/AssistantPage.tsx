import { useSearchParams } from "react-router-dom";
import { AppShell } from "../../components/layout/AppShell.js";
import { PageHeader } from "../../components/layout/PageHeader.js";
import { AssistantChatPanel } from "../../components/assistant/AssistantChatPanel.js";
import type { AssistantContextType } from "../../types/index.js";

const CANDIDATE_SUGGESTIONS = [
  "Explain the requirements of a job.",
  "What skills am I missing?",
  "Help me prepare for an interview.",
  "Explain my job match score.",
];

export function CandidateAssistantPage(): JSX.Element {
  const [searchParams] = useSearchParams();
  const rawType = searchParams.get("contextType");
  const contextId = searchParams.get("contextId") ?? undefined;
  const contextLabel = searchParams.get("contextLabel") ?? undefined;
  const initialPrompt = searchParams.get("prompt") ?? undefined;

  const initialContextType: AssistantContextType | undefined =
    (rawType === "JOB" || rawType === "APPLICATION") && contextId
      ? rawType
      : undefined;

  return (
    <AppShell title="AI Assistant">
      <PageHeader
        title="AI Recruitment Assistant"
        breadcrumb="Explore job requirements, skill gaps, match scores, and interview preparation"
      />
      <AssistantChatPanel
        role="CANDIDATE"
        suggestions={CANDIDATE_SUGGESTIONS}
        subtitle="Candidate workspace"
        initialContextType={initialContextType}
        initialContextId={contextId}
        initialContextLabel={contextLabel}
        initialPrompt={initialPrompt}
      />
    </AppShell>
  );
}
