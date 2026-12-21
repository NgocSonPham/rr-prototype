import type { Company } from "../../lib/entry-path"
import type { ContentScopeContext } from "../../lib/content-os"

export const FALLBACK_PROJECT_NAME = "The Ten Commandments for the AI Age"

export type ResolvedContentScope = {
  scope: ContentScopeContext
  projects: Array<{ id: string; name: string }>
  defaultProjectId?: string
  defaultProjectName: string
}

/**
 * Derives RBAC-enforced `ContentScopeContext` from the current company and optional
 * active project. Org Admins (`org.canCreate`) can inspect all company projects and
 * see the `This Project | All` toggle inside project views; restricted members only
 * ever see items belonging to `org.projects` (`allowedProjectIds`).
 */
export function buildContentScope(
  org: Company,
  projectId?: string | null,
): ResolvedContentScope {
  const activeProjectId = projectId ?? null
  const currentProject = projectId
    ? org.projects.find((project) => project.id === projectId)
    : undefined
  const fallbackProject = org.projects[0]
  const defaultProjectId = currentProject?.id ?? fallbackProject?.id
  const defaultProjectName =
    currentProject?.name ?? fallbackProject?.name ?? FALLBACK_PROJECT_NAME

  return {
    scope: {
      activeProjectId,
      canSeeAllProjects: Boolean(org.canCreate),
      allowedProjectIds: org.projects.map((project) => project.id),
    },
    projects: org.projects.map((project) => ({ id: project.id, name: project.name })),
    defaultProjectId,
    defaultProjectName,
  }
}
