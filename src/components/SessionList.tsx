import { Action, ActionPanel, Alert, confirmAlert, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useState } from "react";
import { deleteSession, type Session, sessionTitle, sortSessions } from "../lib/sessions";

interface Props {
  sessions: Session[];
  onOpen: (session: Session) => void;
  onDelete: (id: string) => void;
}

export function SessionList({ sessions, onOpen, onDelete }: Props) {
  const { pop } = useNavigation();
  const [items, setItems] = useState(() => sortSessions(sessions));

  async function remove(session: Session) {
    const confirmed = await confirmAlert({
      title: "删除这个会话？",
      message: sessionTitle(session),
      primaryAction: { title: "删除", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    onDelete(session.id);
    setItems((prev) => deleteSession(prev, session.id));
  }

  return (
    <List navigationTitle="会话列表" searchBarPlaceholder="搜索会话">
      <List.EmptyView title="还没有会话" />
      {items.map((session) => (
        <List.Item
          key={session.id}
          title={sessionTitle(session)}
          accessories={[{ text: `${session.exchanges.length} 个问题` }, { date: new Date(session.updatedAt) }]}
          actions={
            <ActionPanel>
              <Action
                title="打开"
                icon={Icon.ArrowRight}
                onAction={() => {
                  onOpen(session);
                  pop();
                }}
              />
              <Action
                title="删除"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => void remove(session)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
