import { it, expect } from 'vitest';
import { buildQualityOptions, normalizeQuality, verifyAndSaveQualityMp4 } from './videoQuality';

it('advertises only saved separate quality files', () => {
  const result = buildQualityOptions('video', '', 1920, 1080, { '260p': 'qualities/test_260p.mp4', '720p': 'qualities/test_720p.mp4' });
  expect(result.qualities.map(q => q.quality)).toEqual(['auto', '720p', '260p']);
  expect(result.qualityUrls['1080p']).toBeUndefined();
  expect(result.qualityUrls['360p']).toBeUndefined();
  expect(result.qualityUrls['720p']).toBe('/api/v1/media/stream/video?quality=720p');
  expect(result.qualityUrls['260p']).toBe('/api/v1/media/stream/video?quality=260p');
});

it('normalizes requested quality aliases cleanly', () => {
  expect(normalizeQuality('1080')).toBe('1080p');
  expect(normalizeQuality('480p')).toBe('460p');
  expect(normalizeQuality('240p')).toBe('260p');
  expect(normalizeQuality('unknown')).toBe('auto');
});

it('rejects invalid quality or missing MP4 file before saving', async () => {
  const noopSave = async () => {};
  const invalid = await verifyAndSaveQualityMp4({ id: 'v1' }, '999p', undefined, noopSave);
  expect(invalid).toEqual({ ok: false, status: 400, error: 'Invalid quality' });

  const missing = await verifyAndSaveQualityMp4({ id: 'v1' }, '360p', undefined, noopSave);
  expect(missing).toEqual({ ok: false, status: 400, error: 'Quality file missing' });
});