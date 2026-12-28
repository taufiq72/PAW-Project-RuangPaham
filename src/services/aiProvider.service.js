const { getAiConfig } = require('../config/gemini');

/**
 * Membuat instance Error dengan properti HTTP status untuk pemetaan respons terkendali.
 *
 * @param {number} status - Kode status HTTP.
 * @param {string} message - Pesan error aman untuk client.
 * @returns {Error & { status: number }} Error dengan status HTTP.
 */
function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

/**
 * Membersihkan pagar markdown JSON (bila ada) lalu melakukan JSON.parse secara ketat.
 *
 * @param {string} rawText - Teks mentah keluaran model LLM.
 * @returns {Object} Objek JSON hasil parsing.
 */
function parseJsonObject(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) throw new Error('Empty JSON text');
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  return JSON.parse(cleaned);
}

/**
 * Memetakan status error HTTP dari provider AI ke status dan pesan aman aplikasi.
 *
 * @param {string} provider - Nama provider AI ('DeepSeek' atau 'Gemini').
 * @param {number} status - Kode status HTTP dari provider.
 * @returns {Error & { status: number }} Error terpetakan.
 */
function mapHttpError(provider, status) {
  if (status === 429) return failure(429, `Kuota ${provider} sedang penuh. Coba lagi nanti.`);
  if (status === 401 || status === 403) return failure(503, `${provider} menolak akses. Periksa API key di .env server.`);
  if (status === 404) return failure(503, `Model ${provider} tidak ditemukan. Periksa konfigurasi model di .env server.`);
  if (status === 400 || status === 413) return failure(502, `${provider} menolak permintaan. Coba pertanyaan atau materi yang lebih pendek.`);
  return failure(503, `Layanan ${provider} sedang tidak tersedia. Coba lagi nanti.`);
}

/**
 * Mengeksekusi HTTP request JSON dengan timeout terkendali dan pemetaan kegagalan jaringan.
 *
 * @param {string} url - URL endpoint provider AI.
 * @param {Object} init - Opsi request fetch.
 * @param {string} timeoutErrorMessage - Pesan error ketika koneksi gagal atau timeout.
 * @param {Function} fetchImpl - Implementasi fetch (default global fetch).
 * @returns {Promise<Response>} Objek Response dari provider.
 */
async function postWithTimeout(url, init, timeoutErrorMessage, fetchImpl) {
  try {
    return await fetchImpl(url, init);
  } catch (error) {
    if (error?.status) throw error;
    throw failure(503, timeoutErrorMessage);
  }
}

/**
 * Memanggil endpoint chat completions DeepSeek dan mengembalikan objek JSON terparsing.
 *
 * @param {Object} config - Konfigurasi AI aktif dari getAiConfig().
 * @param {{ system: string, user: string, maxTokens: number, timeoutErrorMessage: string, fetchImpl: Function }} params - Parameter permintaan.
 * @returns {Promise<Object>} Objek JSON hasil keluaran DeepSeek.
 */
async function callDeepSeek(config, { system, user, maxTokens, timeoutErrorMessage, fetchImpl }) {
  const response = await postWithTimeout(
    `${config.baseUrl}/chat/completions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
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
    },
    timeoutErrorMessage,
    fetchImpl
  );

  if (!response.ok) throw mapHttpError('DeepSeek', response.status);

  let payload;
  try { payload = await response.json(); } catch { throw failure(502, 'Respons JSON DeepSeek tidak valid.'); }

  const choice = payload?.choices?.[0];
  if (choice?.finish_reason && choice.finish_reason !== 'stop') {
    throw failure(502, 'Respons DeepSeek terpotong atau tidak lengkap.');
  }

  const content = choice?.message?.content;
  const text = Array.isArray(content)
    ? content.map(part => (typeof part === 'string' ? part : part?.text || '')).join('')
    : content;

  try { return parseJsonObject(text); } catch {
    throw failure(502, 'Respons DeepSeek kosong atau tidak valid. Silakan coba lagi.');
  }
}

/**
 * Memanggil endpoint generateContent Gemini dan mengembalikan objek JSON terparsing.
 *
 * @param {Object} config - Konfigurasi AI aktif dari getAiConfig().
 * @param {{ system: string, user: string, maxTokens: number, geminiSchema?: Object, timeoutErrorMessage: string, fetchImpl: Function }} params - Parameter permintaan.
 * @returns {Promise<Object>} Objek JSON hasil keluaran Gemini.
 */
async function callGemini(config, { system, user, maxTokens, geminiSchema, timeoutErrorMessage, fetchImpl }) {
  const response = await postWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey },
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
    },
    timeoutErrorMessage,
    fetchImpl
  );

  if (!response.ok) throw mapHttpError('Gemini', response.status);

  let payload;
  try { payload = await response.json(); } catch { throw failure(502, 'Respons JSON Gemini tidak valid.'); }

  const candidate = payload?.candidates?.[0];
  if (candidate?.finishReason !== 'STOP') {
    throw failure(502, 'Respons Gemini kosong atau tidak valid. Silakan coba lagi.');
  }

  const rawText = (candidate?.content?.parts || [])
    .filter(part => part && !part.thought)
    .map(part => part.text || '')
    .join('');

  try { return parseJsonObject(rawText); } catch {
    throw failure(502, 'Respons Gemini kosong atau tidak valid. Silakan coba lagi.');
  }
}

/**
 * Menghasilkan respons JSON terstruktur dari provider AI yang dikonfigurasi (DeepSeek atau Gemini).
 *
 * @param {{
 *   system: string,
 *   user: string,
 *   maxTokens: number,
 *   geminiSchema?: Object,
 *   missingKeyMessage: string,
 *   timeoutErrorMessage: string,
 *   fetchImpl?: Function
 * }} options - Parameter pemanggilan model AI.
 * @returns {Promise<Object>} Objek JSON hasil keluaran model AI.
 */
async function generateJson({ system, user, maxTokens, geminiSchema, missingKeyMessage, timeoutErrorMessage, fetchImpl = fetch }) {
  const config = getAiConfig();
  if (!config.apiKey) throw failure(503, missingKeyMessage);

  if (config.provider === 'deepseek') {
    return callDeepSeek(config, { system, user, maxTokens, timeoutErrorMessage, fetchImpl });
  }
  return callGemini(config, { system, user, maxTokens, geminiSchema, timeoutErrorMessage, fetchImpl });
}

module.exports = { generateJson, failure, parseJsonObject, mapHttpError };
