import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDeterministicCorrections,
  computeAlbumColorAnchor,
  computeFaceAwareFocalPoint,
  estimateProcessingCostUsd,
  generateAlbumSheetsFromAssets,
  hammingDistanceHex,
  isNearDuplicateHash,
  validatePrintDimensions,
} from './imageMath.ts';
import type { PhotoAsset, PhotoMetadata, PrintSpecs } from '../src/types/studio.ts';

const baseMeta = (overrides: Partial<PhotoMetadata> = {}): PhotoMetadata => ({
  originalFilename: 'photo.jpg',
  mimeType: 'image/jpeg',
  fileSizeBytes: 1_200_000,
  width: 4000,
  height: 2667,
  aspectRatio: 1.5,
  orientation: 1,
  colorSpace: 'srgb',
  hasAlpha: false,
  sha256: 'abc',
  perceptualHash: '0123456789abcdef',
  meanLuminance: 120,
  shadowClipPct: 1,
  highlightClipPct: 0.5,
  avgR: 125,
  avgG: 120,
  avgB: 115,
  colorCastDelta: 10,
  contrastStdDev: 48,
  sharpnessEstimate: 25,
  ...overrides,
});

const defaultSpecs: PrintSpecs = {
  widthIn: 12,
  heightIn: 36,
  dpi: 300,
  bleedIn: 0.125,
  safeMarginIn: 0.5,
  gutterIn: 0.25,
  colorProfile: 'sRGB',
  exportQuality: 95,
};

test('underexposed image triggers brightness lift and highlight-safe gamma when clipped', () => {
  const darkMeta = baseMeta({ meanLuminance: 55, shadowClipPct: 12 });
  const corr = calculateDeterministicCorrections(darkMeta, null, null, null, false);
  assert.ok(corr.brightness > 1.15, `expected brightness > 1.15, got ${corr.brightness}`);
  assert.ok(corr.gamma >= 1.15, `expected gamma >= 1.15, got ${corr.gamma}`);

  const clippedMeta = baseMeta({ meanLuminance: 95, highlightClipPct: 6 });
  const corrClip = calculateDeterministicCorrections(clippedMeta, null, null, null, false);
  assert.ok(corrClip.brightness <= 1.06, 'must cap brightness when highlights are clipping');
});

test('white balance corrects warm cast conservatively with skin preservation', () => {
  const warmMeta = baseMeta({ avgR: 165, avgG: 120, avgB: 85, colorCastDelta: 80 });
  const corr = calculateDeterministicCorrections(warmMeta, { preserveNaturalSkin: true }, null, null, true);
  assert.ok(corr.bGain > corr.rGain, 'blue gain should lift relative to red on warm cast');
  assert.ok(corr.rGain >= 0.84 && corr.bGain <= 1.2, 'RGB gains stay clamped within safe natural range');
  assert.equal(corr.faceClarityBoost, true);
});

test('perceptual hash distance detects near-duplicates accurately', () => {
  assert.equal(hammingDistanceHex('0000000000000000', '0000000000000001'), 1);
  assert.equal(isNearDuplicateHash('0000000000000000', '000000000000000f'), true);
  assert.equal(isNearDuplicateHash('0000000000000000', 'ffffffffffffffff'), false);
});

test('face-aware focal point centers on detected faces rather than empty edges', () => {
  const focal = computeFaceAwareFocalPoint([
    {
      label: 'Face',
      category: 'face',
      box: { x: 0.7, y: 0.1, w: 0.1, h: 0.15 },
      removalAllowed: false,
      reason: 'Protected',
    },
  ]);
  assert.equal(focal.faceCount, 1);
  assert.ok(focal.cropX > 0.65 && focal.cropY < 0.25);
});

test('print DPI validation flags insufficient resolution without silent upscale', () => {
  const good = validatePrintDimensions(3600, 2400, 12, 8, 300);
  assert.equal(good.sufficient, true);
  assert.equal(good.effectiveDpi, 300);

  const low = validatePrintDimensions(1200, 800, 12, 8, 300);
  assert.equal(low.sufficient, false);
  assert.equal(low.effectiveDpi, 100);
  assert.ok(low.scaleFactorRequired > 1);
});

test('album generator sequences non-duplicate assets without repeating templates consecutively', () => {
  const mkAsset = (i: number, collection: PhotoAsset['collection'], isDup = false): PhotoAsset => ({
    id: `ast_${i}`,
    projectId: 'p1',
    ownerId: 'u1',
    filename: `img_${i}.jpg`,
    status: 'edited',
    collection,
    isDuplicate: isDup,
    isNearDuplicate: false,
    metadata: baseMeta({ capturedAt: new Date(Date.UTC(2026, 11, 1, 10, i)).toISOString() }),
    originalUrl: '/api/media?o',
    thumbnailUrl: '/api/media?t',
    operationsHistory: [],
    retryCount: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const assets = [
    mkAsset(1, 'Venue Photographs'),
    mkAsset(2, 'Couple Portraits'),
    mkAsset(3, 'Couple Portraits'),
    mkAsset(4, 'Ceremony Moments'),
    mkAsset(5, 'Family Portraits'),
    mkAsset(6, 'Family Portraits'),
    mkAsset(7, 'Family Portraits'),
    mkAsset(8, 'Family Portraits', true), // exact dup excluded
  ];

  const sheets = generateAlbumSheetsFromAssets(assets, defaultSpecs, false);
  assert.ok(sheets.length >= 2);
  const usedIds = sheets.flatMap((s) => s.slots.map((sl) => sl.assetId));
  assert.equal(new Set(usedIds).size, usedIds.length, 'must not reuse assets by default');
  assert.equal(usedIds.includes('ast_8'), false, 'must exclude exact duplicate');
  for (let i = 1; i < sheets.length; i++) {
    assert.notEqual(sheets[i].templateId, sheets[i - 1].templateId, 'must vary consecutive layouts');
  }
});

test('cost estimate keeps deterministic processing at zero USD', () => {
  const est = estimateProcessingCostUsd(100, true, 0);
  assert.equal(est.deterministicUsd, 0);
  assert.ok(est.analysisUsd > 0);
  assert.equal(est.totalUsd, est.analysisUsd);
});

test('album colour anchor blends toward balanced editorial luminance', () => {
  const anchor = computeAlbumColorAnchor([
    baseMeta({ meanLuminance: 60 }),
    baseMeta({ meanLuminance: 80 }),
  ]);
  assert.ok(anchor.targetLuminance > 70 && anchor.targetLuminance <= 138);
});
