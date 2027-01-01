import type { RedisClientType } from "redis";
import { ChatAnthropic } from "@langchain/anthropic";
import { createRunAgentActivity } from "zeitlich";
import {
  createLangChainAdapter,
  createLangChainModelInvoker,
} from "zeitlich/adapters/thread/langchain";
import type { WorkflowClient } from "@temporalio/client";

const SCOPE = "AskNietzscheAgent";

/**
 * Creates activities for the Nietzsche subagent workflow.
 * No tools are bound - this agent only reflects and responds.
 */
export const createNietzscheSubagentActivities = ({
  redis,
  client,
}: {
  redis: RedisClientType;
  client: WorkflowClient;
}) => {
  const adapter = createLangChainAdapter({ redis });
  return {
    ...adapter.createActivities(SCOPE),
    ...createRunAgentActivity(
      client,
      createLangChainModelInvoker({
        redis,
        model: new ChatAnthropic({
          model: "claude-sonnet-4-6",
          maxRetries: 2,
          thinking: {
            budget_tokens: 2000,
            type: "enabled",
          },
          maxTokens: 3000,
          betas: ["interleaved-thinking-2025-05-14"],
        }),
      }),
      SCOPE
    ),
  };
};
