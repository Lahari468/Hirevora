import { useSearchParams } from "react-router-dom";
import { AppShell } from "../../components/layout/AppShell.js";
import { PageHeader } from "../../components/layout/PageHeader.js";
import { AssistantChatPanel } from "../../components/assistant/AssistantChatPanel.js";
import type { AssistantContextType } from "../../types/index.js";

const RECRUITER_SUGGESTIONS = [
  "Summarize applicants for my job.",
  "Explain why a candidate matches.",
  "What skills are common among applicants?",
  "Explain the requirements of my job.",
];

export function RecruiterAssistantPage(): JSX.Element {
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
        breadcrumb="Analyze applicants, match explanations, and job requirements for your roles"
      />
      <AssistantChatPanel
        role="RECRUITER"
        suggestions={RECRUITER_SUGGESTIONS}
        subtitle="Recruiter workspace"
        initialContextType={initialContextType}
        initialContextId={contextId}
        initialContextLabel={contextLabel}
        initialPrompt={initialPrompt}
      />
    </AppShell>
  );
}
