export interface StorageEstimateInfo {
  usage: number;
  quota: number;
  supported: boolean;
}

export async function getStorageEstimate(): Promise<StorageEstimateInfo> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { usage: 0, quota: 0, supported: false };
  }
  try {
    const estimate = await navigator.storage.estimate();
    return {
      usage: estimate.usage ?? 0,
      quota: estimate.quota ?? 0,
      supported: true,
    };
  } catch {
    return { usage: 0, quota: 0, supported: false };
  }
}
