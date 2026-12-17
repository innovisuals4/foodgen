import { GoogleGenAI } from '@google/genai';
import type { PantryItemRow } from './db.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface GeneratedRecipeRecommendation {
  id: string;
  title: string;
  cuisine: string;
  estimatedMinutes: number;
  targetTempC: number;
  summary: string;
  availableIngredients: Array<{
    name: string;
    quantity: string;
    location: string;
  }>;
  missingIngredients: Array<{
    name: string;
    quantity: string;
    manualInstruction: string;
  }>;
  machineOperations: Array<{
    operation: 'preheat_induction' | 'dispense_spice' | 'stir_arm' | 'simmer_hold';
    label: string;
    targetTempC: number;
    durationSeconds: number;
    stirSpeedRpm: number;
  }>;
}

export async function generateRecipeRecommendations(params: {
  pantryItems: PantryItemRow[];
  dietaryPreference: string;
  cravingNote: string;
}): Promise<GeneratedRecipeRecommendation[]> {
  const ai = getGeminiClient();

  const available = params.pantryItems
    .filter((item) => item.available === 1)
    .map((item) => `${item.name} (${item.quantity}, stored in ${item.location})`);

  const unavailable = params.pantryItems
    .filter((item) => item.available === 0)
    .map((item) => `${item.name} (needed: ${item.quantity}, currently missing)`);

  const prompt = `
You are FoodGen AI, the personal AI chef controlling a physical countertop FoodGen cooking machine.
Machine hardware capabilities:
- Top transparent carousel for dry spices and cooking oils (automated micro-dispensing)
- Stainless-steel induction pot with automated heating (40°C to 220°C)
- Motorized overhead stirring/mixing arm (0 to 120 RPM)
- Manual ingredient loading: FoodGen NEVER purchases, fetches, or loads fresh/missing ingredients automatically; the human user must manually add any missing ingredients into the stainless-steel pot before cooking begins.

Available ingredients currently detected in user's FoodGen machine & kitchen:
${available.length > 0 ? available.map((x) => `- ${x}`).join('\n') : '- None recorded yet'}

Ingredients explicitly marked missing/out-of-stock:
${unavailable.length > 0 ? unavailable.map((x) => `- ${x}`).join('\n') : '- None listed'}

User dietary preference: ${params.dietaryPreference || 'Balanced'}
User request / craving note: ${params.cravingNote || 'Suggest dishes making smart use of what is already available.'}

Return 3 realistic, cookable recipes suited to a one-pot countertop smart cooking machine (pastas, risottos, curries, sautes, soups, or stir-fries).
For each recipe:
- Put ingredients that match the user's available list into availableIngredients.
- Put any extra required ingredients not currently available into missingIngredients with a clear manualInstruction for the user to add them into the stainless-steel pot.
- Provide realistic machineOperations using ONLY the 4 supported operations: preheat_induction, dispense_spice, stir_arm, simmer_hold.
`;

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: prompt,
    system_instruction:
      'You are FoodGen AI Chef. Output strictly valid JSON matching the requested schema. Keep descriptions concise, accurate, and grounded in physical one-pot countertop cooking.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          recipes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                cuisine: { type: 'string' },
                estimatedMinutes: { type: 'integer' },
                targetTempC: { type: 'integer' },
                summary: { type: 'string' },
                availableIngredients: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      quantity: { type: 'string' },
                      location: { type: 'string' },
                    },
                    required: ['name', 'quantity', 'location'],
                  },
                },
                missingIngredients: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      quantity: { type: 'string' },
                      manualInstruction: { type: 'string' },
                    },
                    required: ['name', 'quantity', 'manualInstruction'],
                  },
                },
                machineOperations: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      operation: {
                        type: 'string',
                        enum: ['preheat_induction', 'dispense_spice', 'stir_arm', 'simmer_hold'],
                      },
                      label: { type: 'string' },
                      targetTempC: { type: 'integer' },
                      durationSeconds: { type: 'integer' },
                      stirSpeedRpm: { type: 'integer' },
                    },
                    required: ['operation', 'label', 'targetTempC', 'durationSeconds', 'stirSpeedRpm'],
                  },
                },
              },
              required: [
                'id',
                'title',
                'cuisine',
                'estimatedMinutes',
                'targetTempC',
                'summary',
                'availableIngredients',
                'missingIngredients',
                'machineOperations',
              ],
            },
          },
        },
        required: ['recipes'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('FoodGen AI did not return recipe recommendations.');
  }

  const parsed = JSON.parse(text) as { recipes?: GeneratedRecipeRecommendation[] };
  if (!Array.isArray(parsed.recipes) || parsed.recipes.length === 0) {
    throw new Error('FoodGen AI returned an unexpected recipe format.');
  }

  return parsed.recipes;
}
