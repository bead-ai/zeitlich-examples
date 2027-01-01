import { ChatAnthropic } from "@langchain/anthropic";
import {
  bindVirtualFs,
  createAskUserQuestionHandler,
  createRunAgentActivity,
  globHandler,
  readFileHandler,
  writeFileHandler,
  type ActivityToolHandler,
  type Sandbox,
  type SandboxContext,
} from "zeitlich";
import { fileSystemData, inMemoryFileResolver } from "./data";
import type { WorkflowClient } from "@temporalio/client";
import { createLangChainAdapter } from "zeitlich/adapters/thread/langchain";
import type { RedisClientType } from "redis";

const SCOPE = "MultiAgent";

export const createMainAgentActivities = ({
  client,
  redis,
}: {
  client: WorkflowClient;
  redis: RedisClientType;
}) => {
  const adapter = createLangChainAdapter({ redis });
  const virtualFs = bindVirtualFs(client, inMemoryFileResolver);

  /**
   * Adapts the built-in sandbox-backed file tool handlers to the in-memory
   * virtual filesystem. `virtualFs.wrap` resolves an ephemeral filesystem from
   * the workflow's file tree and exposes it via `ctx.virtualFs`; the built-in
   * handlers only ever read `ctx.sandbox.fs`, so we pass the virtual
   * filesystem through under that key.
   */
  const virtualFsHandler = <TArgs, TResult, TResponse>(
    handler: ActivityToolHandler<TArgs, TResult, SandboxContext, TResponse>
  ) =>
    virtualFs.wrap<TArgs, TResult, TResponse>((args, ctx) =>
      handler(args, {
        ...ctx,
        sandboxId: "virtual",
        sandbox: { fs: ctx.virtualFs } as unknown as Sandbox,
      })
    );

  return {
    ...adapter.createActivities(SCOPE),
    ...virtualFs.activities(SCOPE),
    ...createRunAgentActivity(
      client,
      adapter.createModelInvoker(
        new ChatAnthropic({
          model: "claude-sonnet-4-6",
          maxRetries: 2,
          thinking: {
            budget_tokens: 1024,
            type: "enabled",
          },
          maxTokens: 4000,
          betas: ["interleaved-thinking-2025-05-14"],
        })
      ),
      SCOPE
    ),
    generateFileTreeActivity: async () =>
      Object.keys(fileSystemData)
        .sort()
        .map((p) => `  ${p}`)
        .join("\n"),
    readFileHandlerActivity: virtualFsHandler(readFileHandler),
    globHandlerActivity: virtualFsHandler(globHandler),
    writeFileHandlerActivity: virtualFsHandler(writeFileHandler),
    askUserQuestionHandlerActivity: createAskUserQuestionHandler(),
  };
};
