import { APIConnectionError, APIError } from "openai";

export type ErrorContext = "chat" | "translate";

export interface FriendlyError {
  title: string;
  message?: string;
  openPreferences: boolean;
}

/** 流已经开始输出后出的错，包括只有 error、没有内容的流。 */
export class StreamInterruptedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StreamInterruptedError";
  }
}

/** 优先取 OpenRouter 错误体里的原文 message，没有就用错误自己的 message。 */
export function errorMessage(error: unknown): string {
  if (error instanceof APIError) {
    const body = error.error as { message?: unknown } | undefined;
    if (typeof body?.message === "string") return body.message;
  }
  return error instanceof Error ? error.message : String(error);
}

export function toFriendlyError(error: unknown, context: ErrorContext): FriendlyError {
  const message = errorMessage(error);
  if (error instanceof StreamInterruptedError) {
    return { title: context === "chat" ? "回答中断" : "翻译中断", message, openPreferences: false };
  }
  // APIConnectionError 是 APIError 的子类，要先判断
  if (error instanceof APIConnectionError) {
    return { title: "连不上 OpenRouter，稍后再试", message, openPreferences: false };
  }
  if (error instanceof APIError && error.status !== undefined) {
    return fromStatus(error.status, message, retryAfterSeconds(error.headers));
  }
  return { title: "请求失败", message, openPreferences: false };
}

function fromStatus(status: number, message: string, retryAfter: number | undefined): FriendlyError {
  const later = retryAfter === undefined ? "稍后再试" : `${retryAfter} 秒后再试`;
  switch (status) {
    case 401:
      return { title: "API Key 无效或已被禁用", message, openPreferences: true };
    case 400:
      return { title: "参数错，检查模型 ID", message, openPreferences: true };
    case 402:
      return { title: "余额不足", message, openPreferences: false };
    case 403:
      return { title: "被审核拦截", message, openPreferences: false };
    case 408:
      return { title: `超时，${later}`, message, openPreferences: false };
    case 429:
      return { title: `限流，${later}`, message, openPreferences: false };
    case 502:
    case 503:
      return { title: `模型不可用，${later}`, message, openPreferences: false };
    default:
      return { title: `请求失败（${status}）`, message, openPreferences: false };
  }
}

function retryAfterSeconds(headers: Headers | undefined): number | undefined {
  const value = headers?.get("retry-after")?.trim();
  return value && /^\d+$/.test(value) ? Number(value) : undefined;
}
