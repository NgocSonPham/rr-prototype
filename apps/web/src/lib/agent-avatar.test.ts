import { describe, expect, it } from "vitest"
import { PROJECT_COLORS } from "./project-logo"
import { agentColor, agentFace, agentInitial, agentLook, avatarSource, inkOn } from "./agent-avatar"

const PNG = "data:image/png;base64,iVBORw0KGgo="

describe("agent avatar", () => {
  it("draws only uploaded images and http(s) addresses", () => {
    expect(avatarSource(PNG)).toBe(PNG)
    expect(avatarSource("https://cdn.example/coco.jpg")).toBe("https://cdn.example/coco.jpg")
    expect(avatarSource("data:text/plain;base64,cGxhaW4=")).toBeNull()
    expect(avatarSource("javascript:alert(1)")).toBeNull()
    expect(avatarSource("https://user:pass@cdn.example/a.png")).toBeNull()
    expect(avatarSource("  ")).toBeNull()
    expect(avatarSource(null)).toBeNull()
  })

  it("uses the first website with a picture and the first website's color", () => {
    expect(agentLook([{ avatarUrl: null, accent: "#2563EB" }, { avatarUrl: PNG, accent: "#C2410C" }]))
      .toEqual({ avatarUrl: PNG, accent: "#2563EB" })
    expect(agentLook([{ avatarUrl: "not a url", accent: "blue" }, { accent: "#123" }])).toEqual({ avatarUrl: null, accent: "#123" })
    expect(agentLook([])).toEqual({ avatarUrl: null, accent: null })
  })

  it("shows the picture when there is one, else the initial on the website color", () => {
    expect(agentFace({ id: "a1", name: "Coco", avatarUrl: PNG, accent: "#0F3D3E" }))
      .toEqual({ kind: "image", src: PNG, initial: "C", background: "#0F3D3E", ink: "#fff" })
    expect(agentFace({ id: "a1", name: "coco", accent: "#FDE68A" }))
      .toEqual({ kind: "initial", initial: "C", background: "#FDE68A", ink: "#000" })
  })

  it("gives an assistant with no website the same color from its id every time", () => {
    const face = agentFace({ id: "agent-1", name: "Moozie" })
    expect(face.kind).toBe("initial")
    expect(face.background).toBe(agentColor("agent-1"))
    expect(PROJECT_COLORS).toContain(face.background)
    expect(agentFace({ id: "agent-1", name: "Renamed" }).background).toBe(face.background)
    expect(agentFace({ name: "Moozie", accent: "not-a-color" }).background).toBe(agentColor("Moozie"))
  })

  it("takes the first letter, upper case, and A for a blank name", () => {
    expect(agentInitial("  émile")).toBe("É")
    expect(agentInitial("")).toBe("A")
    expect(inkOn("#fff")).toBe("#000")
    expect(inkOn("#14171F")).toBe("#fff")
  })
})
