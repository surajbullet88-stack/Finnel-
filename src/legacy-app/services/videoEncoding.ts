import { REAL_QUALITIES, qualityDimensions, type RealQuality } from '../utils/qualityPlan';

export interface QualityProgress { quality: RealQuality; percent: number }

// Imported only from upload/click handlers; no codecs or browser globals run during SSR.
export async function encodeVideoQualities(
  source: Blob,
  save: (quality: RealQuality, file: Blob) => Promise<void>,
  onProgress?: (progress: QualityProgress) => void,
  existing: string[] = [],
) {
  const { Input, BlobSource, ALL_FORMATS, Output, Mp4OutputFormat, BufferTarget, Conversion, canEncodeVideo } = await import('mediabunny');
  const probe = new Input({ source: new BlobSource(source), formats: ALL_FORMATS });
  let width: number;
  let height: number;
  try {
    const track = await probe.getPrimaryVideoTrack();
    if (!track) throw new Error('Is file mein video track nahi mila.');
    width = await track.getDisplayWidth();
    height = await track.getDisplayHeight();
  } finally { probe.dispose(); }

  const eligible = REAL_QUALITIES.filter(q => qualityDimensions(width, height, q));
  if (!eligible.length) throw new Error('Original video 260p se chhota hai; asli higher quality nahi ban sakti.');
  const completed = new Set<string>(existing);
  const missing = eligible.filter(q => !completed.has(q));
  if (!missing.length) {
    return { sourceShortSide: Math.min(width, height), qualities: eligible };
  }

  const firstMissing = missing[0];
  const firstDimensions = firstMissing ? qualityDimensions(width, height, firstMissing) : null;
  if (firstDimensions && !(await canEncodeVideo('avc', firstDimensions))) {
    const { encodeWithWasm } = await import('./wasmVideoEncoding');
    await encodeWithWasm(source, width, height, missing, save, onProgress);
    return { sourceShortSide: Math.min(width, height), qualities: eligible };
  }

  for (const quality of missing) {
    if (completed.has(quality)) continue;
    const dimensions = qualityDimensions(width, height, quality);
    if (!dimensions) continue;
    try {
      if (!(await canEncodeVideo('avc', dimensions))) {
        throw new Error(`${quality} WebCodecs unavailable`);
      }
      const input = new Input({ source: new BlobSource(source), formats: ALL_FORMATS });
      try {
        const target = new BufferTarget();
        const output = new Output({ format: new Mp4OutputFormat(), target });
        const conversion = await Conversion.init({
          input, output, tracks: 'primary',
          video: { ...dimensions, fit: 'contain', codec: 'avc', forceTranscode: true, allowTransformationMetadata: false, keyFrameInterval: 2 },
          // Let the converter preserve/remux compatible audio or encode a supported MP4 codec.
        });
        if (!conversion.isValid || conversion.discardedTracks.length) {
          throw new Error('Browser WebCodecs track conversion incomplete');
        }
        conversion.onProgress = progress => onProgress?.({ quality, percent: Math.min(99, Math.round(progress * 100)) });
        onProgress?.({ quality, percent: 0 });
        await conversion.execute();
        if (!target.buffer) throw new Error('Quality file nahi bani.');
        const blob = new Blob([target.buffer], { type: 'video/mp4' });
        await save(quality, blob);
        completed.add(quality);
        onProgress?.({ quality, percent: 100 });
      } finally { input.dispose(); }
    } catch {
      const remaining = eligible.filter(q => !completed.has(q));
      if (remaining.length > 0) {
        const { encodeWithWasm } = await import('./wasmVideoEncoding');
        await encodeWithWasm(source, width, height, remaining, async (q, blob) => {
          await save(q, blob);
          completed.add(q);
        }, onProgress);
      }
      break;
    }
  }
  return { sourceShortSide: Math.min(width, height), qualities: eligible };
}