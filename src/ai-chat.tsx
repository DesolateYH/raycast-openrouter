import { Action, ActionPanel, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useEffect, useRef, useState } from "react";
import { ChatInputForm } from "./components/ChatInputForm";
import { SessionList } from "./components/SessionList";
import { toFriendlyError } from "./lib/errors";
import { chatModel, streamChat } from "./lib/openrouter";
import { loadSessions, saveSessions } from "./lib/session-storage";
import {
  addExchange,
  deleteSession,
  latestSession,
  newSession,
  type Session,
  sessionTitle,
  toChatMessages,
  upsertSession,
} from "./lib/sessions";
import { showErrorToast } from "./lib/toast";

const PENDING_ID = "pending";

interface Pending {
  question: string;
  answer: string;
}

function itemId(index: number): string {
  return `exchange-${index}`;
}

function lastItemId(session: Session): string | undefined {
  return session.exchanges.length > 0 ? itemId(session.exchanges.length - 1) : undefined;
}

function exchangeMarkdown(question: string, answer: string): string {
  const quoted = question
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  return `${quoted}\n\n${answer}`;
}

function createSession(): Session {
  return newSession(randomUUID(), Date.now());
}

export default function Command() {
  const [sessions, setSessionsState] = useState<Session[]>([]);
  const [current, setCurrentState] = useState<Session>(createSession);
  const [isLoading, setIsLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [selectedId, setSelectedId] = useState<string>();
  const sessionsRef = useRef<Session[]>([]);
  const currentRef = useRef<Session>(current);
  const controllerRef = useRef<AbortController | null>(null);

  function setSessions(next: Session[]) {
    sessionsRef.current = next;
    setSessionsState(next);
    void saveSessions(next);
  }

  function setCurrent(session: Session) {
    currentRef.current = session;
    setCurrentState(session);
    setSelectedId(lastItemId(session));
  }

  useEffect(() => {
    void loadSessions().then((loaded) => {
      sessionsRef.current = loaded;
      setSessionsState(loaded);
      // 打开后进入最近的会话；一个会话都没有时留在新的空会话
      const latest = latestSession(loaded);
      if (latest) setCurrent(latest);
      setIsLoading(false);
    });
    // 关窗口时取消请求
    return () => controllerRef.current?.abort();
  }, []);

  function cancelAnswer() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setPending(null);
  }

  async function send(input: string) {
    const question = input.trim();
    if (!question || isLoading) return;
    if (controllerRef.current) {
      setSearchText(input);
      await showToast({ style: Toast.Style.Failure, title: "等回答结束" });
      return;
    }
    const session = currentRef.current;
    const controller = new AbortController();
    controllerRef.current = controller;
    setSearchText("");
    setPending({ question, answer: "" });
    setSelectedId(PENDING_ID);
    try {
      const result = await streamChat(chatModel(), toChatMessages(session, question), controller.signal, (answer) =>
        setPending({ question, answer }),
      );
      if (result.status === "cancelled") return;
      controllerRef.current = null;
      const updated = addExchange(session, { question, answer: result.text, createdAt: Date.now() });
      setSessions(upsertSession(sessionsRef.current, updated));
      setCurrent(updated);
      setPending(null);
    } catch (error) {
      if (controller.signal.aborted) return;
      controllerRef.current = null;
      // 这一问不存进会话，问题文字放回搜索栏，再按 ↵ 就是重发
      setPending(null);
      setSearchText(question);
      setSelectedId(lastItemId(currentRef.current));
      await showErrorToast(toFriendlyError(error, "chat"));
    }
  }

  function newChat() {
    cancelAnswer();
    setCurrent(createSession());
    setSearchText("");
  }

  function openSession(session: Session) {
    if (session.id === currentRef.current.id) return;
    cancelAnswer();
    setCurrent(session);
    setSearchText("");
  }

  function removeSession(id: string) {
    const next = deleteSession(sessionsRef.current, id);
    setSessions(next);
    if (currentRef.current.id === id) {
      cancelAnswer();
      setCurrent(latestSession(next) ?? createSession());
    }
  }

  // 第一个动作是 ↵ 发送；第二个动作 Raycast 自动给 ⌘↵
  function actions(answer?: string) {
    return (
      <ActionPanel>
        <Action title="发送" icon={Icon.Message} onAction={() => void send(searchText)} />
        {answer !== undefined && <Action.CopyToClipboard title="复制回答" content={answer} />}
        <Action.Push title="多行输入" icon={Icon.Text} target={<ChatInputForm onSend={(q) => void send(q)} />} />
        <Action title="新会话" icon={Icon.Plus} shortcut={Keyboard.Shortcut.Common.New} onAction={newChat} />
        <Action.Push
          title="会话列表"
          icon={Icon.List}
          target={<SessionList sessions={sessions} onOpen={openSession} onDelete={removeSession} />}
        />
      </ActionPanel>
    );
  }

  const hasItems = current.exchanges.length > 0 || pending !== null;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={hasItems}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={pending ? "回答中…" : "输入问题，按 ↵ 发送"}
      navigationTitle={sessionTitle(current)}
      selectedItemId={selectedId}
    >
      {!hasItems && <List.EmptyView icon={Icon.Message} title="输入问题，按 ↵ 发送" actions={actions()} />}
      {current.exchanges.map((exchange, index) => (
        <List.Item
          key={itemId(index)}
          id={itemId(index)}
          title={exchange.question}
          detail={<List.Item.Detail markdown={exchangeMarkdown(exchange.question, exchange.answer)} />}
          actions={actions(exchange.answer)}
        />
      ))}
      {pending && (
        <List.Item
          id={PENDING_ID}
          title={pending.question}
          detail={<List.Item.Detail isLoading markdown={exchangeMarkdown(pending.question, pending.answer)} />}
          actions={actions()}
        />
      )}
    </List>
  );
}
