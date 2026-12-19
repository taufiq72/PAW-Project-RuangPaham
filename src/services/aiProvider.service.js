const { getAiConfig } = require('../config/gemini');

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

function parseJsonObject(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) throw new Error('Empty JSON text');
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  return JSON.parse(cleaned);
}

function mapHttpError(provider, status) {
  if (status === 429) {
    return failure(429, `Kuota ${provider} sedang penuh. Coba lagi nanti.`);
  }
  if (status === 401 || status === 403) {
    return failure(503, `${provider} menolak akses. Periksa API key di .env server.`);
  }
  if (status === 404) {
    return failure(503, `Model ${provider} tidak ditemukan. Periksa konfigurasi model di .env server.`);
  }
  if (status === 400 || status === 413) {
    return failure(502, `${provider} menolak permintaan. Coba pertanyaan atau materi yang lebih pendek.`);
  }
  return failure(503, `Layanan ${provider} sedang tidak tersedia. Coba lagi nanti.`);
}

async function generateJson({ system, user, maxTokens, geminiSchema, missingKeyMessage, timeoutErrorMessage, fetchImpl = fetch }) {
  const config = getAiConfig();
  if (!config.apiKey) {
    throw failure(503, missingKeyMessage);
  }

  if (config.provider === 'deepseek') {
    let response;
    try {
      response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`
        },
        signal: AbortSignal.timeout(config.timeoutMs),
        body: JSON.stringify({
          model: config.model,
          temperature: 0.1,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user }
          ]
        })
      });
    } catch (error) {
      if (error?.status) throw error;
      throw failure(503, timeoutErrorMessage);
    }

    if (!response.ok) {
      throw mapHttpError('DeepSeek', response.status);
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw failure(502, 'Respons JSON DeepSeek tidak valid.');
    }

    const choice = payload?.choices?.[0];
    const finishReason = choice?.finish_reason;
    if (finishReason && finishReason !== 'stop') {
      throw failure(502, 'Respons DeepSeek terpotong atau tidak lengkap.');
    }

    const content = choice?.message?.content;
    const text = Array.isArray(content)
      ? content.map(part => (typeof part === 'string' ? part : part?.text || '')).join('')
      : content;

    try {
      return parseJsonObject(text);
    } catch {
      throw failure(502, 'Respons DeepSeek kosong atau tidak valid. Silakan coba lagi.');
    }
  }

  let response;
  try {
    response = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.apiKey
        },
        signal: AbortSignal.timeout(config.timeoutMs),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: {
            maxOutputTokens: maxTokens,
            responseMimeType: 'application/json',
            ...(geminiSchema ? { responseJsonSchema: geminiSchema } : {})
          }
        })
      }
    );
  } catch (error) {
    if (error?.status) throw error;
    throw failure(503, timeoutErrorMessage);
  }

  if (!response.ok) {
    throw mapHttpError('Gemini', response.status);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw failure(502, 'Respons JSON Gemini tidak valid.');
  }

  const candidate = payload?.candidates?.[0];
  if (candidate?.finishReason !== 'STOP') {
    throw failure(502, 'Respons Gemini kosong atau tidak valid. Silakan coba lagi.');
  }

  const rawText = (candidate?.content?.parts || [])
    .filter(part => part && !part.thought)
    .map(part => part.text || '')
    .join('');

  try {
    return parseJsonObject(rawText);
  } catch {
    throw failure(502, 'Respons Gemini kosong atau tidak valid. Silakan coba lagi.');
  }
}

module.exports = { generateJson, failure };
