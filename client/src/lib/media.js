export const MAX_VIDEO_MB = 100;
export const MAX_IMAGE_MB = 10;
export const VIDEO_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'video/ogg',
];
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '0:00';
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function validateVideoFile(file) {
  if (!file) return 'Choose a video first.';
  const extensionOk = /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name || '');
  if (!VIDEO_TYPES.includes(file.type) && !extensionOk) {
    return 'Use an MP4, WebM, MOV or M4V video.';
  }
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
    return `Video must be ${MAX_VIDEO_MB}MB or smaller. Only sampled frames are sent to the server.`;
  }
  return null;
}

export function validateImageFile(file) {
  if (!file) return 'Choose an image first.';
  if (!IMAGE_TYPES.includes(file.type)) return 'Use a PNG, JPEG or WebP image.';
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
    return `Image must be ${MAX_IMAGE_MB}MB or smaller.`;
  }
  return null;
}

export function dataUrlToBase64(dataUrl) {
  const index = String(dataUrl).indexOf(',');
  return index === -1 ? '' : String(dataUrl).slice(index + 1);
}

export function dataUrlToFile(dataUrl, filename = 'reference.jpg') {
  const [header, base64] = String(dataUrl).split(',');
  const mime = /data:([^;]+)/.exec(header || '')?.[1] || 'image/jpeg';
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new File([bytes], filename, { type: mime });
}

function waitForEvent(target, event, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    let timer;
    const cleanup = () => {
      clearTimeout(timer);
      target.removeEventListener(event, onEvent);
      target.removeEventListener('error', onError);
    };
    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error(`${label} could not be decoded by this browser.`));
    };
    timer = setTimeout(() => {
      cleanup();
      reject(new Error(`${label} timed out while loading.`));
    }, timeoutMs);
    target.addEventListener(event, onEvent, { once: true });
    target.addEventListener('error', onError, { once: true });
  });
}

function seekVideo(video, time) {
  return new Promise((resolve, reject) => {
    let timer;
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('The video failed while sampling frames.'));
    };
    timer = setTimeout(() => {
      cleanup();
      reject(new Error('Seeking the video timed out.'));
    }, 12000);
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    try {
      video.currentTime = Math.max(0, Math.min(time, Math.max(0, video.duration - 0.05)));
    } catch {
      cleanup();
      reject(new Error('This browser cannot seek in this video.'));
    }
  });
}

async function openVideo(file) {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.src = url;
  try {
    await waitForEvent(video, 'loadedmetadata', 20000, 'This video');
    if (!Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error('The video duration could not be read.');
    }
    return { video, url };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

export async function extractVideoFrames(
  file,
  { count = 4, maxWidth = 960, quality = 0.72, fractions } = {},
) {
  const { video, url } = await openVideo(file);
  const points =
    fractions ||
    (count <= 1
      ? [0.3]
      : Array.from({ length: count }, (_, index) => 0.12 + (0.7 * index) / (count - 1)));
  const frames = [];
  try {
    for (const fraction of points) {
      const atSeconds = Math.min(
        Math.max(video.duration * fraction, 0.05),
        Math.max(video.duration - 0.06, 0.05),
      );
      await seekVideo(video, atSeconds);
      const scale = Math.min(1, maxWidth / Math.max(video.videoWidth || 1, 1));
      const width = Math.max(1, Math.round((video.videoWidth || 1280) * scale));
      const height = Math.max(1, Math.round((video.videoHeight || 720) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas is unavailable in this browser.');
      context.drawImage(video, 0, 0, width, height);
      frames.push({
        dataUrl: canvas.toDataURL('image/jpeg', quality),
        mime: 'image/jpeg',
        atSeconds: Math.round(atSeconds * 10) / 10,
        width,
        height,
      });
    }
    return {
      frames,
      meta: {
        name: file.name,
        size: file.size,
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
      },
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The generated image could not be loaded.'));
    image.src = src;
  });
}

export async function cropImageToRatio(
  source,
  { ratio, targetWidth, targetHeight, format = 'png', quality = 0.92 } = {},
) {
  const image = await loadImage(source);
  let aspect = targetWidth / targetHeight;
  if (!Number.isFinite(aspect) || aspect <= 0) {
    const [w, h] = String(ratio || '1:1').split(':').map(Number);
    aspect = w && h ? w / h : 1;
  }
  const sourceAspect = image.naturalWidth / image.naturalHeight;
  let sx = 0;
  let sy = 0;
  let sw = image.naturalWidth;
  let sh = image.naturalHeight;
  if (sourceAspect > aspect) {
    sw = Math.round(image.naturalHeight * aspect);
    sx = Math.round((image.naturalWidth - sw) / 2);
  } else if (sourceAspect < aspect) {
    sh = Math.round(image.naturalWidth / aspect);
    sy = Math.round((image.naturalHeight - sh) / 2);
  }
  const width = Math.max(1, Math.round(targetWidth || 1080));
  const height = Math.max(1, Math.round(targetHeight || width / aspect));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable in this browser.');
  if (format === 'jpeg') {
    context.fillStyle = '#061a08';
    context.fillRect(0, 0, width, height);
  }
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('The image could not be prepared for download.'));
      },
      mime,
      quality,
    );
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function safeFileName(value, fallback = 'velcaphash-image') {
  const cleaned = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0C00-\u0C7F\u0900-\u097F]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
  return cleaned || fallback;
}

export async function downloadGeneratedImage(result, format = 'png') {
  if (!result?.image) throw new Error('There is no generated image to download.');
  const source = `data:${result.mimeType || 'image/png'};base64,${result.image}`;
  const target = result.targetSize || { width: 1080, height: 1080 };
  const blob = await cropImageToRatio(source, {
    ratio: result.ratio,
    targetWidth: target.width,
    targetHeight: target.height,
    format,
    quality: 0.94,
  });
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const filename = `${safeFileName(result.assetType || 'velcaphash')}-${result.ratio?.replace(':', 'x') || 'image'}.${ext}`;
  downloadBlob(blob, filename);
  return filename;
}
