import { openExtensionPreferences, showToast, Toast } from "@raycast/api";
import type { FriendlyError } from "./errors";

export async function showErrorToast(error: FriendlyError): Promise<void> {
  await showToast({
    style: Toast.Style.Failure,
    title: error.title,
    message: error.message,
    primaryAction: error.openPreferences
      ? { title: "打开设置", onAction: () => openExtensionPreferences() }
      : undefined,
  });
}
