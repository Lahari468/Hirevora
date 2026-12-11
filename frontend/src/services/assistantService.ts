import { apiUtils } from "./api.js";
import type {
  AssistantChatRequest,
  AssistantChatResponse,
  AssistantConversationDetail,
  AssistantConversationSummary,
  PaginatedResult,
} from "../types/index.js";

export const assistantService = {
  sendMessage: (payload: AssistantChatRequest) =>
    apiUtils.post<AssistantChatResponse>("/api/assistant/chat", payload),

  listConversations: (params?: { page?: number; limit?: number }) =>
    apiUtils.get<PaginatedResult<AssistantConversationSummary>>(
      "/api/assistant/conversations",
      { params }
    ),

  getConversation: (id: string) =>
    apiUtils.get<AssistantConversationDetail>(`/api/assistant/conversations/${id}`),

  deleteConversation: (id: string) =>
    apiUtils.delete<null>(`/api/assistant/conversations/${id}`),
};
