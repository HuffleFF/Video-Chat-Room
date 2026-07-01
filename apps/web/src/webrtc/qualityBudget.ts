import type { QualityTier } from '@video-chat-room/shared';

export interface TierParams {
  maxBitrate: number;
  scaleResolutionDownBy: number;
}

/** Параметры кодирования по тиру (scaleResolutionDownBy — от 720p-захвата). */
export const TIER_PARAMS: Record<QualityTier, TierParams> = {
  high: { maxBitrate: 1_200_000, scaleResolutionDownBy: 1 }, // 720p
  mid: { maxBitrate: 700_000, scaleResolutionDownBy: 1.5 }, // ~480p
  low: { maxBitrate: 400_000, scaleResolutionDownBy: 2 }, // ~360p
};

/** Общий потолок исходящего видео (сумма по всем senders). Тюнится. */
export const UPLINK_BUDGET = 2_000_000;

/** Порядок тиров для сравнения/понижения. */
export const TIER_RANK: Record<QualityTier, number> = { low: 0, mid: 1, high: 2 };
const LOWER: Record<QualityTier, QualityTier> = { high: 'mid', mid: 'low', low: 'low' };

/** Меньший (более низкий) из двух тиров. */
export function minTier(a: QualityTier, b: QualityTier): QualityTier {
  return TIER_RANK[a] <= TIER_RANK[b] ? a : b;
}

/** Дефолтный тир до прихода запроса от получателя — по числу исходящих потоков. */
export function defaultTier(peerCount: number): QualityTier {
  if (peerCount <= 1) return 'high';
  if (peerCount === 2) return 'mid';
  return 'low';
}

/**
 * Распределить исходящее видео под бюджет аплинка. Начинаем с запрошенных
 * получателями тиров и, пока сумма битрейтов превышает потолок, понижаем на
 * ступень самый высокий тир (тай-брейк по peerId — детерминизм). Пол — `low`.
 *
 * При одном пире (двое в комнате) ограничение не применяем: 720p всегда.
 */
export function allocate(
  requested: Map<string, QualityTier>,
  budget = UPLINK_BUDGET,
): Map<string, QualityTier> {
  const granted = new Map(requested);
  if (granted.size <= 1) return granted;

  const total = (): number => {
    let sum = 0;
    for (const tier of granted.values()) sum += TIER_PARAMS[tier].maxBitrate;
    return sum;
  };

  // Каждый пир понижается максимум на 2 ступени — жёсткая граница числа шагов.
  const maxSteps = granted.size * 2 + 1;
  for (let step = 0; step < maxSteps && total() > budget; step++) {
    let pickId: string | null = null;
    let pickRank = -1;
    for (const [id, tier] of granted) {
      if (tier === 'low') continue;
      const rank = TIER_RANK[tier];
      if (rank > pickRank || (rank === pickRank && pickId !== null && id < pickId)) {
        pickId = id;
        pickRank = rank;
      }
    }
    if (pickId === null) break; // всё уже на полу
    granted.set(pickId, LOWER[granted.get(pickId)!]);
  }
  return granted;
}
