const COMPRESSIBLE_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const COMPRESSIBLE_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);

const DEFAULT_MAX_DIMENSION = 1400;
const DEFAULT_QUALITY = 0.82;
const DEFAULT_MIN_BYTES = 40 * 1024; // 40 KB
const DEFAULT_MAX_INPUT_BYTES = 25 * 1024 * 1024; // 25 MB safety cap
const MAX_UPLOAD_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB Supabase upload limit

/**
 * Checks whether a File is a static raster image eligible for client-side compression.
 * Intentionally skips animated GIFs, videos, unknown/malicious MIME types, and tiny files.
 */
export function shouldCompressImageFile(
  file,
  {
    minBytesToCompress = DEFAULT_MIN_BYTES,
    maxInputBytes = DEFAULT_MAX_INPUT_BYTES,
  } = {}
) {
  if (!file || typeof file !== 'object') return false;
  const mime = String(file.type || '').toLowerCase();
  const ext = String(file.name || '').split('.').pop()?.toLowerCase() || '';
  if (!COMPRESSIBLE_IMAGE_MIMES.has(mime) || !COMPRESSIBLE_IMAGE_EXTS.has(ext)) {
    return false;
  }
  const size = Number(file.size || 0);
  if (!Number.isFinite(size) || size <= 0) return false;
  if (size > maxInputBytes) return false;
  // Already tiny WebP doesn't need re-encoding; tiny JPG/PNG can also pass as-is
  if (size < minBytesToCompress) return false;
  return true;
}

/**
 * Computes aspect-ratio-preserving target dimensions capped at maxDimension.
 * Never upscales images smaller than maxDimension.
 */
export function computeResizedDimensions(width, height, maxDimension = DEFAULT_MAX_DIMENSION) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const cap = Math.max(64, Number(maxDimension) || DEFAULT_MAX_DIMENSION);
  if (w <= 0 || h <= 0) return { width: 0, height: 0, resized: false };

  const longest = Math.max(w, h);
  if (longest <= cap) {
    return { width: Math.round(w), height: Math.round(h), resized: false };
  }

  const ratio = cap / longest;
  return {
    width: Math.max(1, Math.round(w * ratio)),
    height: Math.max(1, Math.round(h * ratio)),
    resized: true,
  };
}

/**
 * Rewrites the filename extension to match the compressed output MIME type.
 */
export function buildCompressedFilename(originalName, outputMime = 'image/webp') {
  const ext = outputMime === 'image/jpeg' ? 'jpg' : 'webp';
  const raw = String(originalName || 'upload').trim() || 'upload';
  const base = raw.replace(/\.[^.]+$/, '');
  return `${base || 'upload'}.${ext}`;
}

function loadHtmlImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => {},
      });
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err || new Error('Image decode failed'));
    };
    img.src = url;
  });
}

async function decodeImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          try {
            bitmap.close?.();
          } catch {
            // ignore
          }
        },
      };
    } catch {
      // Fall back to HTMLImageElement below
    }
  }
  return loadHtmlImage(file);
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob || null), mime, quality);
  });
}

/**
 * Compresses and converts eligible uploaded images (JPG/PNG/WebP) to lightweight WebP
 * using an offscreen canvas before uploading to Supabase Storage.
 * - Preserves animated GIFs, videos, and non-image files untouched so validateMediaUpload
 *   continues enforcing strict security/type checks.
 * - Shrinks 3MB–12MB mobile camera photos down to ~60–180KB WebP for instant storefront loads.
 * - Safely falls back to the original file if running outside a browser or if encoding fails.
 */
export async function compressImageForUpload(
  file,
  {
    maxDimension = DEFAULT_MAX_DIMENSION,
    quality = DEFAULT_QUALITY,
    minBytesToCompress = DEFAULT_MIN_BYTES,
    maxInputBytes = DEFAULT_MAX_INPUT_BYTES,
  } = {}
) {
  if (
    !shouldCompressImageFile(file, { minBytesToCompress, maxInputBytes }) ||
    typeof document === 'undefined' ||
    typeof File === 'undefined'
  ) {
    return file;
  }

  let decoded = null;
  try {
    decoded = await decodeImageSource(file);
    const { width, height } = computeResizedDimensions(
      decoded.width,
      decoded.height,
      maxDimension
    );
    if (!width || !height) return file;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, 0, 0, width, height);

    // Prefer WebP (supports transparency & ~30% smaller than JPEG)
    let outputMime = 'image/webp';
    let blob = await canvasToBlob(canvas, outputMime, quality);

    // Fallback to JPEG if browser lacks WebP encoding support
    if (!blob || blob.type !== 'image/webp') {
      outputMime = 'image/jpeg';
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
      blob = await canvasToBlob(canvas, outputMime, quality);
    }

    if (!blob || !blob.size) return file;

    // Never inflate an already-small image unless original exceeded upload size cap
    const mustShrink = file.size > MAX_UPLOAD_IMAGE_BYTES;
    if (!mustShrink && blob.size >= file.size) {
      return file;
    }

    const nextName = buildCompressedFilename(file.name, outputMime);
    return new File([blob], nextName, {
      type: outputMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    decoded?.cleanup?.();
  }
}
