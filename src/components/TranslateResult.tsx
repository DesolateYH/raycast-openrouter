import { Action, ActionPanel, Detail } from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { splitEdgeWhitespace, splitIntoChunks } from "../lib/chunk";
import { toFriendlyError } from "../lib/errors";
import { targetLanguage } from "../lib/language";
import { streamChat, translateModel } from "../lib/openrouter";
import { showErrorToast } from "../lib/toast";
import { translationMessages } from "../lib/translate";

type Status = "translating" | "done" | "failed";

export function TranslateResult({ text }: { text: string }) {
  // 整段文字只判断一次目标语言，所有块都用它
  const chunks = useMemo(() => splitIntoChunks(text), [text]);
  const target = useMemo(() => targetLanguage(text), [text]);
  const [parts, setParts] = useState<string[]>(() => chunks.map(() => ""));
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<Status>("translating");
  const controllerRef = useRef<AbortController | null>(null);

  function setPart(i: number, value: string) {
    setParts((prev) => prev.map((part, j) => (j === i ? value : part)));
  }

  // 从第 start 块开始按顺序一块一块翻；失败后「重试」从失败的那块接着翻
  async function translateFrom(start: number) {
    const controller = new AbortController();
    controllerRef.current = controller;
    setStatus("translating");
    for (let i = start; i < chunks.length; i++) {
      setIndex(i);
      const { leading, body, trailing } = splitEdgeWhitespace(chunks[i]);
      if (!body) {
        setPart(i, chunks[i]);
        continue;
      }
      try {
        const result = await streamChat(translateModel(), translationMessages(body, target), controller.signal, (t) =>
          setPart(i, leading + t),
        );
        if (result.status === "cancelled") return;
        setPart(i, leading + result.text + trailing);
      } catch (error) {
        if (controller.signal.aborted) return;
        // 失败的那块不显示半截译文，「复制已译部分」只复制译完的块
        setPart(i, "");
        setStatus("failed");
        await showErrorToast(toFriendlyError(error, "translate"));
        return;
      }
    }
    setStatus("done");
  }

  useEffect(() => {
    void translateFrom(0);
    // 关窗口时取消请求，不弹 toast
    return () => controllerRef.current?.abort();
  }, []);

  const translation = parts.join("");
  const progress = `${index + 1}/${chunks.length}`;
  const title =
    status === "translating" ? `翻译中 ${progress}` : status === "failed" ? `翻译失败 ${progress}` : "翻译完成";

  return (
    <Detail
      isLoading={status === "translating"}
      navigationTitle={title}
      markdown={translation}
      actions={
        status === "done" ? (
          // 第一个动作是 ↵，第二个动作 Raycast 自动给 ⌘↵
          <ActionPanel>
            <Action.CopyToClipboard title="复制译文" content={translation} />
            <Action.Paste title="粘贴到当前 App" content={translation} />
          </ActionPanel>
        ) : status === "failed" ? (
          <ActionPanel>
            <Action title="重试" onAction={() => void translateFrom(index)} />
            <Action.CopyToClipboard title="复制已译部分" content={translation} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
