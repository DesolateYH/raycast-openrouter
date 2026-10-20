import { Action, ActionPanel, Form, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { TranslateResult } from "./TranslateResult";

export function TranslateForm() {
  const { push } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ text: string }>({
    onSubmit: ({ text }) => push(<TranslateResult text={text} />),
    validation: { text: (value) => (value?.trim() ? undefined : "请输入要翻译的文字") },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="翻译" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea title="原文" placeholder="粘贴或输入要翻译的文字" {...itemProps.text} />
    </Form>
  );
}
