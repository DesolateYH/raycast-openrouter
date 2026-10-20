import { getPreferenceValues } from "@raycast/api";
import OpenAI from "openai";
import type { ChatMessage } from "./chat-message";
import { readStream, type StreamResult } from "./stream";

type Prefs = {
  apiKey: string;
  chatModel: string;
  translateModel?: string;
};

export function chatModel(): string {
  return getPreferenceValues<Prefs>().chatModel.trim();
}

/** 翻译模型不填就用对话模型。 */
export function translateModel(): string {
  const prefs = getPreferenceValues<Prefs>();
  return prefs.translateModel?.trim() || prefs.chatModel.trim();
}

export async function streamChat(
  model: string,
  messages: ChatMessage[],
  signal: AbortSignal,
  onText: (text: string) => void,
): Promise<StreamResult> {
  const { apiKey } = getPreferenceValues<Prefs>();
  // 出错后不自动重试，所以 maxRetries 设为 0（SDK 默认重试 2 次）
  const client = new OpenAI({ apiKey, baseURL: "https://openrouter.ai/api/v1", maxRetries: 0 });
  const stream = await client.chat.completions.create({ model, messages, stream: true }, { signal });
  return readStream(stream, signal, onText);
}
