import { AppError } from './errors.js';
import { LANGUAGES, PLATFORMS } from '../../shared/catalog.js';

export { LANGUAGES, PLATFORMS };

const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const IMAGE_MAGIC = {
  'image/png': (buffer) =>
    buffer.length > 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47,
  'image/jpeg': (buffer) => buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8,
  'image/webp': (buffer) =>
    buffer.length > 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP',
};

export function readString(value, name, options = {}) {
  const { required = false, max = 4000, min = 0, fallback = '' } = options;
  if (value === undefined || value === null) {
    if (required) throw new AppError(400, 'validation_error', `${name} is required.`);
    return fallback;
  }
  if (typeof value !== 'string') {
    throw new AppError(400, 'validation_error', `${name} must be text.`);
  }
  const text = value.trim();
  if (required && !text) {
    throw new AppError(400, 'validation_error', `${name} is required.`);
  }
  if (text.length < min) {
    throw new AppError(400, 'validation_error', `${name} must be at least ${min} characters.`);
  }
  if (text.length > max) {
    throw new AppError(400, 'validation_error', `${name} must be ${max.toLocaleString()} characters or fewer.`);
  }
  return text;
}

export function readInteger(value, name, options = {}) {
  const { min = 1, max = 20, fallback = min } = options;
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) {
    throw new AppError(400, 'validation_error', `${name} must be a number.`);
  }
  if (number < min || number > max) {
    throw new AppError(400, 'validation_error', `${name} must be between ${min} and ${max}.`);
  }
  return number;
}

export function readLanguage(value) {
  const text = readString(value, 'language', { max: 30, fallback: 'English' });
  if (!LANGUAGES.includes(text)) {
    throw new AppError(
      400,
      'validation_error',
      `language must be one of: ${LANGUAGES.join(', ')}.`,
    );
  }
  return text;
}

export function readPlatform(value, fallback = 'YouTube') {
  const text = readString(value, 'platform', { max: 40, fallback });
  if (!PLATFORMS.includes(text)) {
    throw new AppError(400, 'validation_error', `platform must be one of: ${PLATFORMS.join(', ')}.`);
  }
  return text;
}

export function readBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

export function sniffImageMime(buffer) {
  for (const [mime, check] of Object.entries(IMAGE_MAGIC)) {
    if (check(buffer)) return mime;
  }
  return null;
}

export function validateImageFile(file, { maxBytes = 10 * 1024 * 1024, label = 'reference image' } = {}) {
  if (!file || !file.buffer) {
    throw new AppError(400, 'validation_error', `${label} is missing.`);
  }
  if (file.size > maxBytes) {
    throw new AppError(
      413,
      'file_too_large',
      `${label} must be ${Math.round(maxBytes / 1024 / 1024)}MB or smaller.`,
    );
  }
  if (!IMAGE_MIME_TYPES.has(file.mimetype)) {
    throw new AppError(415, 'unsupported_file_type', `${label} must be PNG, JPEG or WebP.`);
  }
  const valid = IMAGE_MAGIC[file.mimetype]?.(file.buffer);
  if (!valid) {
    throw new AppError(415, 'invalid_image_data', `${label} does not contain valid image data.`);
  }
  return file;
}

export function decodeFrame(frame, index, { maxBytes = 3 * 1024 * 1024 } = {}) {
  const label = `frames[${index}]`;
  if (!frame || typeof frame !== 'object') {
    throw new AppError(400, 'validation_error', `${label} is invalid.`);
  }
  const mime = readString(frame.mime, `${label}.mime`, { required: true, max: 30 });
  if (!IMAGE_MIME_TYPES.has(mime)) {
    throw new AppError(415, 'unsupported_file_type', `${label} must be PNG, JPEG or WebP.`);
  }
  const data = readString(frame.data, `${label}.data`, { required: true, max: 8 * 1024 * 1024 });
  const base64 = data.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  let buffer;
  try {
    buffer = Buffer.from(base64, 'base64');
  } catch {
    throw new AppError(400, 'invalid_image_data', `${label} is not valid base64 image data.`);
  }
  if (!buffer.length) {
    throw new AppError(400, 'invalid_image_data', `${label} is empty.`);
  }
  if (buffer.length > maxBytes) {
    throw new AppError(
      413,
      'frame_too_large',
      `${label} must be ${Math.round(maxBytes / 1024 / 1024)}MB or smaller.`,
    );
  }
  if (!IMAGE_MAGIC[mime]?.(buffer)) {
    throw new AppError(415, 'invalid_image_data', `${label} does not contain valid image data.`);
  }
  return {
    mime,
    base64: buffer.toString('base64'),
    atSeconds: Number.isFinite(Number(frame.atSeconds)) ? Number(frame.atSeconds) : null,
  };
}

export function readFrames(frames, { maxFrames = 6, maxBytes = 3 * 1024 * 1024 } = {}) {
  if (frames === undefined || frames === null || frames === '') return [];
  if (!Array.isArray(frames)) {
    throw new AppError(400, 'validation_error', 'frames must be an array.');
  }
  if (frames.length > maxFrames) {
    throw new AppError(400, 'validation_error', `frames must contain at most ${maxFrames} images.`);
  }
  return frames.map((frame, index) => decodeFrame(frame, index, { maxBytes }));
}
