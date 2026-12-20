// Felles KI-kall: Groq først (gratis), Mistral som reserve hvis MISTRAL_API_KEY finnes. Samme rekkefølge som analytikeren.
const PREF = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b", "llama-3.3-70b-versatile"];

async function groqModels(key: string): Promise<string[]> {
  try {
    const r = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${key}` } });
    const js = await r.json();
    const have = new Set<string>((js.data ?? []).map((m: { id: string }) => m.id));
    const ok = PREF.filter((m) => have.has(m));
    return ok.length ? ok : PREF.slice(0, 2);
  } catch {
    return PREF.slice(0, 2);
  }
}

export type LlmResult = { text: string; model: string } | { error: string; status: number };

export async function chat(system: string, user: string, maxTokens = 1200): Promise<LlmResult> {
  const key = (process.env.GROQ_API_KEY ?? "").trim();
  const mkey = (process.env.MISTRAL_API_KEY ?? "").trim();
  if (!key && !mkey) return { error: "GROQ_API_KEY mangler i Vercel (Settings > Environment Variables).", status: 503 };
  const messages = [{ role: "system", content: system }, { role: "user", content: user }];
  if (key) {
    for (const model of await groqModels(key)) {
      const payload: Record<string, unknown> = { model, temperature: 0.3, max_completion_tokens: maxTokens, messages };
      if (model.startsWith("openai/gpt-oss")) payload.reasoning_effort = "low";
      try {
        const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        if (!r.ok) continue;
        const js = await r.json();
        const text = String(js.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
        if (text) return { text, model };
      } catch {
        continue;
      }
    }
  }
  if (mkey) {
    for (const model of ["mistral-large-latest", "mistral-medium-latest", "mistral-small-latest"]) {
      try {
        const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
          method: "POST", headers: { Authorization: `Bearer ${mkey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model, temperature: 0.3, max_tokens: maxTokens, messages }),
        });
        if (!r.ok) continue;
        const js = await r.json();
        const text = String(js.choices?.[0]?.message?.content ?? "").trim();
        if (text) return { text, model: `mistral/${model}` };
      } catch {
        continue;
      }
    }
  }
  return { error: "Fikk ikke svar fra KI-leverandørene. Prøv igjen om litt.", status: 502 };
}
