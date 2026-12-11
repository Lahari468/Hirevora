import { AppShell } from "../../components/layout/AppShell.js";
import { PageHeader } from "../../components/layout/PageHeader.js";
import { AssistantChatPanel } from "../../components/assistant/AssistantChatPanel.js";

const ADMIN_SUGGESTIONS = [
  "Explain platform policies.",
  "Explain role permissions.",
  "How does the recruitment workflow work?",
];

export function AdminAssistantPage(): JSX.Element {
  return (
    <AppShell title="AI Assistant">
      <PageHeader
        title="AI Platform Assistant"
        breadcrumb="Ask questions about authorized Hirevora platform documentation and policies"
      />
      <AssistantChatPanel
        role="ADMIN"
        suggestions={ADMIN_SUGGESTIONS}
        subtitle="Admin documentation workspace"
      />
    </AppShell>
  );
}
