export const renderPresets = {
  draft: { label: 'Draft', resolution: '640 × 400', samples: 4, bounces: 2 },
  balanced: { label: 'Balanced', resolution: '960 × 600', samples: 9, bounces: 3 },
  final: { label: 'Photographic', resolution: '800 × 500', samples: 16, bounces: 4 },
};

export const resolutions = ['640 × 400', '800 × 500', '960 × 600', '1200 × 750', '1600 × 1000', '2400 × 1500'];

export const cyclesPresets = {
  draft: { samples: 8, bounces: 3 },
  balanced: { samples: 32, bounces: 5 },
  final: { samples: 96, bounces: 8 },
};
