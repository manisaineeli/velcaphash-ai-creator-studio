import { ProviderError, sanitizeMessage } from '../lib/errors.js';
import { aiFetch } from './http.js';

function ratioSizeOpenAI(ratio, model) {
  const gpt = model.startsWith('gpt-image');
  const dalle3 = model.startsWith('dall-e-3');
  if (gpt) {
    if (ratio === '9:16' || ratio === '4:5') return '1024x1536';
    if (ratio === '1:1') return '1024x1024';
    return '1536x1024';
  }
  if (dalle3) {
    if (ratio === '9:16' || ratio === '4:5') return '1024x1792';
    if (ratio === '1:1') return '1024x1024';
    return '1792x1024';
  }
  return '1024x1024';
}

async function readProviderJson(response, providerName) {
  try {
    return await response.json();
  } catch {
    throw new ProviderError({
      provider: providerName,
      status: 502,
      code: 'invalid_provider_response',
      message: 'The image provider returned a response that was not valid JSON.',
    });
  }
}

function qualityOpenAI(quality, model) {
  if (model.startsWith('dall-e-3')) return quality === 'high' ? 'hd' : 'standard';
  if (model.startsWith('gpt-image')) return quality === 'draft' ? 'low' : quality;
  return undefined;
}

async function imageFromOpenAIResponse(data, providerName, model) {
  const item = data?.data?.[0];
  if (!item) {
    throw new ProviderError({
      provider: providerName,
      status: 502,
      code: 'empty_image_response',
      message: 'The image provider returned no image.',
    });
  }
  if (item.b64_json) {
    return { base64: item.b64_json, mimeType: 'image/png' };
  }
  if (item.url) {
    const response = await aiFetch(item.url, {
      method: 'GET',
      providerName,
      timeoutMs: 60000,
      retries: 1,
    });
    const arrayBuffer = await response.arrayBuffer();
    if (!arrayBuffer.byteLength) {
      throw new ProviderError({
        provider: providerName,
        status: 502,
        code: 'empty_image_response',
        message: 'The generated image download was empty.',
      });
    }
    return {
      base64: Buffer.from(arrayBuffer).toString('base64'),
      mimeType: response.headers.get('content-type')?.split(';')[0] || 'image/png',
    };
  }
  throw new ProviderError({
    provider: providerName,
    status: 502,
    code: 'empty_image_response',
    message: `The ${model} model returned no image data.`,
  });
}

function openaiImageProvider(config) {
  const { apiKey, baseUrl, imageModel } = config.ai.openai;
  const retries = Math.min(config.ai.maxRetries, 1);
  return {
    name: 'openai',
    model: imageModel,
    configured: Boolean(apiKey),
    // Only gpt-image models accept reference-image edits with the parameters
    // this studio sends. DALL·E 3 and the legacy DALL·E 2 edit API are not used
    // for references; the UI reports that the reference was not used.
    referenceSupport: imageModel.startsWith('gpt-image'),
    transparentSupport: imageModel.startsWith('gpt-image'),
    async generate({ prompt, ratio, quality = 'high', transparent = false, reference = null }) {
      if (!apiKey) throw new ProviderError({ provider: 'openai', code: 'missing_api_key', status: 503 });
      const size = ratioSizeOpenAI(ratio, imageModel);
      const openAiQuality = qualityOpenAI(quality, imageModel);
      const canTransparent = transparent && imageModel.startsWith('gpt-image');
      const canEdit = Boolean(reference) && imageModel.startsWith('gpt-image');

      let data;
      if (canEdit) {
        const form = new FormData();
        form.append('model', imageModel);
        form.append('prompt', prompt);
        form.append('n', '1');
        form.append('size', size);
        if (openAiQuality) form.append('quality', openAiQuality);
        if (canTransparent) {
          form.append('background', 'transparent');
          form.append('output_format', 'png');
        }
        form.append(
          'image',
          new Blob([reference.buffer], { type: reference.mime }),
          reference.name || 'reference.png',
        );
        const response = await aiFetch(`${baseUrl}/images/edits`, {
          headers: { authorization: `Bearer ${apiKey}` },
          body: form,
          providerName: 'OpenAI',
          timeoutMs: config.ai.imageTimeoutMs,
          retries,
        });
        data = await readProviderJson(response, 'OpenAI');
      } else {
        const body = {
          model: imageModel,
          prompt,
          n: 1,
          size,
          ...(openAiQuality ? { quality: openAiQuality } : {}),
          ...(canTransparent
            ? { background: 'transparent', output_format: 'png' }
            : {}),
        };
        const response = await aiFetch(`${baseUrl}/images/generations`, {
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
          providerName: 'OpenAI',
          timeoutMs: config.ai.imageTimeoutMs,
          retries,
        });
        data = await readProviderJson(response, 'OpenAI');
      }

      const image = await imageFromOpenAIResponse(data, 'OpenAI', imageModel);
      return {
        ...image,
        provider: 'openai',
        model: imageModel,
        referenceUsed: canEdit,
        transparent: canTransparent,
        notes: [
          reference && !canEdit
            ? 'This OpenAI image model does not accept reference images; the reference was not used.'
            : '',
          transparent && !canTransparent
            ? 'This OpenAI image model does not support transparent backgrounds.'
            : '',
        ].filter(Boolean),
      };
    },
  };
}

function geminiImageProvider(config) {
  const { apiKey, baseUrl, imageModel } = config.ai.gemini;
  return {
    name: 'gemini',
    model: imageModel,
    configured: Boolean(apiKey),
    referenceSupport: true,
    transparentSupport: false,
    async generate({ prompt, reference = null, transparent = false }) {
      if (!apiKey) throw new ProviderError({ provider: 'gemini', code: 'missing_api_key', status: 503 });
      const parts = [{ text: prompt }];
      if (reference) {
        parts.push({
          inlineData: {
            mimeType: reference.mime,
            data: reference.buffer.toString('base64'),
          },
        });
      }
      const response = await aiFetch(
        `${baseUrl}/models/${encodeURIComponent(imageModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
          }),
          providerName: 'Gemini',
          timeoutMs: config.ai.imageTimeoutMs,
          retries: Math.min(config.ai.maxRetries, 1),
        },
      );
      const data = await readProviderJson(response, 'Gemini');
      const candidateParts = data?.candidates?.[0]?.content?.parts || [];
      const imagePart = candidateParts.find((part) => part?.inlineData?.data || part?.inline_data?.data);
      if (!imagePart) {
        const text = sanitizeMessage(
          candidateParts.map((part) => part?.text || '').join(' ').trim(),
        );
        throw new ProviderError({
          provider: 'gemini',
          status: 502,
          code: 'empty_image_response',
          message: text
            ? `Gemini returned text instead of an image: ${text}`
            : 'Gemini returned no image. Check that the configured GEMINI_IMAGE_MODEL supports image output.',
        });
      }
      const inline = imagePart.inlineData || imagePart.inline_data;
      return {
        base64: inline.data,
        mimeType: inline.mimeType || inline.mime_type || 'image/png',
        provider: 'gemini',
        model: imageModel,
        referenceUsed: Boolean(reference),
        transparent: false,
        notes: [
          transparent ? 'Gemini image generation does not reliably support transparent backgrounds.' : '',
          'Gemini output may not exactly match the requested aspect ratio; the studio centre-crops it on download.',
        ].filter(Boolean),
      };
    },
  };
}

const STABILITY_RATIOS = new Set(['1:1', '16:9', '21:9', '2:3', '3:2', '4:5', '5:4', '9:16', '9:21']);
function stabilityRatio(ratio) {
  if (STABILITY_RATIOS.has(ratio)) return ratio;
  if (ratio === '2.63:1') return '21:9';
  return '1:1';
}

function stabilityImageProvider(config) {
  const { apiKey, endpoint, defaultAspectRatio } = config.ai.stability;
  return {
    name: 'stability',
    model: 'stable-image-core',
    configured: Boolean(apiKey),
    referenceSupport: false,
    transparentSupport: false,
    async generate({ prompt, ratio, transparent = false, reference = null }) {
      if (!apiKey) throw new ProviderError({ provider: 'stability', code: 'missing_api_key', status: 503 });
      const form = new FormData();
      form.append('prompt', prompt);
      form.append('aspect_ratio', stabilityRatio(ratio || defaultAspectRatio));
      form.append('output_format', 'png');
      const response = await aiFetch(endpoint, {
        headers: {
          authorization: `Bearer ${apiKey}`,
          accept: 'image/*',
        },
        body: form,
        providerName: 'Stability AI',
        timeoutMs: config.ai.imageTimeoutMs,
        retries: Math.min(config.ai.maxRetries, 1),
      });
      const arrayBuffer = await response.arrayBuffer();
      if (!arrayBuffer.byteLength) {
        throw new ProviderError({
          provider: 'stability',
          status: 502,
          code: 'empty_image_response',
          message: 'Stability returned an empty image.',
        });
      }
      return {
        base64: Buffer.from(arrayBuffer).toString('base64'),
        mimeType: response.headers.get('content-type')?.split(';')[0] || 'image/png',
        provider: 'stability',
        model: 'stable-image-core',
        referenceUsed: false,
        transparent: false,
        notes: [
          reference ? 'Stability Core does not use the reference image; it was not sent.' : '',
          transparent ? 'Stability Core does not support transparent backgrounds.' : '',
          ratio === '2.63:1' ? 'Stability generated 21:9; the studio centre-crops it to 2.63:1 on download.' : '',
        ].filter(Boolean),
      };
    },
  };
}

export function buildImageProviders(config) {
  return [openaiImageProvider(config), geminiImageProvider(config), stabilityImageProvider(config)];
}
