export type EventTradition = 'Muslim' | 'Hindu' | 'General';

export type EventCategory =
  | 'Nikah'
  | 'Walima'
  | 'Mehndi'
  | 'Manjha'
  | 'Engagement'
  | 'Baraat'
  | 'Family Portraits'
  | 'Reception'
  | 'Couple Photography'
  | 'Haldi'
  | 'Sangeet'
  | 'Wedding Ceremony'
  | 'Mandap'
  | 'Vidaai'
  | 'Birthday'
  | 'Anniversary'
  | 'Family Function'
  | 'Pre-Wedding'
  | 'Corporate'
  | 'Graduation';

export const EVENT_CATEGORIES_BY_TRADITION: Record<EventTradition, EventCategory[]> = {
  Muslim: [
    'Nikah',
    'Walima',
    'Mehndi',
    'Manjha',
    'Engagement',
    'Baraat',
    'Family Portraits',
    'Reception',
    'Couple Photography',
  ],
  Hindu: [
    'Haldi',
    'Mehndi',
    'Sangeet',
    'Wedding Ceremony',
    'Mandap',
    'Baraat',
    'Vidaai',
    'Reception',
    'Engagement',
  ],
  General: [
    'Birthday',
    'Anniversary',
    'Family Function',
    'Pre-Wedding',
    'Corporate',
    'Graduation',
  ],
};

export type ProjectStatus =
  | 'draft'
  | 'ingesting'
  | 'analyzing'
  | 'processing'
  | 'review'
  | 'completed'
  | 'error';

export type AssetCollection =
  | 'Bride'
  | 'Groom'
  | 'Couple Portraits'
  | 'Family Portraits'
  | 'Friends'
  | 'Group Photographs'
  | 'Ceremony Moments'
  | 'Stage Photographs'
  | 'Candid Moments'
  | 'Decorations'
  | 'Venue Photographs'
  | 'Unclassified';

export interface PrintSpecs {
  widthIn: number;
  heightIn: number;
  dpi: number;
  bleedIn: number;
  safeMarginIn: number;
  gutterIn: number;
  colorProfile: 'sRGB' | 'Adobe RGB (1998)' | 'CMYK Proof';
  exportQuality: number;
}

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  clientRef: string;
  eventCategory: EventCategory;
  eventTradition: EventTradition;
  eventDate: string;
  status: ProjectStatus;
  editingProfileId: string | null;
  printSpecs: PrintSpecs;
  assetCount: number;
  analyzedCount: number;
  processedCount: number;
  failedCount: number;
  storageBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface PhotoMetadata {
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  aspectRatio: number;
  orientation: number;
  colorSpace: string;
  hasAlpha: boolean;
  cameraMake?: string;
  cameraModel?: string;
  lensModel?: string;
  iso?: number;
  aperture?: number;
  shutterSpeed?: string;
  focalLength?: number;
  capturedAt?: string;
  sha256: string;
  perceptualHash: string;
  meanLuminance: number;
  shadowClipPct: number;
  highlightClipPct: number;
  avgR: number;
  avgG: number;
  avgB: number;
  colorCastDelta: number;
  contrastStdDev: number;
  sharpnessEstimate: number;
}

export interface DetectedRegion {
  label: string;
  category:
    | 'face'
    | 'person'
    | 'jewellery'
    | 'religious_object'
    | 'cultural_decor'
    | 'clutter'
    | 'background_distraction';
  box: { x: number; y: number; w: number; h: number }; // normalized 0..1
  removalAllowed: boolean;
  reason: string;
}

export interface EditingOperationPlan {
  type:
    | 'exposure_correction'
    | 'white_balance'
    | 'contrast_tone'
    | 'colour_consistency'
    | 'sharpening'
    | 'noise_reduction'
    | 'face_aware_retouch'
    | 'background_cleanup'
    | 'object_removal_review';
  priority: 'high' | 'medium' | 'low';
  tier: 1 | 2 | 3;
  enabled: boolean;
  rationale: string;
  params: Record<string, number | string | boolean>;
}

export interface AIAnalysis {
  assetId: string;
  source: 'gemini-helium' | 'deterministic-metrics';
  analyzedAt: string;
  confidence: number;
  eventLabelGuess: string;
  collection: AssetCollection;
  quality: {
    exposure: 'underexposed' | 'slightly_underexposed' | 'balanced' | 'slightly_overexposed' | 'overexposed';
    highlightClipping: 'none' | 'mild' | 'severe';
    shadowDetail: 'crushed' | 'limited' | 'good';
    whiteBalance: 'cool_cast' | 'warm_cast' | 'green_cast' | 'magenta_cast' | 'neutral';
    contrast: 'flat' | 'balanced' | 'harsh';
    saturation: 'muted' | 'natural' | 'oversaturated';
    sharpness: 'soft' | 'acceptable' | 'sharp';
    motionBlur: 'none' | 'mild' | 'noticeable';
    noise: 'low' | 'moderate' | 'high';
    composition: 'weak' | 'good' | 'strong';
    faceVisibility: 'none' | 'partial' | 'clear';
    faceSharpness: 'n/a' | 'soft' | 'sharp';
    printSuitability: 'excellent' | 'good' | 'caution' | 'unsuitable';
  };
  detectedIssues: string[];
  recommendations: string[];
  detectedRegions: DetectedRegion[];
  albumCandidate: boolean;
  albumScore: number; // 1..100 deterministic+AI composite
  identityPreservation: boolean;
  generativeEditingAllowed: boolean;
  notes: string;
}

export interface EditingPlan {
  assetId: string;
  version: number;
  generatedAt: string;
  operations: EditingOperationPlan[];
  identityPreservation: true;
  generativeEditingAllowed: boolean;
  summary: string;
}

export interface EditingOperationLog {
  id: string;
  type: string;
  tier: 1 | 2 | 3;
  status: 'applied' | 'skipped' | 'unavailable' | 'failed';
  detail: string;
  params?: Record<string, number | string | boolean>;
  appliedAt: string;
}

export interface QualityReport {
  assetId: string;
  checkedAt: string;
  passed: boolean;
  overallStatus: 'pass' | 'review' | 'fail';
  checks: {
    name: string;
    status: 'pass' | 'warn' | 'fail';
    detail: string;
    value?: string;
  }[];
  metricsDelta: {
    luminanceBefore: number;
    luminanceAfter: number;
    contrastBefore: number;
    contrastAfter: number;
    highlightClipAfterPct: number;
    shadowClipAfterPct: number;
    colorCastBefore: number;
    colorCastAfter: number;
    sharpnessBefore: number;
    sharpnessAfter: number;
  };
  identityPreserved: boolean;
  retryCount: number;
  failureReason?: string;
  userDecision?: 'pending' | 'approved' | 'flagged';
}

export interface PhotoAsset {
  id: string;
  projectId: string;
  ownerId: string;
  filename: string;
  status: 'uploaded' | 'analyzed' | 'queued' | 'processing' | 'edited' | 'review' | 'failed';
  collection: AssetCollection;
  collectionOverride?: AssetCollection;
  isDuplicate: boolean;
  duplicateOfId?: string;
  isNearDuplicate: boolean;
  nearDuplicateGroupId?: string;
  metadata: PhotoMetadata;
  originalUrl: string;
  thumbnailUrl: string;
  editedUrl?: string;
  editedThumbnailUrl?: string;
  analysis?: AIAnalysis;
  editingPlan?: EditingPlan;
  operationsHistory: EditingOperationLog[];
  qualityReport?: QualityReport;
  retryCount: number;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProcessingJob {
  id: string;
  projectId: string;
  ownerId: string;
  type: 'analyze' | 'process' | 'export';
  status: 'queued' | 'running' | 'paused' | 'completed' | 'completed_with_errors' | 'cancelled' | 'failed';
  priority: 'normal' | 'high';
  concurrency: number;
  totalItems: number;
  completedItems: number;
  skippedItems: number;
  failedItems: number;
  currentAssetId?: string;
  currentStage?: string;
  estimatedSecondsRemaining?: number;
  estimatedCostUsd: number;
  logs: { timestamp: string; level: 'info' | 'warn' | 'error'; message: string; assetId?: string }[];
  createdAt: string;
  updatedAt: string;
}

export type LayoutTemplateId =
  | 'single_full_bleed'
  | 'single_framed_editorial'
  | 'two_symmetrical'
  | 'two_asymmetric_feature'
  | 'three_editorial_trio'
  | 'four_grid_story'
  | 'six_collage_mosaic';

export interface AlbumSlot {
  id: string;
  assetId: string;
  x: number; // 0..1 normalized relative to sheet
  y: number;
  w: number;
  h: number;
  cropX: number; // focal point 0..1
  cropY: number;
  fit: 'cover' | 'contain';
  role: 'hero' | 'supporting' | 'detail';
}

export interface AlbumSheet {
  id: string;
  sheetNumber: number;
  title: string;
  collection: AssetCollection;
  templateId: LayoutTemplateId;
  backgroundColor: string;
  slots: AlbumSlot[];
  notes?: string;
}

export interface Album {
  id: string;
  projectId: string;
  ownerId: string;
  title: string;
  widthIn: number;
  heightIn: number;
  dpi: number;
  bleedIn: number;
  safeMarginIn: number;
  gutterIn: number;
  sheets: AlbumSheet[];
  createdAt: string;
  updatedAt: string;
}

export interface EditingProfile {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  description: string;
  exposureBias: number; // -2..2 stops approx
  contrast: number; // 0.5..2.0 multiplier
  temperatureShift: number; // -1 cool .. +1 warm
  tintShift: number; // -1 green .. +1 magenta
  saturation: number; // 0.5..1.8 multiplier
  sharpening: number; // 0..3 sigma
  vignette: number; // 0..1 strength
  preserveNaturalSkin: boolean;
  referenceSummary?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExportJob {
  id: string;
  projectId: string;
  ownerId: string;
  format: 'jpeg' | 'tiff' | 'png' | 'pdf_proof' | 'project_json';
  scope: 'edited_photos' | 'album_sheets';
  widthIn: number;
  heightIn: number;
  dpi: number;
  bleedIn: number;
  colorProfile: string;
  quality: number;
  allowUpscale: boolean;
  status: 'completed' | 'completed_with_warnings' | 'failed';
  fileCount: number;
  totalBytes: number;
  warnings: string[];
  files: { filename: string; downloadUrl: string; sizeBytes: number; width: number; height: number; dpi: number }[];
  createdAt: string;
}

export interface RuntimeConfigStatus {
  geminiConfigured: boolean;
  analysisModel: string;
  generativeImageModel: string | null;
  generativeEditingAvailable: boolean;
  imageEngine: string;
  storageBackend: string;
  firestoreConfigured: boolean;
  defaultConcurrency: number;
  maxRetries: number;
  defaultDpi: number;
}
