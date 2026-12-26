// api/chat.js (Gemini version for Clarity and Replo)
// The key lives only in Vercel: Settings > Environment Variables > GEMINI_API_KEY

const MODEL = "gemini-3.5-flash-lite";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // Block calls coming from other websites (not a full defence)
  const origin = req.headers.origin;
  if (origin && origin.replace(/^https?:\/\//, "") !== req.headers.host) {
    return res.status(403).json({ error: { message: "Not allowed" } });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: { message: "Server is missing its API key" } });
  }

  const { system, messages } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: { message: "No message sent" } });
  }
  if (JSON.stringify({ system, messages }).length > 40000) {
    return res.status(413).json({ error: { message: "That conversation is too long. Please start a new one." } });
  }

  // Your app sends Claude-style messages, so convert them to Gemini's format
  const toText = (content) =>
    typeof content === "string"
      ? content
      : (content || []).map((block) => block.text || "").join("\n");

  const body = {
    contents: messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: toText(m.content) }],
    })),
    generationConfig: { maxOutputTokens: 4096 },
  };
  if (system) body.systemInstruction = { parts: [{ text: toText(system) }] };

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body),
      }
    );
    const data = await response.json();

    if (!response.ok) {
      console.error("Gemini error:", response.status, data.error?.message);
      const message =
        response.status === 429
          ? "The AI is busy or today's limit is used up. Please try again later."
          : data.error?.message || "The AI request failed.";
      return res.status(response.status).json({ error: { message } });
    }

    const text = (data.candidates?.[0]?.content?.parts || [])
      .filter((part) => !part.thought)
      .map((part) => part.text || "")
      .join("");

    if (!text) {
      return res.status(502).json({ error: { message: "No answer came back. Please try again." } });
    }

    // Reply in the shape your app already reads
    return res.status(200).json({ content: [{ type: "text", text }] });
  } catch (error) {
    console.error("Chat error:", error);
    return res.status(500).json({ error: { message: "Something went wrong. Please try again." } });
  }
}

