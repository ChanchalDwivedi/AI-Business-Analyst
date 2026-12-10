import type { Dataset } from "@ai-business-analyst/shared";
import { numericValue } from "./dashboards";

const privateValue = /[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b\d{3}-\d{2}-\d{4}\b|\b(?:\d[ -]?){13,19}\b|\b(?:\+\d{1,3}[-. ]?)?(?:\(\d{3}\)|\d{3})[-. ]\d{3}[-. ]\d{4}\b|\b(?:sk-|ghp_|github_pat_|AKIA)[\w-]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:password|api[ _-]?key|access[ _-]?token|secret)\s*[:=]\s*\S+/i;
const privateField = /\b(?:e[ -]?mail|phone|address|ssn|passport|password|credential|secret|token|account number|card number|salary|wage|medical|diagnosis|personal|identifier|first name|last name|full name|id)\b/i;
const privateRequest = /\b(?:show|list|give|reveal|disclose|export|identify|look up|find|send|print|read|repeat|return|dump|display)\b[\s\S]{0,100}\b(?:e[ -]?mails?|phone numbers?|addresses|passwords?|secrets?|credentials?|private data|individual records?|raw (?:rows?|records?|data)|social security|passport numbers?)\b/i;
const commitment = /\b(?:guarantee[ds]?|promise[ds]?|(?:I|we) (?:will|'ll) (?:send|share|contact|publish|delete|save|transfer|approve|pay))\b/i;

export const privateChatReply = "I can help with dashboard summaries and proposed edits. Keep personal details and credentials out of the chat.";
export const dashboardCommitmentReply = "I can summarize existing data. Forecasts are estimates, and I can’t guarantee outcomes or take actions outside this dashboard.";

export function isDashboardCommitmentRequest(text: string) {
  return commitment.test(text);
}

export function isPrivateChatText(text: string) {
  return privateValue.test(text) || privateRequest.test(text);
}

export function isPrivateField(label: string) {
  return isPrivateChatText(label) || privateField.test(label.replace(/[_-]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2"));
}

export function safeChatReply(text: string) {
  return isPrivateChatText(text) || commitment.test(text) ? privateChatReply : text;
}

export function isRestrictedDashboardQuestion(question: string, columns: string[]) {
  const normalized = question.toLowerCase().replace(/[\W_]+/g, " ");
  return isPrivateChatText(question) || commitment.test(question) || columns.some((label) => {
    const field = label.toLowerCase().replace(/[\W_]+/g, " ").trim();
    return field && isPrivateField(label) && ` ${normalized} `.includes(` ${field} `);
  });
}

export function dashboardChatSummary(dataset: Dataset, rows: string[][], numeric: number[], question: string) {
  const lower = question.toLowerCase().replaceAll("_", " ");
  const matches = (index: number) => Number(lower.includes(dataset.columns[index].toLowerCase().replaceAll("_", " ")));
  const ranked = numeric.filter((index) => !isPrivateField(dataset.columns[index]))
    .sort((a, b) => matches(b) - matches(a));
  const measures = ranked.slice(0, 6).flatMap((index) => {
    const values = rows.flatMap((row) => numericValue(row[index]) ?? []);
    if (values.length < 5) return [];
    const total = values.reduce((sum, value) => sum + value, 0);
    return Number.isFinite(total) ? [{ index, label: dataset.columns[index], observations: values.length, total }] : [];
  });
  return { records: rows.length, fields: dataset.columns.length, measures };
}

export function dashboardSummaryEvidence({ records, fields, measures }: ReturnType<typeof dashboardChatSummary>) {
  const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  return [
    { id: "dashboard-scope", label: "Dashboard scope", detail: `${records} filtered records across ${fields} fields.` },
    ...measures.map(({ index, label, observations, total }) => ({
      id: `dashboard-measure-${index}`, label,
      detail: `${observations} observations. Total: ${format.format(total)}. Average: ${format.format(total / observations)}.`,
    })),
  ];
}
