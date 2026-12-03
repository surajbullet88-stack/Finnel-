// @ts-nocheck
import path from 'pathe';
import { VideoQualityOption, VideoQualityLevel } from '@/legacy-app/types';

export const REAL_QUALITY_LEVELS = ['260p', '360p', '460p', '720p', '1080p'] as const;

export interface QualityPreset {
  quality: VideoQualityLevel;
  height: number;
  label: string;
  resolution: string;
  bitrate: string;
}

export const QUALITY_PRESETS: QualityPreset[] = [
  { quality: '1080p', height: 1080, label: '1080p (Full HD)', resolution: '1920x1080', bitrate: '2500k' },
  { quality: '720p', height: 720, label: '720p (HD High Quality)', resolution: '1280x720', bitrate: '1200k' },
  { quality: '460p', height: 460, label: '460p (Standard / 480p)', resolution: '854x460', bitrate: '750k' },
  { quality: '360p', height: 360, label: '360p (Data Saver)', resolution: '640x360', bitrate: '450k' },
  { quality: '260p', height: 260, label: '260p (Super Saver / 240p)', resolution: '426x260', bitrate: '250k' },
];

/**
 * Builds the complete list of video quality options with stream URLs and aliases
 * strictly from persisted qualityFiles (never theoretical presets).
 */
export function buildQualityOptions(
  mediaId: string,
  baseUrl: string,
  _originalWidth?: number,
  _originalHeight?: number,
  qualityFiles: Record<string, string> = {}
): { qualities: VideoQualityOption[]; qualityUrls: Record<string, string> } {
  const qualities: VideoQualityOption[] = QUALITY_PRESETS.filter(preset => qualityFiles[preset.quality]).map(preset => ({
    quality: preset.quality,
    label: preset.label,
    resolution: preset.resolution,
    height: preset.height,
    bitrate: preset.bitrate,
    url: `${baseUrl}/api/v1/media/stream/${mediaId}?quality=${preset.quality}`
  }));

  qualities.unshift({
    quality: 'auto',
    label: 'Auto (Recommended / Original)',
    resolution: 'Auto Adaptive',
    height: 0,
    url: `${baseUrl}/api/v1/media/stream/${mediaId}?quality=auto`
  });

  const qualityUrls: Record<string, string> = Object.fromEntries(qualities.map(p => [p.quality, p.url]));
  for (const [alias, target] of Object.entries({ high: '1080p', medium: '460p', low: '360p', '480p': '460p', '240p': '260p' })) {
    if (qualityUrls[target]) qualityUrls[alias] = qualityUrls[target];
  }

  return { qualities, qualityUrls };
}

/**
 * Normalize requested quality string
 */
export function normalizeQuality(raw?: string): VideoQualityLevel | 'auto' {
  if (!raw) return 'auto';
  const q = raw.toLowerCase().trim();
  if (q === 'high' || q === 'hd' || q === '1080p' || q === '1080') return '1080p';
  if (q === '720p' || q === '720') return '720p';
  if (q === 'medium' || q === 'med' || q === 'normal' || q === '460p' || q === '480p' || q === '460' || q === '480') return '460p';
  if (q === 'low' || q === 'saver' || q === 'data_saver' || q === '360p' || q === '360') return '360p';
  if (q === 'lowest' || q === 'super_saver' || q === '260p' || q === '240p' || q === '260' || q === '240') return '260p';
  return 'auto';
}

/**
 * Safely parse video track dimensions & duration using pure JS mediabunny metadata reader.
 * Works on hosted runtime without native binaries.
 */
export async function extractVideoMetadata(file?: Blob): Promise<{
  width?: number;
  height?: number;
  duration?: number;
  sourceShortSide?: number;
}> {
  if (!file || typeof file.arrayBuffer !== 'function') return {};
  try {
    const { Input, BlobSource, ALL_FORMATS } = await import('mediabunny');
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track) return {};
      const width = await track.getDisplayWidth();
      const height = await track.getDisplayHeight();
      const duration = await input.computeDuration().catch(() => undefined);
      const sourceShortSide = width && height ? Math.min(width, height) : undefined;
      return {
        width: width || undefined,
        height: height || undefined,
        duration: duration && Number.isFinite(duration) ? duration : undefined,
        sourceShortSide
      };
    } finally {
      input.dispose();
    }
  } catch {
    return {};
  }
}

/**
 * Verify a separately encoded MP4 variant matches the requested quality resolution,
 * persist it to storage, and return the storage key & size.
 */
export async function verifyAndSaveQualityMp4(
  item: any,
  quality: string,
  file: File | undefined,
  saveUpload: (name: string, file: File, mimeType: string) => Promise<void>
): Promise<{ ok: true; storedName: string; size: number; width: number; height: number } | { ok: false; status: number; error: string }> {
  if (!(REAL_QUALITY_LEVELS as readonly string[]).includes(quality)) {
    return { ok: false, status: 400, error: 'Invalid quality' };
  }
  if (!file || file.size < 1000) {
    return { ok: false, status: 400, error: 'Quality file missing' };
  }
  const { Input, BlobSource, MP4 } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(file), formats: [MP4] });
  let dimensions: { width: number; height: number };
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return { ok: false, status: 400, error: 'MP4 video track missing' };
    dimensions = { width: await track.getDisplayWidth(), height: await track.getDisplayHeight() };
    if (Math.min(dimensions.width, dimensions.height) !== parseInt(quality, 10)) {
      return { ok: false, status: 400, error: 'File resolution does not match selected quality' };
    }
  } finally {
    input.dispose();
  }
  const ext = path.extname(item.storedName || '');
  const baseName = path.basename(item.storedName || item.id, ext);
  const name = `qualities/${baseName}_${quality}.mp4`;
  await saveUpload(name, file, 'video/mp4');
  return { ok: true, storedName: name, size: file.size, width: dimensions.width, height: dimensions.height };
}
