"use client";

import { useAuth } from "@clerk/nextjs";
import type { ReactNode } from "react";
import { NotificationProvider } from "../shared/ui/notifications";

export function AppNotifications({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  return <NotificationProvider scope={userId}>{children}</NotificationProvider>;
}
