const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

/**
 * Validates uploaded image or video files before uploading to Supabase Storage.
 * Prevents arbitrary HTML/SVG/executable uploads and oversized payloads.
 */
export function validateMediaUpload(file, { allowVideo = false } = {}) {
  if (!file) {
    throw new Error('请选择要上传的文件');
  }

  const mime = String(file.type || '').toLowerCase();
  const ext = String(file.name || '').split('.').pop()?.toLowerCase() || '';

  const isValidImage =
    ALLOWED_IMAGE_TYPES.has(mime) &&
    ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext);

  const isValidVideo =
    allowVideo &&
    ALLOWED_VIDEO_TYPES.has(mime) &&
    ['mp4', 'webm'].includes(ext);

  if (!isValidImage && !isValidVideo) {
    throw new Error(
      allowVideo
        ? '仅支持 JPG/PNG/WEBP/GIF 图片或 MP4/WEBM 视频文件'
        : '安全限制：仅支持 JPG、PNG、WEBP、GIF 格式图片'
    );
  }

  const maxBytes = isValidVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (file.size > maxBytes) {
    throw new Error(
      isValidVideo ? '视频大小不可超过 25 MB' : '图片大小不可超过 5 MB'
    );
  }

  return { ext, isVideo: isValidVideo };
}
