import Anthropic from "@anthropic-ai/sdk";

export const CATEGORIES = [
  "Person Follow-up",
  "Jira/Ticket Follow-up",
  "Deployment/Post-deployment check",
  "Client Confirmation",
  "Tracker/Sheet Update",
  "Daily Mandatory Activity",
  "Monthly Mandatory Activity",
  "Blocked/Waiting-on-someone",
  "General/Other",
];

const TASK_TOOL = {
  name: "record_task",
  description: "Record the structured fields extracted from a PM's quick-capture note.",
  input_schema: {
    type: "object",
    properties: {
      person: { type: "string", description: "Person's name mentioned, or empty string if none" },
      project: { type: "string", description: "Project/client name mentioned, or empty string if none" },
      category: { type: "string", enum: CATEGORIES },
      due_date: {
        type: "string",
        description: "Resolved absolute date in YYYY-MM-DD format, or empty string if no date/timeframe was mentioned. Never invent a date.",
      },
      status: { type: "string", enum: ["open", "blocked"] },
      next_action: { type: "string", description: "One short sentence describing what needs to happen next" },
      reference: { type: "string", description: "Jira ticket ID, URL, or other reference mentioned, or empty string" },
      blocked_on: { type: "string", description: "If status is blocked, who or what it is waiting on; else empty string" },
      recurrence: { type: "string", enum: ["none", "daily", "weekly", "monthly"] },
    },
    required: ["category", "status", "next_action", "recurrence"],
    additionalProperties: false,
  },
};

let client = null;
function getClient() {
  if (!client) client = new Anthropic();
  return client;
}

function fallback(rawText) {
  return {
    ai_parsed: false,
    person: null,
    project: null,
    category: "General/Other",
    due_date: null,
    status: "open",
    next_action: rawText,
    reference: null,
    blocked_on: null,
    recurrence: "none",
  };
}

export async function extractTask(rawText) {
  if (!process.env.ANTHROPIC_API_KEY) return fallback(rawText);

  const today = new Date();
  const todayISO = today.toISOString().slice(0, 10);
  const dow = today.toLocaleDateString("en-US", { weekday: "long" });

  try {
    const response = await getClient().messages.create(
      {
        model: process.env.CLAUDE_MODEL || "claude-haiku-4-5",
        max_tokens: 500,
        system:
          `Today's date is ${todayISO} (${dow}). You extract structured fields from a Project ` +
          `Manager's quick, informal note so it can be tracked as a task. Resolve relative dates ` +
          `("tomorrow", "next Monday", "end of month") against today's date into an absolute ` +
          `YYYY-MM-DD date. If no date or timeframe is mentioned, leave due_date as an empty string ` +
          `- never invent one.`,
        tools: [TASK_TOOL],
        tool_choice: { type: "tool", name: "record_task" },
        messages: [{ role: "user", content: rawText }],
      },
      { timeout: 8000 }
    );

    const toolUse = response.content.find((b) => b.type === "tool_use");
    if (!toolUse) return fallback(rawText);

    const f = toolUse.input;
    return {
      ai_parsed: true,
      person: f.person || null,
      project: f.project || null,
      category: f.category || "General/Other",
      due_date: f.due_date || null,
      status: f.status || "open",
      next_action: f.next_action || rawText,
      reference: f.reference || null,
      blocked_on: f.blocked_on || null,
      recurrence: f.recurrence || "none",
    };
  } catch (err) {
    console.warn("[claude] extraction failed, falling back:", err.message);
    return fallback(rawText);
  }
}
