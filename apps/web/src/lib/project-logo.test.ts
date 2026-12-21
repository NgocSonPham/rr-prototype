import { describe, expect, it } from "vitest"
import { PROJECT_COLORS, projectColor, projectInitials, projectLogoError } from "./project-logo"

describe("project logo", () => {
  it("uses the project's initials and the same color for the same project", () => {
    expect(projectInitials("Sunrise Bakery")).toBe("SB")
    expect(projectInitials("workoptional")).toBe("W")
    expect(projectInitials("  ")).toBe("P")
    expect(projectColor("WorkOptional")).toBe(projectColor("workoptional "))
    expect(PROJECT_COLORS).toContain(projectColor("Anything"))
  })

  it("takes an image of 2 MB or less", () => {
    expect(projectLogoError({ type: "image/png", size: 1000 })).toBeNull()
    expect(projectLogoError({ type: "image/svg+xml", size: 1000 })).toMatch(/PNG/)
    expect(projectLogoError({ type: "image/jpeg", size: 3 * 1024 * 1024 })).toMatch(/2 MB/)
  })
})
