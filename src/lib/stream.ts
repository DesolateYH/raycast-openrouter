import { errorMessage, StreamInterruptedError } from "./errors";

export interface StreamChunk {
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
  error?: { message?: string };
}

export type StreamResult = { status: "done"; text: string } | { status: "cancelled"; text: string };

/**
 * 把流式回答读成文字。onText 收到的是到目前为止的全部文字。
 * 流里带 error 字段、finish_reason 为 "error"、读的过程中抛错、或者什么内容都没有，都抛 StreamInterruptedError。
 * signal 取消后返回 cancelled，不再回调。
 */
export async function readStream(
  stream: AsyncIterable<StreamChunk>,
  signal: AbortSignal,
  onText: (text: string) => void,
): Promise<StreamResult> {
  let text = "";
  try {
    for await (const chunk of stream) {
      if (signal.aborted) break;
      if (chunk.error) throw new StreamInterruptedError(chunk.error.message ?? "OpenRouter 返回了错误");
      for (const choice of chunk.choices ?? []) {
        const delta = choice.delta?.content;
        if (delta) {
          text += delta;
          onText(text);
        }
        if (choice.finish_reason === "error") {
          throw new StreamInterruptedError("模型返回了错误（finish_reason 为 error）");
        }
      }
    }
  } catch (error) {
    if (signal.aborted) return { status: "cancelled", text };
    if (error instanceof StreamInterruptedError) throw error;
    throw new StreamInterruptedError(errorMessage(error));
  }
  if (signal.aborted) return { status: "cancelled", text };
  if (!text) throw new StreamInterruptedError("模型没有返回内容");
  return { status: "done", text };
}
