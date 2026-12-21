import { expect, it, vi } from "vitest"
import { THREAD_BOOK2_ID } from "../mock/demo-assistant"
import { TREND_THREAD } from "../content-os/editorial"
import { assistantFiles } from "./client"
import { demoBlob } from "./demo-files"

vi.mock("../data/client",()=>({IS_MOCK:true}))

it("keeps uploads, links and edited versions scoped to the demo thread",async()=>{
  const scope={org:"demo",project:null,thread:THREAD_BOOK2_ID}
  const api = assistantFiles(scope,"")
  const {inputs,outputs} = await api.list()
  expect(inputs).toHaveLength(3)
  expect(outputs.filter(v=>v.message==="turn-book2-posts")).toHaveLength(3)
  expect(outputs.slice(0,2).map(v=>v.mime)).toEqual(["text/markdown","text/html"])
  expect((await api.link(inputs[2].revision)).url).toContain("logo-wave.png")
  const upload = await api.upload(new File(["my notes"],"notes.md"),"upload")
  const saved = await api.save(new File(["revision"],"plan.md"),"save","msg",outputs[0].revision)
  expect(saved.version).toBe(2)
  expect(await demoBlob((await api.link(saved.revision)).url)?.text()).toBe("revision")
  expect((await assistantFiles(scope,"").list()).versions).toHaveLength(outputs.length+5)
  await api.remove(upload.file)
  expect((await api.list()).inputs).toHaveLength(3)
  const trends = await assistantFiles({...scope,thread:TREND_THREAD},"").list()
  expect(trends.inputs).toHaveLength(3)
  expect(trends.outputs.map(v=>v.name)).toEqual([...outputs.slice(0,2).map(v=>v.name),"Top 5 AI & Transformation Trends Shortlist.md"])
  expect(trends.outputs.map(v=>v.message)).toEqual(["turn-trend-engine","turn-trend-engine","turn-trend-research"])
})
