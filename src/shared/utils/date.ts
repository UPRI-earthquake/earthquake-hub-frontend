export function formatTimestamp(timestamp: string): string {
  // Convert "2021-08-21 00:44:53.000 +0800" into a parseable ISO string
  const date = new Date(timestamp.replace(" ", "T").replace(" +", "+"));

  const now = new Date();

  const isToday = date.toLocaleDateString("en-CA", {
    timeZone: "Asia/Manila",
  }) === now.toLocaleDateString("en-CA", {
    timeZone: "Asia/Manila",
  });

  const formattedTime = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  const day = isToday
    ? "Today"
    : new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Manila",
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date);

  return `${day}, ${formattedTime.replace(" ", "")}`;
}

export function formatRelativeTime(timestamp: string): string {
  const date = new Date(timestamp.replace(" ", "T").replace(" +", "+"));
  const diffMs = Date.now() - date.getTime();

  const minutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(diffMs / 3600000);

  if (minutes < 3) return "Just now";
  if (minutes < 60) return `${minutes} mins ago`;

  if (hours < 24) {
    return hours === 1 ? "An hour ago" : `${hours} hours ago`;
  }

  return ""; // Older than 24 hours
}