import type { ProjectPageData } from "./types/project";

export function cloneAgentStatus(agent: ProjectPageData["agent"]): ProjectPageData["agent"] {
  return agent ? { status: agent.status, notes: agent.notes.map((note) => ({ ...note })) } : undefined;
}
