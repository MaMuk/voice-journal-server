export interface TranscriptionModel {
  id: string;
  label: string;
  description: string;
  recommendedFor?: string;
}

export const supportedModels: TranscriptionModel[] = [
  {
    id: 'base',
    label: 'base',
    description: 'fastest, lowest accuracy'
  },
  {
    id: 'small',
    label: 'small',
    description: 'lightweight'
  },
  {
    id: 'medium',
    label: 'medium',
    description: 'balanced'
  },
  {
    id: 'large-v3',
    label: 'large-v3',
    description: 'high accuracy'
  },
  {
    id: 'primeline/whisper-large-v3-turbo-german',
    label: 'primeline/whisper-large-v3-turbo-german',
    description: 'best for German (falls back to large-v3 if repo is not CT2-converted)',
    recommendedFor: 'de'
  }
];

export const defaultModelId = 'base';

export const isSupportedModel = (modelId: string): boolean => {
  return supportedModels.some((model) => model.id === modelId);
};

export const normalizeModel = (requestedModel: string | null | undefined, fallback = defaultModelId): string => {
  const model = (requestedModel ?? '').trim();
  if (model && isSupportedModel(model)) {
    return model;
  }
  return fallback;
};
