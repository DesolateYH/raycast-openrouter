import { Detail, getSelectedText, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { TranslateForm } from "./components/TranslateForm";
import { TranslateResult } from "./components/TranslateResult";

export default function Command() {
  // undefined：还在读；null：没读到
  const [text, setText] = useState<string | null>();

  useEffect(() => {
    getSelectedText()
      .then((selected) => (selected.trim() ? selected : null))
      .catch(() => null)
      .then((selected) => {
        if (selected === null) void showToast({ style: Toast.Style.Failure, title: "没读到选中文字" });
        setText(selected);
      });
  }, []);

  if (text === undefined) return <Detail isLoading />;
  // 读不到（比如终端开着安全键盘输入）就打开输入框
  if (text === null) return <TranslateForm />;
  return <TranslateResult text={text} />;
}
