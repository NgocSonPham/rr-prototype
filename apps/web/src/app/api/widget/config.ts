import { greetingRulesOf, readGreetingRules } from "../../../lib/widget-greeting-rules"
// The widget's public look, shared by the visitor config (route.ts) and the
// signed-in practice chat (preview/handler.ts), so both render the same chat.

import type { WidgetDb } from "../../../lib/widget-security/http"
import { greetingFor } from "../../../lib/website-agent/greeting"
import { panelStyleOf } from "../../../lib/widget-panel-style"

type Widget = { id: string; workspace_id: string; agent_id: string | null; name: string; greeting: string; accent: string; reactions_enabled: boolean }

export async function widgetLook(client: WidgetDb, widget: Widget) {
  const [{ data: ws }, agent, appearance, rules] = await Promise.all([
    client.from("workspaces").select("name").eq("id", widget.workspace_id).maybeSingle(),
    widget.agent_id
      ? client.from("website_agents").select("name, setup_locale")
        .eq("id", widget.agent_id).eq("workspace_id", widget.workspace_id).maybeSingle()
      : null,
    widget.agent_id
      ? client.from("chat_widgets").select("avatar_url, launcher_icon, launcher_label, suggested_questions, greeting_seconds, chat_links, panel_style")
        .eq("id", widget.id).eq("workspace_id", widget.workspace_id).eq("agent_id", widget.agent_id).maybeSingle()
      : null,
    readGreetingRules(client, widget),
  ])
  const look = appearance?.data
  const agentName = agent?.data?.name?.trim()
  const panel = panelStyleOf(look?.panel_style)
  return {
    hasAgent: !!agent?.data,
    look: {
      // The header names the assistant. The widget name is the website (often its domain).
      name: agentName || widget.name,
      ...(agentName ? { agentName } : {}),
      brand: ws?.name ?? "",
      // A greeting the owner never wrote names the assistant (lib/website-agent/greeting.ts).
      greeting: greetingFor(widget.greeting, agentName ?? "", agent?.data?.setup_locale),
      ...(rules && typeof rules === "object" && Object.keys(rules).length ? { greetingRules: greetingRulesOf(rules) } : {}),
      accent: widget.accent,
      ...(look?.avatar_url ? { avatarUrl: look.avatar_url } : {}),
      ...(look?.launcher_icon ? { launcherIcon: look.launcher_icon } : {}),
      ...(look ? { launcherLabel: look.launcher_label, suggestedQuestions: look.suggested_questions } : {}),
      // How long the greeting bubble stays; 0 (until closed) is the longest timer a browser allows, about 24 days.
      ...(look ? { proactiveDurationMs: look.greeting_seconds ? look.greeting_seconds * 1000 : 2147483647 } : {}),
      // Links on the site that open the chat; left out: the loader's defaults (#chat, #<assistant name>).
      ...(Array.isArray(look?.chat_links) ? { chatLinks: look.chat_links } : {}),
      ...(widget.agent_id && widget.reactions_enabled ? { reactionsEnabled: true } : {}),
      ...(panel ? { panelStyle: panel } : {}),
    },
  }
}
