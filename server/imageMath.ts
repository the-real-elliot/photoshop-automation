import type {
  AlbumSheet,
  AlbumSlot,
  AssetCollection,
  DetectedRegion,
  EditingOperationPlan,
  EditingProfile,
  LayoutTemplateId,
  PhotoAsset,
  PhotoMetadata,
  PrintSpecs,
} from '../src/types/studio.ts';

export interface DeterministicCorrectionParams {
  brightness: number; // Sharp modulate brightness multiplier (0.7..1.45)
  gamma: number; // Sharp gamma (1.0..2.2, lower brightens midtones)
  saturation: number; // Sharp modulate saturation multiplier (0.8..1.35)
  contrastGain: number; // linear slope (0.88..1.28)
  contrastOffset: number; // linear offset (-28..28)
  rGain: number; // white balance red multiplier (0.82..1.22)
  gGain: number; // white balance green multiplier (0.88..1.14)
  bGain: number; // white balance blue multiplier (0.82..1.22)
  denoiseMedian: number; // 0 or 3
  sharpenSigma: number; // 0.3..1.8
  sharpenFlat: number;
  sharpenJagged: number;
  vignetteStrength: number; // 0..0.28
  faceClarityBoost: boolean;
}

export interface AlbumColorAnchor {
  targetLuminance: number;
  meanR: number;
  meanG: number;
  meanB: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function hammingDistanceHex(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    const x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    if (Number.isNaN(x)) return 64;
    let v = x;
    while (v > 0) {
      dist += v & 1;
      v >>= 1;
    }
  }
  return dist;
}

export function isNearDuplicateHash(a: string, b: string, threshold = 6): boolean {
  if (!a || !b || a === b) return false;
  return hammingDistanceHex(a, b) <= threshold;
}

export function computeAlbumColorAnchor(metas: PhotoMetadata[]): AlbumColorAnchor {
  if (metas.length === 0) {
    return { targetLuminance: 124, meanR: 128, meanG: 128, meanB: 128 };
  }
  const sum = metas.reduce(
    (acc, m) => ({
      lum: acc.lum + m.meanLuminance,
      r: acc.r + m.avgR,
      g: acc.g + m.avgG,
      b: acc.b + m.avgB,
    }),
    { lum: 0, r: 0, g: 0, b: 0 },
  );
  const n = metas.length;
  // Pull extreme albums gently toward neutral editorial midtone luminance (124)
  const rawLum = sum.lum / n;
  const targetLuminance = clamp(rawLum * 0.6 + 124 * 0.4, 108, 138);
  return {
    targetLuminance,
    meanR: sum.r / n,
    meanG: sum.g / n,
    meanB: sum.b / n,
  };
}

export function calculateDeterministicCorrections(
  meta: PhotoMetadata,
  profile: Partial<EditingProfile> | null,
  anchor: AlbumColorAnchor | null,
  operations: EditingOperationPlan[] | null,
  hasFaceRegions: boolean,
): DeterministicCorrectionParams {
  const opEnabled = (type: EditingOperationPlan['type']) => {
    if (!operations || operations.length === 0) return true;
    const found = operations.find((op) => op.type === type);
    return found ? found.enabled : true;
  };

  const exposureBias = clamp(profile?.exposureBias ?? 0.08, -1.0, 1.0);
  const profileContrast = clamp(profile?.contrast ?? 1.06, 0.85, 1.3);
  const profileSat = clamp(profile?.saturation ?? 1.03, 0.8, 1.3);
  const tempShift = clamp(profile?.temperatureShift ?? 0, -0.5, 0.5);
  const tintShift = clamp(profile?.tintShift ?? 0, -0.5, 0.5);
  const profileSharp = clamp(profile?.sharpening ?? 0.8, 0, 2.5);
  const preserveSkin = profile?.preserveNaturalSkin ?? true;

  // Exposure calculation (conservative recovery preserving highlights)
  let brightness = 1.0;
  let gamma = 1.0;
  if (opEnabled('exposure_correction')) {
    const targetLum = anchor ? anchor.targetLuminance : 124;
    const lumRatio = targetLum / Math.max(meta.meanLuminance, 22);
    // Dampen correction to avoid washing out dark moody scenes or blowing highlights
    const safeRatio = 1 + (lumRatio - 1) * 0.52;
    const biasMult = Math.pow(1.18, exposureBias);
    brightness = clamp(safeRatio * biasMult, 0.8, 1.36);

    if (meta.highlightClipPct > 3.5 && brightness > 1.0) {
      // Protect highlights while lifting shadows via gamma
      gamma = clamp(1.0 + Math.min(0.45, (targetLum - meta.meanLuminance) / 140), 1.0, 1.45);
      brightness = clamp(brightness * 0.9, 0.82, 1.06);
    } else if (meta.meanLuminance < 85 && meta.shadowClipPct > 8) {
      // Gentle shadow lift
      gamma = 1.18;
    }
  }

  // White balance via damped gray-world + album consistency anchor + skin-tone protection
  let rGain = 1.0;
  let gGain = 1.0;
  let bGain = 1.0;
  if (opEnabled('white_balance')) {
    const refAvg = Math.max((meta.avgR + meta.avgG + meta.avgB) / 3, 20);
    // Strong damping (0.38) keeps warm candle/mandap ambiance intact while stripping severe casts
    const damping = preserveSkin ? 0.34 : 0.48;
    rGain = clamp(1 + (refAvg / Math.max(meta.avgR, 15) - 1) * damping, 0.86, 1.16);
    gGain = clamp(1 + (refAvg / Math.max(meta.avgG, 15) - 1) * damping, 0.92, 1.1);
    bGain = clamp(1 + (refAvg / Math.max(meta.avgB, 15) - 1) * damping, 0.86, 1.18);

    // Subtle album-wide consistency nudge
    if (anchor && opEnabled('colour_consistency')) {
      const aAvg = Math.max((anchor.meanR + anchor.meanG + anchor.meanB) / 3, 20);
      const aR = aAvg / Math.max(anchor.meanR, 15);
      const aB = aAvg / Math.max(anchor.meanB, 15);
      rGain = clamp(rGain * (1 + (aR - 1) * 0.14), 0.84, 1.18);
      bGain = clamp(bGain * (1 + (aB - 1) * 0.14), 0.84, 1.2);
    }

    // Apply user style profile temperature & tint
    rGain = clamp(rGain + tempShift * 0.08 + tintShift * 0.04, 0.84, 1.2);
    gGain = clamp(gGain - tintShift * 0.05, 0.9, 1.12);
    bGain = clamp(bGain - tempShift * 0.08 + tintShift * 0.04, 0.84, 1.2);
  }

  // Contrast & tone curve (pivot gently so underexposed shadow lifts are preserved)
  let contrastGain = 1.0;
  let contrastOffset = 0;
  if (opEnabled('contrast_tone')) {
    const isVeryDark = meta.meanLuminance < 72;
    const flatBoost = isVeryDark
      ? 1.02
      : meta.contrastStdDev < 42
        ? 1.07
        : meta.contrastStdDev > 76
          ? 0.94
          : 1.0;
    contrastGain = clamp(profileContrast * flatBoost, 0.9, isVeryDark ? 1.1 : 1.24);
    const pivot = isVeryDark ? clamp(meta.meanLuminance * brightness, 40, 128) : 128;
    contrastOffset = Math.round(pivot * (1 - contrastGain));
  }

  // Saturation (gentle natural boost, skin-safe cap)
  let saturation = profileSat;
  if (meta.colorCastDelta > 30) {
    saturation = clamp(saturation * 0.94, 0.88, 1.18);
  }
  if (preserveSkin) {
    saturation = clamp(saturation, 0.92, 1.14);
  }

  // Noise reduction & sharpening
  const lowLight = meta.meanLuminance < 82 || (meta.iso !== undefined && meta.iso >= 1600);
  const denoiseMedian = opEnabled('noise_reduction') && lowLight ? 3 : 0;

  let sharpenSigma = 0.7;
  let sharpenFlat = 1.0;
  let sharpenJagged = 2.0;
  if (opEnabled('sharpening')) {
    const softnessBoost = meta.sharpnessEstimate < 16 ? 1.2 : meta.sharpnessEstimate > 48 ? 0.75 : 1.0;
    sharpenSigma = clamp(profileSharp * softnessBoost, 0.35, 1.45);
    // Conservative thresholds preserve natural skin texture (no plastic over-sharpening)
    sharpenFlat = preserveSkin ? 0.8 : 1.0;
    sharpenJagged = preserveSkin ? 1.6 : 2.1;
  } else {
    sharpenSigma = 0;
  }

  const vignetteStrength = clamp(profile?.vignette ?? 0.06, 0, 0.24);
  const faceClarityBoost = opEnabled('face_aware_retouch') && hasFaceRegions;

  return {
    brightness: Number(brightness.toFixed(3)),
    gamma: Number(gamma.toFixed(3)),
    saturation: Number(saturation.toFixed(3)),
    contrastGain: Number(contrastGain.toFixed(3)),
    contrastOffset,
    rGain: Number(rGain.toFixed(3)),
    gGain: Number(gGain.toFixed(3)),
    bGain: Number(bGain.toFixed(3)),
    denoiseMedian,
    sharpenSigma: Number(sharpenSigma.toFixed(2)),
    sharpenFlat,
    sharpenJagged,
    vignetteStrength: Number(vignetteStrength.toFixed(3)),
    faceClarityBoost,
  };
}

export function computeFaceAwareFocalPoint(regions: DetectedRegion[] | undefined): {
  cropX: number;
  cropY: number;
  faceCount: number;
} {
  if (!regions || regions.length === 0) {
    return { cropX: 0.5, cropY: 0.42, faceCount: 0 };
  }
  const faces = regions.filter((r) => r.category === 'face');
  if (faces.length === 0) {
    const people = regions.filter((r) => r.category === 'person');
    if (people.length === 0) return { cropX: 0.5, cropY: 0.45, faceCount: 0 };
    const avgX = people.reduce((s, r) => s + r.box.x + r.box.w / 2, 0) / people.length;
    const avgY = people.reduce((s, r) => s + r.box.y + r.box.h * 0.35, 0) / people.length;
    return { cropX: clamp(avgX, 0.15, 0.85), cropY: clamp(avgY, 0.15, 0.85), faceCount: 0 };
  }
  const avgX = faces.reduce((s, f) => s + f.box.x + f.box.w / 2, 0) / faces.length;
  const avgY = faces.reduce((s, f) => s + f.box.y + f.box.h / 2, 0) / faces.length;
  return { cropX: clamp(avgX, 0.15, 0.85), cropY: clamp(avgY, 0.12, 0.82), faceCount: faces.length };
}

export interface PrintPreflightResult {
  sufficient: boolean;
  effectiveDpi: number;
  requiredWidthPx: number;
  requiredHeightPx: number;
  scaleFactorRequired: number;
  message: string;
}

export function validatePrintDimensions(
  assetWidth: number,
  assetHeight: number,
  slotWidthIn: number,
  slotHeightIn: number,
  targetDpi: number,
): PrintPreflightResult {
  const requiredWidthPx = Math.round(slotWidthIn * targetDpi);
  const requiredHeightPx = Math.round(slotHeightIn * targetDpi);
  const dpiX = assetWidth / Math.max(slotWidthIn, 0.1);
  const dpiY = assetHeight / Math.max(slotHeightIn, 0.1);
  const effectiveDpi = Math.round(Math.min(dpiX, dpiY));
  const scaleFactorRequired = Number(
    Math.max(requiredWidthPx / Math.max(assetWidth, 1), requiredHeightPx / Math.max(assetHeight, 1)).toFixed(2),
  );
  if (effectiveDpi >= targetDpi) {
    return {
      sufficient: true,
      effectiveDpi,
      requiredWidthPx,
      requiredHeightPx,
      scaleFactorRequired: 1,
      message: `Print-ready at ${effectiveDpi} DPI (target ${targetDpi} DPI).`,
    };
  }
  if (effectiveDpi >= 180) {
    return {
      sufficient: false,
      effectiveDpi,
      requiredWidthPx,
      requiredHeightPx,
      scaleFactorRequired,
      message: `Below target DPI (${effectiveDpi} vs ${targetDpi} DPI). Minor upscale (${scaleFactorRequired}x) needed or use a smaller slot.`,
    };
  }
  return {
    sufficient: false,
    effectiveDpi,
    requiredWidthPx,
    requiredHeightPx,
    scaleFactorRequired,
    message: `Insufficient resolution (${effectiveDpi} DPI at ${slotWidthIn.toFixed(1)}×${slotHeightIn.toFixed(1)}"). Avoid silent upscaling (${scaleFactorRequired}x required).`,
  };
}

export function estimateProcessingCostUsd(
  assetCount: number,
  runGeminiAnalysis: boolean,
  generativeRequests = 0,
): { analysisUsd: number; deterministicUsd: number; generativeUsd: number; totalUsd: number } {
  // Transparent conservative estimate
  const analysisUsd = runGeminiAnalysis ? Number((assetCount * 0.0012).toFixed(4)) : 0;
  const deterministicUsd = 0; // Runs locally via Sharp
  const generativeUsd = Number((generativeRequests * 0.039).toFixed(4));
  return {
    analysisUsd,
    deterministicUsd,
    generativeUsd,
    totalUsd: Number((analysisUsd + deterministicUsd + generativeUsd).toFixed(4)),
  };
}

const COLLECTION_STORY_ORDER: AssetCollection[] = [
  'Venue Photographs',
  'Decorations',
  'Bride',
  'Groom',
  'Couple Portraits',
  'Ceremony Moments',
  'Stage Photographs',
  'Family Portraits',
  'Friends',
  'Group Photographs',
  'Candid Moments',
  'Unclassified',
];

function buildSlotsForTemplate(
  templateId: LayoutTemplateId,
  assets: PhotoAsset[],
  safeMarginNormX: number,
  safeMarginNormY: number,
  gutterNorm: number,
): AlbumSlot[] {
  const mX = clamp(safeMarginNormX, 0.02, 0.08);
  const mY = clamp(safeMarginNormY, 0.03, 0.1);
  const g = clamp(gutterNorm, 0.008, 0.03);
  const innerW = 1 - mX * 2;
  const innerH = 1 - mY * 2;

  const mkSlot = (asset: PhotoAsset, idx: number, x: number, y: number, w: number, h: number, role: AlbumSlot['role']): AlbumSlot => {
    const focal = computeFaceAwareFocalPoint(asset.analysis?.detectedRegions);
    return {
      id: `slot_${idx}_${asset.id}`,
      assetId: asset.id,
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      w: Number(w.toFixed(4)),
      h: Number(h.toFixed(4)),
      cropX: focal.cropX,
      cropY: focal.cropY,
      fit: 'cover',
      role,
    };
  };

  if (templateId === 'single_full_bleed' && assets[0]) {
    return [mkSlot(assets[0], 0, 0, 0, 1, 1, 'hero')];
  }
  if (templateId === 'single_framed_editorial' && assets[0]) {
    return [mkSlot(assets[0], 0, mX * 1.4, mY * 1.2, 1 - mX * 2.8, 1 - mY * 2.4, 'hero')];
  }
  if (templateId === 'two_symmetrical' && assets.length >= 2) {
    const w = (innerW - g) / 2;
    return [
      mkSlot(assets[0], 0, mX, mY, w, innerH, 'hero'),
      mkSlot(assets[1], 1, mX + w + g, mY, w, innerH, 'supporting'),
    ];
  }
  if (templateId === 'two_asymmetric_feature' && assets.length >= 2) {
    const w1 = innerW * 0.62 - g / 2;
    const w2 = innerW * 0.38 - g / 2;
    return [
      mkSlot(assets[0], 0, mX, mY, w1, innerH, 'hero'),
      mkSlot(assets[1], 1, mX + w1 + g, mY + innerH * 0.08, w2, innerH * 0.84, 'supporting'),
    ];
  }
  if (templateId === 'three_editorial_trio' && assets.length >= 3) {
    const leftW = innerW * 0.56 - g / 2;
    const rightW = innerW * 0.44 - g / 2;
    const halfH = (innerH - g) / 2;
    return [
      mkSlot(assets[0], 0, mX, mY, leftW, innerH, 'hero'),
      mkSlot(assets[1], 1, mX + leftW + g, mY, rightW, halfH, 'supporting'),
      mkSlot(assets[2], 2, mX + leftW + g, mY + halfH + g, rightW, halfH, 'detail'),
    ];
  }
  if (templateId === 'four_grid_story' && assets.length >= 4) {
    const w = (innerW - g) / 2;
    const h = (innerH - g) / 2;
    return [
      mkSlot(assets[0], 0, mX, mY, w, h, 'hero'),
      mkSlot(assets[1], 1, mX + w + g, mY, w, h, 'supporting'),
      mkSlot(assets[2], 2, mX, mY + h + g, w, h, 'supporting'),
      mkSlot(assets[3], 3, mX + w + g, mY + h + g, w, h, 'detail'),
    ];
  }
  // Six collage mosaic or fallback evenly distributed grid
  const count = Math.min(assets.length, 6);
  const cols = count <= 2 ? count : 3;
  const rows = Math.ceil(count / cols);
  const cw = (innerW - g * (cols - 1)) / cols;
  const ch = (innerH - g * (rows - 1)) / rows;
  return assets.slice(0, count).map((a, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    return mkSlot(a, i, mX + c * (cw + g), mY + r * (ch + g), cw, ch, i === 0 ? 'hero' : 'supporting');
  });
}

export function applyTemplateToSheet(
  sheet: AlbumSheet,
  templateId: LayoutTemplateId,
  assetsById: Record<string, PhotoAsset>,
  specs: PrintSpecs,
): AlbumSheet {
  const sheetAssets = sheet.slots.map((s) => assetsById[s.assetId]).filter(Boolean);
  const safeX = specs.safeMarginIn / Math.max(specs.widthIn, 1);
  const safeY = specs.safeMarginIn / Math.max(specs.heightIn, 1);
  const gutterNorm = specs.gutterIn / Math.max(specs.widthIn, 1);
  return {
    ...sheet,
    templateId,
    slots: buildSlotsForTemplate(templateId, sheetAssets, safeX, safeY, gutterNorm),
  };
}

export function generateAlbumSheetsFromAssets(
  assets: PhotoAsset[],
  specs: PrintSpecs,
  allowReuse = false,
): AlbumSheet[] {
  // Prefer edited/reviewed non-duplicate assets sorted by event story order & timestamp/score
  const nonDuplicates = assets.filter((a) => !a.isDuplicate && a.status !== 'failed');
  const pool = nonDuplicates.length > 0 ? nonDuplicates : assets.filter((a) => a.status !== 'failed');
  if (pool.length === 0) return [];

  const sorted = [...pool].sort((a, b) => {
    const ca = COLLECTION_STORY_ORDER.indexOf(a.collectionOverride ?? a.collection);
    const cb = COLLECTION_STORY_ORDER.indexOf(b.collectionOverride ?? b.collection);
    if (ca !== cb) return ca - cb;
    const ta = a.metadata.capturedAt ? new Date(a.metadata.capturedAt).getTime() : 0;
    const tb = b.metadata.capturedAt ? new Date(b.metadata.capturedAt).getTime() : 0;
    if (ta !== tb) return ta - tb;
    return (b.analysis?.albumScore ?? 70) - (a.analysis?.albumScore ?? 70);
  });

  const safeX = specs.safeMarginIn / Math.max(specs.widthIn, 1);
  const safeY = specs.safeMarginIn / Math.max(specs.heightIn, 1);
  const gutterNorm = specs.gutterIn / Math.max(specs.widthIn, 1);

  const sheets: AlbumSheet[] = [];
  const usedIds = new Set<string>();
  let cursor = 0;
  let lastTemplate: LayoutTemplateId | null = null;
  let sheetNumber = 1;

  const pickTemplate = (remaining: number, isHeroCollection: boolean, prev: LayoutTemplateId | null): LayoutTemplateId => {
    if (remaining === 1) {
      return prev === 'single_full_bleed' ? 'single_framed_editorial' : 'single_full_bleed';
    }
    if (remaining === 2) {
      return prev === 'two_symmetrical' ? 'two_asymmetric_feature' : 'two_symmetrical';
    }
    if (remaining === 3) {
      return 'three_editorial_trio';
    }
    if (remaining === 4) {
      return isHeroCollection && prev !== 'single_full_bleed' ? 'single_full_bleed' : 'four_grid_story';
    }
    const candidates: LayoutTemplateId[] = isHeroCollection
      ? ['single_full_bleed', 'two_asymmetric_feature', 'three_editorial_trio', 'two_symmetrical', 'four_grid_story']
      : ['three_editorial_trio', 'four_grid_story', 'two_symmetrical', 'six_collage_mosaic', 'two_asymmetric_feature'];
    return candidates.find((c) => c !== prev) ?? candidates[0];
  };

  while (cursor < sorted.length) {
    const batchStart = sorted[cursor];
    if (!allowReuse && usedIds.has(batchStart.id)) {
      cursor++;
      continue;
    }
    const collection = batchStart.collectionOverride ?? batchStart.collection;
    const isHeroCollection =
      collection === 'Couple Portraits' ||
      collection === 'Ceremony Moments' ||
      collection === 'Bride' ||
      collection === 'Groom' ||
      sheetNumber === 1;

    // Group remaining items from same collection if possible
    const remaining = sorted.length - cursor;
    const template = pickTemplate(remaining, isHeroCollection, lastTemplate);
    const needed =
      template === 'single_full_bleed' || template === 'single_framed_editorial'
        ? 1
        : template === 'two_symmetrical' || template === 'two_asymmetric_feature'
          ? 2
          : template === 'three_editorial_trio'
            ? 3
            : template === 'four_grid_story'
              ? 4
              : 6;

    const chosen: PhotoAsset[] = [];
    while (chosen.length < needed && cursor < sorted.length) {
      const candidate = sorted[cursor++];
      if (allowReuse || !usedIds.has(candidate.id)) {
        chosen.push(candidate);
        usedIds.add(candidate.id);
      }
    }

    if (chosen.length === 0) break;
    const actualTemplate: LayoutTemplateId =
      chosen.length === 1
        ? lastTemplate === 'single_full_bleed'
          ? 'single_framed_editorial'
          : 'single_full_bleed'
        : chosen.length === 2
          ? lastTemplate === 'two_symmetrical'
            ? 'two_asymmetric_feature'
            : 'two_symmetrical'
          : template;

    const displayTitle =
      collection === 'Unclassified' ? `Signature Spread ${sheetNumber}` : `${collection} — Spread ${sheetNumber}`;
    sheets.push({
      id: `sheet_${sheetNumber}`,
      sheetNumber,
      title: displayTitle,
      collection,
      templateId: actualTemplate,
      backgroundColor: '#111114',
      slots: buildSlotsForTemplate(actualTemplate, chosen, safeX, safeY, gutterNorm),
      notes: `${chosen.length} photograph${chosen.length === 1 ? '' : 's'} sequenced with face-aware focal framing.`,
    });
    lastTemplate = actualTemplate;
    sheetNumber++;
  }

  return sheets;
}
