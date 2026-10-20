import type { ChatMessage } from "./chat-message";

export interface Exchange {
  question: string;
  answer: string;
  createdAt: number;
}

export interface Session {
  id: string;
  createdAt: number;
  updatedAt: number;
  exchanges: Exchange[];
}

const TITLE_LENGTH = 30;

export function newSession(id: string, now: number): Session {
  return { id, createdAt: now, updatedAt: now, exchanges: [] };
}

/** 标题取第一个问题前 30 字。 */
export function sessionTitle(session: Session): string {
  const first = session.exchanges[0]?.question;
  if (!first) return "新会话";
  return Array.from(first.replace(/\s+/g, " ").trim()).slice(0, TITLE_LENGTH).join("");
}

export function addExchange(session: Session, exchange: Exchange): Session {
  return { ...session, updatedAt: exchange.createdAt, exchanges: [...session.exchanges, exchange] };
}

export function upsertSession(sessions: Session[], session: Session): Session[] {
  const exists = sessions.some((item) => item.id === session.id);
  return exists ? sessions.map((item) => (item.id === session.id ? session : item)) : [...sessions, session];
}

export function deleteSession(sessions: Session[], id: string): Session[] {
  return sessions.filter((session) => session.id !== id);
}

export function sortSessions(sessions: Session[]): Session[] {
  return [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function latestSession(sessions: Session[]): Session | undefined {
  return sortSessions(sessions)[0];
}

/** 每次发送带上本会话全部历史。 */
export function toChatMessages(session: Session, question: string): ChatMessage[] {
  return [
    ...session.exchanges.flatMap((exchange): ChatMessage[] => [
      { role: "user", content: exchange.question },
      { role: "assistant", content: exchange.answer },
    ]),
    { role: "user", content: question },
  ];
}
