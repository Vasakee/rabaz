const PREF_KEY = "rabaz_alerts_enabled";

export function isNotificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function getAlertsEnabled(): boolean {
  if (!isNotificationSupported()) return false;
  if (Notification.permission !== "granted") return false;
  try {
    return localStorage.getItem(PREF_KEY) !== "false";
  } catch {
    return true;
  }
}

export async function requestAlertsPermission(): Promise<{
  granted: boolean;
  reason?: string;
}> {
  if (!isNotificationSupported()) {
    return {
      granted: false,
      reason: "Your browser doesn't support desktop push notifications.",
    };
  }
  if (Notification.permission === "denied") {
    return {
      granted: false,
      reason:
        "Notifications are blocked in your browser settings. Allow notifications for this site to enable alerts.",
    };
  }
  const perm =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
  if (perm === "granted") {
    try {
      localStorage.setItem(PREF_KEY, "true");
    } catch {
      // ignore storage errors
    }
    return { granted: true };
  }
  return {
    granted: false,
    reason: "Notification permission was dismissed.",
  };
}

export function disableAlerts(): void {
  try {
    localStorage.setItem(PREF_KEY, "false");
  } catch {
    // ignore
  }
}

export function sendBrowserNotification(
  title: string,
  body: string,
  url?: string
): void {
  if (!getAlertsEnabled()) return;
  try {
    const n = new Notification(title, {
      body,
      icon: "/icon.svg",
      badge: "/icon.svg",
      tag: `rabaz-${Date.now()}`,
    });
    if (url) {
      n.onclick = () => {
        window.open(url, "_blank", "noopener,noreferrer");
        n.close();
      };
    }
  } catch {
    // ignore silent failures on restricted mobile webviews
  }
}
