"use client"

import { OpeningWorkspace } from "../../../components/loading-overlay";
import { afterLogin } from "@/lib/entry-path"
import * as React from "react"
import { useRouter } from "next/navigation"
import { AlertTriangleIcon } from "lucide-react"
import { getClient } from "@/lib/data/client"
import { callbackProblem, missingVerifierProblem, parseCallback, type CallbackProblem } from "@/lib/auth-rules"
import { AuthCard, PrimaryButton, StatusIcon } from "@/components/auth/auth-ui"

// Where Google, Facebook and every email link come back to (PKCE).
// supabase-js exchanges the one-time ?code= for a session as soon as the client
// starts (detectSessionInUrl) using the verifier this browser kept; this page
// waits for that, wipes the code and any error from the address bar, then
// goes on to ?next= (internal paths only).
export default function AuthCallbackPage() {
  const router = useRouter()
  const [problem, setProblem] = React.useState<CallbackProblem | null>(null)

  React.useEffect(() => {
    let cancelled = false
    const params = parseCallback(window.location.href)
    const linking = params.next === "/#account"
    const clean = () => window.history.replaceState(null, "", "/auth/callback")

    async function finish() {
      if (params.error || params.errorCode) {
        clean()
        return setProblem(callbackProblem(params, linking))
      }
      const client = getClient()
      if (!client) {
        clean()
        return setProblem(callbackProblem({ error: null, errorCode: null, errorDescription: null }, linking))
      }
      const init = await client.auth.initialize()
      const { data } = await client.auth.getSession()
      clean()
      if (cancelled) return
      if (init.error) {
        const name = (init.error as { name?: string }).name
        if (name === "AuthPKCECodeVerifierMissingError" || init.error.code === "bad_code_verifier") return setProblem(missingVerifierProblem())
        return setProblem(callbackProblem({ error: "server_error", errorCode: init.error.code ?? null, errorDescription: init.error.message }, linking))
      }
      if (!data.session) {
        // A code with no verifier here: the link was opened in another browser.
        return setProblem(params.code ? missingVerifierProblem() : callbackProblem({ error: null, errorCode: null, errorDescription: null }, linking))
      }
      // Facebook can sign someone in without an email address: ask for one first.
      if (!data.session.user.email && !data.session.user.new_email) {
        router.replace(params.next === "/" ? "/add-email" : `/add-email?next=${encodeURIComponent(params.next)}`)
        return
      }
      router.replace(afterLogin(params.next))
    }
    void finish()
    return () => {
      cancelled = true
    }
  }, [router])

  if (problem)
    return (
      <AuthCard icon={<StatusIcon tone="red"><AlertTriangleIcon /></StatusIcon>} title={problem.title} description={problem.body}>
        <PrimaryButton type="button" onClick={() => router.replace(problem.action.href)}>{problem.action.label}</PrimaryButton>
      </AuthCard>
    )

  return <OpeningWorkspace />;
}
