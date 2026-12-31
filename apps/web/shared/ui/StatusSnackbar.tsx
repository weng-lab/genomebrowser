"use client";

import { useState } from "react";
import { Notification } from "./NotificationStack";

export type StatusSeverity = "info" | "error";

type Notice = { id: string; message: string; severity?: StatusSeverity };

/**
 * A new notice can arrive before the last one expires. Keep the older cards on their
 * own clocks. Only the current card can clear the caller's latest notice.
 */
export function StatusSnackbar({
  id,
  message,
  severity,
  onClose,
}: Omit<Notice, "id"> & {
  id: string | undefined;
  onClose: () => void;
}) {
  const [notices, setNotices] = useState<Notice[]>([]);
  if (id !== undefined && !notices.some((notice) => notice.id === id)) {
    setNotices([...notices, { id, message, severity }]);
  }
  return notices.map((notice) => (
    <Notification
      key={notice.id}
      message={notice.message}
      severity={notice.severity}
      onClose={() => {
        setNotices((current) => current.filter((item) => item.id !== notice.id));
        if (notice.id === id) onClose();
      }}
    />
  ));
}
