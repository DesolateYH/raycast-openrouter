import { Action, ActionPanel, Form, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";

export function ChatInputForm({ onSend }: { onSend: (question: string) => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ question: string }>({
    onSubmit: ({ question }) => {
      pop();
      onSend(question);
    },
    validation: { question: (value) => (value?.trim() ? undefined : "请输入问题") },
  });

  return (
    <Form
      navigationTitle="多行输入"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="发送" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea title="问题" placeholder="输入问题，可以粘贴长文本" {...itemProps.question} />
    </Form>
  );
}
