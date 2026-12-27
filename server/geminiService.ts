import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type {
  AIAnalysis,
  AssetCollection,
  EditingOperationPlan,
  EditingPlan,
  EditingProfile,
  PhotoAsset,
  Project,
} from '../src/types/studio.ts';
import { createAnalysisPreviewBase64 } from './imageEngine.ts';

const ANALYSIS_MODEL = process.env.GEMINI_ANALYSIS_MODEL?.trim() || 'gemini-helium';
const GENERATIVE_MODEL = process.env.GEMINI_IMAGE_MODEL?.trim() || '';

let sharedAi: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!sharedAi) {
    sharedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedAi;
}

export function isGeminiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export function getGeminiRuntimeInfo() {
  return {
    configured: isGeminiConfigured(),
    analysisModel: ANALYSIS_MODEL,
    generativeImageModel: GENERATIVE_MODEL || null,
    generativeEditingAvailable: Boolean(isGeminiConfigured() && GENERATIVE_MODEL),
  };
}

const CollectionEnum = z.enum([
  'Bride',
  'Groom',
  'Couple Portraits',
  'Family Portraits',
  'Friends',
  'Group Photographs',
  'Ceremony Moments',
  'Stage Photographs',
  'Candid Moments',
  'Decorations',
  'Venue Photographs',
  'Unclassified',
]);

const DetectedRegionSchema = z.object({
  label: z.string().max(80),
  category: z.enum([
    'face',
    'person',
    'jewellery',
    'religious_object',
    'cultural_decor',
    'clutter',
    'background_distraction',
  ]),
  box: z.object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    w: z.number().min(0.01).max(1),
    h: z.number().min(0.01).max(1),
  }),
  removalAllowed: z.boolean(),
  reason: z.string().max(200),
});

const GeminiAnalysisResponseSchema = z.object({
  confidence: z.number().min(0).max(1),
  eventLabelGuess: z.string().max(80),
  collection: CollectionEnum,
  quality: z.object({
    exposure: z.enum(['underexposed', 'slightly_underexposed', 'balanced', 'slightly_overexposed', 'overexposed']),
    highlightClipping: z.enum(['none', 'mild', 'severe']),
    shadowDetail: z.enum(['crushed', 'limited', 'good']),
    whiteBalance: z.enum(['cool_cast', 'warm_cast', 'green_cast', 'magenta_cast', 'neutral']),
    contrast: z.enum(['flat', 'balanced', 'harsh']),
    saturation: z.enum(['muted', 'natural', 'oversaturated']),
    sharpness: z.enum(['soft', 'acceptable', 'sharp']),
    motionBlur: z.enum(['none', 'mild', 'noticeable']),
    noise: z.enum(['low', 'moderate', 'high']),
    composition: z.enum(['weak', 'good', 'strong']),
    faceVisibility: z.enum(['none', 'partial', 'clear']),
    faceSharpness: z.enum(['n/a', 'soft', 'sharp']),
    printSuitability: z.enum(['excellent', 'good', 'caution', 'unsuitable']),
  }),
  detectedIssues: z.array(z.string().max(180)).max(12),
  recommendations: z.array(z.string().max(200)).max(12),
  detectedRegions: z.array(DetectedRegionSchema).max(16),
  albumCandidate: z.boolean(),
  albumScore: z.number().min(1).max(100),
  notes: z.string().max(400),
});

const ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    confidence: { type: 'number' },
    eventLabelGuess: { type: 'string' },
    collection: {
      type: 'string',
      enum: [
        'Bride',
        'Groom',
        'Couple Portraits',
        'Family Portraits',
        'Friends',
        'Group Photographs',
        'Ceremony Moments',
        'Stage Photographs',
        'Candid Moments',
        'Decorations',
        'Venue Photographs',
        'Unclassified',
      ],
    },
    quality: {
      type: 'object',
      properties: {
        exposure: { type: 'string', enum: ['underexposed', 'slightly_underexposed', 'balanced', 'slightly_overexposed', 'overexposed'] },
        highlightClipping: { type: 'string', enum: ['none', 'mild', 'severe'] },
        shadowDetail: { type: 'string', enum: ['crushed', 'limited', 'good'] },
        whiteBalance: { type: 'string', enum: ['cool_cast', 'warm_cast', 'green_cast', 'magenta_cast', 'neutral'] },
        contrast: { type: 'string', enum: ['flat', 'balanced', 'harsh'] },
        saturation: { type: 'string', enum: ['muted', 'natural', 'oversaturated'] },
        sharpness: { type: 'string', enum: ['soft', 'acceptable', 'sharp'] },
        motionBlur: { type: 'string', enum: ['none', 'mild', 'noticeable'] },
        noise: { type: 'string', enum: ['low', 'moderate', 'high'] },
        composition: { type: 'string', enum: ['weak', 'good', 'strong'] },
        faceVisibility: { type: 'string', enum: ['none', 'partial', 'clear'] },
        faceSharpness: { type: 'string', enum: ['n/a', 'soft', 'sharp'] },
        printSuitability: { type: 'string', enum: ['excellent', 'good', 'caution', 'unsuitable'] },
      },
      required: [
        'exposure',
        'highlightClipping',
        'shadowDetail',
        'whiteBalance',
        'contrast',
        'saturation',
        'sharpness',
        'motionBlur',
        'noise',
        'composition',
        'faceVisibility',
        'faceSharpness',
        'printSuitability',
      ],
    },
    detectedIssues: { type: 'array', items: { type: 'string' } },
    recommendations: { type: 'array', items: { type: 'string' } },
    detectedRegions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          category: {
            type: 'string',
            enum: ['face', 'person', 'jewellery', 'religious_object', 'cultural_decor', 'clutter', 'background_distraction'],
          },
          box: {
            type: 'object',
            properties: {
              x: { type: 'number' },
              y: { type: 'number' },
              w: { type: 'number' },
              h: { type: 'number' },
            },
            required: ['x', 'y', 'w', 'h'],
          },
          removalAllowed: { type: 'boolean' },
          reason: { type: 'string' },
        },
        required: ['label', 'category', 'box', 'removalAllowed', 'reason'],
      },
    },
    albumCandidate: { type: 'boolean' },
    albumScore: { type: 'number' },
    notes: { type: 'string' },
  },
  required: [
    'confidence',
    'eventLabelGuess',
    'collection',
    'quality',
    'detectedIssues',
    'recommendations',
    'detectedRegions',
    'albumCandidate',
    'albumScore',
    'notes',
  ],
};

function enforceSafetyRulesOnRegions(
  regions: z.infer<typeof DetectedRegionSchema>[],
): z.infer<typeof DetectedRegionSchema>[] {
  const PROTECTED = new Set(['face', 'person', 'jewellery', 'religious_object', 'cultural_decor']);
  return regions.map((region) => {
    if (PROTECTED.has(region.category)) {
      return {
        ...region,
        removalAllowed: false,
        reason: `Protected subject (${region.category.replace('_', ' ')}): automatic removal permanently blocked.`,
      };
    }
    return region;
  });
}

export function buildEditingPlanFromAnalysis(analysis: AIAnalysis, asset: PhotoAsset): EditingPlan {
  const ops: EditingOperationPlan[] = [];

  if (analysis.quality.exposure !== 'balanced') {
    ops.push({
      type: 'exposure_correction',
      priority: analysis.quality.exposure === 'underexposed' || analysis.quality.exposure === 'overexposed' ? 'high' : 'medium',
      tier: 1,
      enabled: true,
      rationale: `Exposure assessed as ${analysis.quality.exposure.replace('_', ' ')}. Deterministic recovery preserves highlights.`,
      params: { highlightProtection: analysis.quality.highlightClipping !== 'none' },
    });
  } else {
    ops.push({
      type: 'exposure_correction',
      priority: 'low',
      tier: 1,
      enabled: true,
      rationale: 'Balanced exposure; apply only subtle style-profile normalization.',
      params: { highlightProtection: true },
    });
  }

  ops.push({
    type: 'white_balance',
    priority: analysis.quality.whiteBalance === 'neutral' ? 'low' : 'high',
    tier: 1,
    enabled: true,
    rationale: `White balance assessed as ${analysis.quality.whiteBalance.replace('_', ' ')} with skin-tone safety clamping.`,
    params: { preserveNaturalSkin: true },
  });

  ops.push({
    type: 'contrast_tone',
    priority: analysis.quality.contrast === 'balanced' ? 'low' : 'medium',
    tier: 1,
    enabled: true,
    rationale: `Contrast is ${analysis.quality.contrast}; adjust midtone curve conservatively.`,
    params: {},
  });

  ops.push({
    type: 'colour_consistency',
    priority: 'medium',
    tier: 1,
    enabled: true,
    rationale: 'Align colour mood gently with the project album anchor without homogenizing lighting.',
    params: {},
  });

  ops.push({
    type: 'noise_reduction',
    priority: analysis.quality.noise === 'high' ? 'high' : analysis.quality.noise === 'moderate' ? 'medium' : 'low',
    tier: 1,
    enabled: analysis.quality.noise !== 'low',
    rationale: `Measured noise level is ${analysis.quality.noise}.`,
    params: {},
  });

  ops.push({
    type: 'sharpening',
    priority: analysis.quality.sharpness === 'soft' ? 'high' : 'medium',
    tier: 1,
    enabled: true,
    rationale: `Sharpness is ${analysis.quality.sharpness}; apply texture-safe unsharp masking.`,
    params: { skinSafe: true },
  });

  const faceCount = analysis.detectedRegions.filter((r) => r.category === 'face').length;
  ops.push({
    type: 'face_aware_retouch',
    priority: faceCount > 0 ? 'medium' : 'low',
    tier: 2,
    enabled: faceCount > 0,
    rationale:
      faceCount > 0
        ? `Apply non-generative local clarity to ${faceCount} detected face region(s). Facial geometry, age, and skin tone strictly preserved.`
        : 'No face regions detected for selective local clarity.',
    params: { identityPreservation: true, faceCount },
  });

  const clutterCount = analysis.detectedRegions.filter((r) => r.removalAllowed).length;
  if (clutterCount > 0) {
    ops.push({
      type: 'object_removal_review',
      priority: 'low',
      tier: 3,
      enabled: false,
      rationale: `${clutterCount} removable distraction region(s) flagged for optional review. Automatic generative removal disabled unless configured.`,
      params: { candidateRegions: clutterCount },
    });
  }

  return {
    assetId: asset.id,
    version: 1,
    generatedAt: new Date().toISOString(),
    operations: ops,
    identityPreservation: true,
    generativeEditingAllowed: false,
    summary: `${ops.filter((o) => o.enabled).length} active deterministic & face-aware operation(s) planned for "${asset.filename}".`,
  };
}

export async function analyzePhotoWithGemini(
  project: Project,
  asset: PhotoAsset,
): Promise<{ analysis: AIAnalysis; editingPlan: EditingPlan }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets to run Gemini visual analysis.',
    );
  }

  const preview = await createAnalysisPreviewBase64(asset.ownerId, asset.projectId, asset);

  const systemInstruction = `You are a senior wedding photography post-production specialist and colour scientist.
Analyze the provided photograph accurately and objectively using the project context and measured pixel metrics.
Respect these absolute rules:
1. Do NOT assume religious customs based solely on visual appearance; use the user-provided event category (${project.eventCategory}, ${project.eventTradition}) together with visible context.
2. Do NOT infer real names or personal relationships.
3. For detectedRegions, return normalized bounding boxes (x, y, w, h between 0 and 1).
4. Set removalAllowed=false strictly for all face, person, jewellery, religious_object, and cultural_decor regions. Only clutter or obvious temporary background distractions may set removalAllowed=true.
5. Never suggest skin whitening, facial reshaping, or identity alteration.
6. Return strictly valid JSON matching the requested schema.`;

  const promptText = `Analyze this photograph for project "${project.name}" (Event: ${project.eventCategory}, Tradition context: ${project.eventTradition}).
Measured metrics from original image:
- Resolution: ${asset.metadata.width}×${asset.metadata.height}px
- Mean luminance (0-255): ${asset.metadata.meanLuminance}
- Shadow clipping: ${asset.metadata.shadowClipPct}%
- Highlight clipping: ${asset.metadata.highlightClipPct}%
- RGB averages: R=${asset.metadata.avgR}, G=${asset.metadata.avgG}, B=${asset.metadata.avgB} (cast delta: ${asset.metadata.colorCastDelta})
- Contrast stddev: ${asset.metadata.contrastStdDev}
- Sharpness index: ${asset.metadata.sharpnessEstimate}
- ISO: ${asset.metadata.iso ?? 'unknown'}, Aperture: ${asset.metadata.aperture ?? 'unknown'}, Shutter: ${asset.metadata.shutterSpeed ?? 'unknown'}.

Evaluate exposure, white balance, sharpness, noise, composition, face visibility, background distractions, print suitability, album candidacy score (1-100), and normalized bounding boxes for faces, people, cultural objects, and any removable background clutter.`;

  const interaction = await ai.interactions.create({
    model: ANALYSIS_MODEL,
    system_instruction: systemInstruction,
    input: [
      { type: 'image', mime_type: preview.mimeType, data: preview.base64 },
      { type: 'text', text: promptText },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: ANALYSIS_JSON_SCHEMA,
    },
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error(`Gemini returned an empty analysis response (status: ${interaction.status ?? 'unknown'}).`);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini analysis output could not be parsed as valid JSON.');
  }

  const validated = GeminiAnalysisResponseSchema.parse(parsedJson);
  const safeRegions = enforceSafetyRulesOnRegions(validated.detectedRegions);

  const analysis: AIAnalysis = {
    assetId: asset.id,
    source: 'gemini-helium',
    analyzedAt: new Date().toISOString(),
    confidence: Number(validated.confidence.toFixed(2)),
    eventLabelGuess: validated.eventLabelGuess,
    collection: validated.collection as AssetCollection,
    quality: validated.quality,
    detectedIssues: validated.detectedIssues,
    recommendations: validated.recommendations,
    detectedRegions: safeRegions,
    albumCandidate: validated.albumCandidate,
    albumScore: Math.round(validated.albumScore),
    identityPreservation: true,
    generativeEditingAllowed: false,
    notes: validated.notes,
  };

  const editingPlan = buildEditingPlanFromAnalysis(analysis, asset);
  return { analysis, editingPlan };
}

const ProfileInferenceSchema = z.object({
  exposureBias: z.number().min(-1.2).max(1.2),
  contrast: z.number().min(0.8).max(1.4),
  temperatureShift: z.number().min(-0.6).max(0.6),
  tintShift: z.number().min(-0.6).max(0.6),
  saturation: z.number().min(0.75).max(1.4),
  sharpening: z.number().min(0.2).max(2.0),
  vignette: z.number().min(0).max(0.35),
  preserveNaturalSkin: z.boolean(),
  referenceSummary: z.string().max(400),
});

export async function inferEditingProfileFromPair(
  originalBase64: string,
  originalMime: string,
  editedBase64: string,
  editedMime: string,
  category: string,
): Promise<Omit<EditingProfile, 'id' | 'ownerId' | 'name' | 'description' | 'createdAt' | 'updatedAt'>> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured. Cannot infer style profile from reference photographs.');
  }

  const interaction = await ai.interactions.create({
    model: ANALYSIS_MODEL,
    system_instruction:
      'Compare the first image (original unedited wedding photograph) and the second image (professionally edited target reference). Infer conservative photographic grading parameters in JSON. Never suggest artificial skin whitening.',
    input: [
      { type: 'image', mime_type: originalMime, data: originalBase64 },
      { type: 'image', mime_type: editedMime, data: editedBase64 },
      {
        type: 'text',
        text: `Compare the BEFORE (image 1) and AFTER (image 2) for the editing category "${category}". Estimate exposureBias (-1.2 to 1.2), contrast (0.8 to 1.4), temperatureShift (-0.6 cool to +0.6 warm), tintShift (-0.6 green to +0.6 magenta), saturation (0.75 to 1.4), sharpening (0.2 to 2.0), vignette (0 to 0.35), preserveNaturalSkin (boolean), and referenceSummary.`,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          exposureBias: { type: 'number' },
          contrast: { type: 'number' },
          temperatureShift: { type: 'number' },
          tintShift: { type: 'number' },
          saturation: { type: 'number' },
          sharpening: { type: 'number' },
          vignette: { type: 'number' },
          preserveNaturalSkin: { type: 'boolean' },
          referenceSummary: { type: 'string' },
        },
        required: [
          'exposureBias',
          'contrast',
          'temperatureShift',
          'tintShift',
          'saturation',
          'sharpening',
          'vignette',
          'preserveNaturalSkin',
          'referenceSummary',
        ],
      },
    },
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) throw new Error('Gemini returned empty response while analyzing style references.');
  const validated = ProfileInferenceSchema.parse(JSON.parse(rawText));

  return {
    category,
    exposureBias: Number(validated.exposureBias.toFixed(2)),
    contrast: Number(validated.contrast.toFixed(2)),
    temperatureShift: Number(validated.temperatureShift.toFixed(2)),
    tintShift: Number(validated.tintShift.toFixed(2)),
    saturation: Number(validated.saturation.toFixed(2)),
    sharpening: Number(validated.sharpening.toFixed(2)),
    vignette: Number(validated.vignette.toFixed(2)),
    preserveNaturalSkin: validated.preserveNaturalSkin,
    referenceSummary: validated.referenceSummary,
  };
}
