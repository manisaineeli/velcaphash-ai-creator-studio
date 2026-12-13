import { AppError } from '../lib/errors.js';
import { buildTextProviders } from './text.js';
import { buildImageProviders } from './image.js';
import { parseLooseJson } from './json.js';

function selectProvider(providers, requested) {
  if (requested && requested !== 'auto') {
    return providers.find((provider) => provider.name === requested) || null;
  }
  return providers[0] || null;
}

function providerStatus(selected, all, requested, kind) {
  return {
    configured: Boolean(selected),
    name: selected?.name || null,
    model: selected?.model || null,
    requested: requested || 'auto',
    available: all.map((provider) => provider.name),
    referenceImages: Boolean(selected?.referenceSupport),
    transparentBackgrounds: Boolean(selected?.transparentSupport),
    vision: Boolean(selected?.vision),
    note: selected
      ? null
      : `No ${kind} provider is configured${
          requested && requested !== 'auto' ? ` for "${requested}"` : ''
        }. Add the matching API key to the server environment.`,
  };
}

export function createProviders(config) {
  const textProviders = buildTextProviders(config).filter((provider) => provider.configured);
  const imageProviders = buildImageProviders(config).filter((provider) => provider.configured);
  const text = selectProvider(textProviders, config.ai.textProvider);
  const image = selectProvider(imageProviders, config.ai.imageProvider);

  return {
    text,
    image,
    status() {
      return {
        text: providerStatus(text, textProviders, config.ai.textProvider, 'text'),
        image: providerStatus(image, imageProviders, config.ai.imageProvider, 'image'),
      };
    },

    requireText() {
      if (!text) {
        throw new AppError(
          503,
          'ai_not_configured',
          'AI text generation is not configured. The site owner must add a text provider API key (for example OPENAI_API_KEY) to the server environment.',
        );
      }
      return text;
    },

    requireImage() {
      if (!image) {
        throw new AppError(
          503,
          'ai_not_configured',
          'AI image generation is not configured. The site owner must add an image provider API key (for example OPENAI_API_KEY or STABILITY_API_KEY) to the server environment.',
        );
      }
      return image;
    },

    async generateJson({ task, system, user, images = [], maxTokens = 3500, temperature = 0.75 }) {
      const provider = this.requireText();
      const taggedSystem = `${system}\n\nTASK: ${task}. Respond with a single valid JSON object only. No markdown, no commentary.`;
      let raw = await provider.complete({
        system: taggedSystem,
        user,
        images,
        json: true,
        maxTokens,
        temperature,
      });
      let parsed = parseLooseJson(raw);
      if (!parsed) {
        raw = await provider.complete({
          system: taggedSystem,
          user: `${user}\n\nYour previous reply was not valid JSON. Return ONLY the JSON object now, with no explanation or fences.`,
          images,
          json: true,
          maxTokens,
          temperature: 0.3,
        });
        parsed = parseLooseJson(raw);
      }
      if (!parsed || typeof parsed !== 'object') {
        throw new AppError(
          502,
          'invalid_ai_response',
          `${provider.name} returned a response that could not be parsed. Please regenerate.`,
          { retryable: true },
        );
      }
      return parsed;
    },
  };
}
