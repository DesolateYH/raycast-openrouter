import { LocalStorage } from "@raycast/api";
import type { Session } from "./sessions";

const STORAGE_KEY = "sessions";

export async function loadSessions(): Promise<Session[]> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  return raw ? (JSON.parse(raw) as Session[]) : [];
}

export async function saveSessions(sessions: Session[]): Promise<void> {
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
}
