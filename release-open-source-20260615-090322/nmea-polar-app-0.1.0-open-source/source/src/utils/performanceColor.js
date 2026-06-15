export function performanceClass(performancePercent) {
  const value = Number(performancePercent);
  if (!Number.isFinite(value)) return 'unknown';
  if (value >= 100) return 'excellent';
  if (value >= 95) return 'good';
  if (value >= 90) return 'warning';
  if (value >= 80) return 'poor';
  return 'bad';
}

export function performanceColor(performancePercent) {
  return {
    excellent: '#00c853',
    good: '#62d26f',
    warning: '#f59e0b',
    poor: '#ef4444',
    bad: '#7f1d1d',
    unknown: '#94a3b8'
  }[performanceClass(performancePercent)];
}
