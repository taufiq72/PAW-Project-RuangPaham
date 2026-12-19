// Server-only AI configuration. Never expose this object through an API.
function getAiConfig() {
  const provider = (process.env.AI_PROVIDER || (process.env.DEEPSEEK_API_KEY ? 'deepseek' : 'gemini'))
    .trim()
    .toLowerCase();

  if (provider === 'deepseek') {
    return {
      provider: 'deepseek',
      apiKey: process.env.DEEPSEEK_API_KEY?.trim(),
      model: process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat',
      baseUrl: (process.env.DEEPSEEK_BASE_URL?.trim() || 'https://api.deepseek.com').replace(/\/+$/, ''),
      timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 30000
    };
  }

  return {
    provider: 'gemini',
    apiKey: process.env.GEMINI_API_KEY?.trim(),
    model: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
    timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 20000
  };
}

exports.getAiConfig = getAiConfig;
exports.getGeminiConfig = getAiConfig;
