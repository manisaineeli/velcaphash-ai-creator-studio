import { ProviderError } from '../lib/errors.js';
import { aiFetchJson } from './http.js';

function joinTextParts(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part?.type === 'text') return part.text || '';
        return '';
      })
      .join('\n');
  }
  return '';
}

function openaiTextProvider(config) {
  const { apiKey, baseUrl, textModel } = config.ai.openai;
  return {
    name: 'openai',
    model: textModel,
    vision: true,
    configured: Boolean(apiKey),
    async complete({ system, user, images = [], json = false, maxTokens = 3500, temperature = 0.75 }) {
      if (!apiKey) throw new ProviderError({ provider: 'openai', code: 'missing_api_key', status: 503 });
      const userContent = images.length
        ? [
            { type: 'text', text: user },
            ...images.map((image) => ({
              type: 'image_url',
              image_url: { url: `data:${image.mime};base64,${image.base64}` },
            })),
          ]
        : user;

      const makeBody = (withJsonMode) => ({
        model: textModel,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userContent },
        ],
        temperature,
        max_tokens: maxTokens,
        ...(withJsonMode && json ? { response_format: { type: 'json_object' } } : {}),
      });

      const request = async (withJsonMode) =>
        aiFetchJson(`${baseUrl}/chat/completions`, {
          headers: { authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(makeBody(withJsonMode)),
          providerName: 'OpenAI',
          timeoutMs: config.ai.timeoutMs,
          retries: config.ai.maxRetries,
        });

      let data;
      try {
        data = await request(true);
      } catch (error) {
        // Some OpenAI-compatible gateways reject response_format. Retry once
        // without JSON mode; the prompt still demands JSON.
        if (json && error?.status === 400 && /response_format|json.?mode/i.test(error.message || '')) {
          data = await request(false);
        } else {
          throw error;
        }
      }

      const choice = data?.choices?.[0];
      const content = joinTextParts(choice?.message?.content);
      if (!content.trim()) {
        throw new ProviderError({
          provider: 'openai',
          status: 502,
          code: 'empty_provider_response',
          message: 'The model returned an empty response. Try again.',
        });
      }
      if (choice?.finish_reason === 'length') {
        throw new ProviderError({
          provider: 'openai',
          status: 502,
          code: 'response_truncated',
          message: 'The model response was cut off. Try a shorter prompt or fewer items.',
        });
      }
      return content;
    },
  };
}

function anthropicTextProvider(config) {
  const { apiKey, baseUrl, model, version } = config.ai.anthropic;
  return {
    name: 'anthropic',
    model,
    vision: true,
    configured: Boolean(apiKey),
    async complete({ system, user, images = [], json = false, maxTokens = 3500, temperature = 0.75 }) {
      if (!apiKey) throw new ProviderError({ provider: 'anthropic', code: 'missing_api_key', status: 503 });
      const content = [
        { type: 'text', text: user },
        ...images.map((image) => ({
          type: 'image',
          source: { type: 'base64', media_type: image.mime, data: image.base64 },
        })),
      ];

      const data = await aiFetchJson(`${baseUrl}/v1/messages`, {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': version,
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature,
          system: json ? `${system}\nReturn only valid JSON. No markdown fences.` : system,
          messages: [{ role: 'user', content }],
        }),
        providerName: 'Anthropic',
        timeoutMs: config.ai.timeoutMs,
        retries: config.ai.maxRetries,
      });

      const text = (Array.isArray(data?.content) ? data.content : [])
        .filter((part) => part?.type === 'text')
        .map((part) => part.text || '')
        .join('\n');
      if (!text.trim()) {
        throw new ProviderError({
          provider: 'anthropic',
          status: 502,
          code: 'empty_provider_response',
          message: 'Claude returned an empty response. Try again.',
        });
      }
      if (data?.stop_reason === 'max_tokens') {
        throw new ProviderError({
          provider: 'anthropic',
          status: 502,
          code: 'response_truncated',
          message: 'The Claude response was cut off. Try a shorter prompt or fewer items.',
        });
      }
      return text;
    },
  };
}

function geminiTextProvider(config) {
  const { apiKey, baseUrl, textModel } = config.ai.gemini;
  return {
    name: 'gemini',
    model: textModel,
    vision: true,
    configured: Boolean(apiKey),
    async complete({ system, user, images = [], json = false, maxTokens = 3500, temperature = 0.75 }) {
      if (!apiKey) throw new ProviderError({ provider: 'gemini', code: 'missing_api_key', status: 503 });
      const parts = [
        { text: user },
        ...images.map((image) => ({
          inlineData: { mimeType: image.mime, data: image.base64 },
        })),
      ];
      const data = await aiFetchJson(
        `${baseUrl}/models/${encodeURIComponent(textModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: json ? `${system}\nReturn only valid JSON. No markdown fences.` : system }],
            },
            contents: [{ role: 'user', parts }],
            generationConfig: {
              temperature,
              maxOutputTokens: maxTokens,
              ...(json ? { responseMimeType: 'application/json' } : {}),
            },
          }),
          providerName: 'Gemini',
          timeoutMs: config.ai.timeoutMs,
          retries: config.ai.maxRetries,
        },
      );

      if (data?.promptFeedback?.blockReason) {
        throw new ProviderError({
          provider: 'gemini',
          status: 400,
          code: 'content_blocked',
          message: `Gemini blocked the request (${data.promptFeedback.blockReason}). Try a different brief.`,
        });
      }

      const candidate = data?.candidates?.[0];
      const text = (candidate?.content?.parts || [])
        .map((part) => part?.text || '')
        .join('\n');
      if (!text.trim()) {
        throw new ProviderError({
          provider: 'gemini',
          status: 502,
          code: 'empty_provider_response',
          message: 'Gemini returned an empty response. Try again.',
        });
      }
      if (candidate?.finishReason === 'MAX_TOKENS') {
        throw new ProviderError({
          provider: 'gemini',
          status: 502,
          code: 'response_truncated',
          message: 'The Gemini response was cut off. Try a shorter prompt or fewer items.',
        });
      }
      return text;
    },
  };
}

export function buildTextProviders(config) {
  return [
    openaiTextProvider(config),
    anthropicTextProvider(config),
    geminiTextProvider(config),
  ];
}
