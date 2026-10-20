import type { ChatMessage } from "./chat-message";
import type { TargetLanguage } from "./language";

const LANGUAGE_NAMES: Record<TargetLanguage, string> = {
  en: "English",
  zh: "Simplified Chinese",
};

/** 翻译提示词：告诉模型目标语言；只输出译文；保留原文的换行和格式。 */
export function translationMessages(text: string, target: TargetLanguage): ChatMessage[] {
  return [
    {
      role: "system",
      content:
        `You are a translator. Translate the user's text into ${LANGUAGE_NAMES[target]}. ` +
        "Output only the translation, with no explanations or notes. " +
        "Keep the original line breaks and formatting (Markdown, lists, code) unchanged.",
    },
    { role: "user", content: text },
  ];
}
