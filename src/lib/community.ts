export const HELP_CATEGORIES = [
  { id: "food", label: "Food Assistance" },
  { id: "transportation", label: "Transportation" },
  { id: "housing", label: "Housing Support" },
  { id: "healthcare", label: "Healthcare" },
  { id: "childcare", label: "Childcare" },
  { id: "emotional", label: "Emotional Support" },
  { id: "other", label: "Other" },
] as const;

export type HelpCategory = (typeof HELP_CATEGORIES)[number]["id"];

export const URGENCY_LEVELS = [
  { id: "low", label: "Low", badgeClass: "bg-muted text-muted-foreground" },
  { id: "medium", label: "Medium", badgeClass: "bg-secondary text-secondary-foreground" },
  { id: "high", label: "High", badgeClass: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200" },
  { id: "critical", label: "Critical", badgeClass: "bg-destructive/15 text-destructive" },
] as const;

export type UrgencyLevel = (typeof URGENCY_LEVELS)[number]["id"];

export const REQUEST_STATUSES = [
  { id: "open", label: "Open", badgeClass: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200" },
  { id: "matched", label: "Matched", badgeClass: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200" },
  { id: "in_progress", label: "In Progress", badgeClass: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200" },
  { id: "completed", label: "Completed", badgeClass: "bg-secondary text-secondary-foreground" },
  { id: "cancelled", label: "Cancelled", badgeClass: "bg-muted text-muted-foreground" },
] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number]["id"];

export interface HelpRequestDraft {
  title: string;
  description: string;
  category: HelpCategory;
  urgency: UrgencyLevel;
  location: string;
  skills_needed: string[];
}

export function getCategoryLabel(category: string): string {
  return HELP_CATEGORIES.find((c) => c.id === category)?.label ?? category;
}

export function getUrgencyMeta(urgency: string) {
  return URGENCY_LEVELS.find((u) => u.id === urgency) ?? URGENCY_LEVELS[1];
}

export function getStatusMeta(status: string) {
  const normalized = status === "pending" ? "open" : status;
  return REQUEST_STATUSES.find((s) => s.id === normalized) ?? REQUEST_STATUSES[0];
}

export function parseSkillTags(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length >= 2)
    )
  ).slice(0, 10);
}
