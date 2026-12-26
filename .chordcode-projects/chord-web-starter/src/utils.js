export function calculateVelocity(completedPoints, sprints = 1) {
  if (sprints <= 0) {
    throw new RangeError('Sprints must be greater than zero.');
  }
  return Number((completedPoints / sprints).toFixed(2));
}

export function formatReleaseTag(major, minor, patch) {
  return `v${major}.${minor}.${patch}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('Sample velocity:', calculateVelocity(84, 4));
  console.log('Next release tag:', formatReleaseTag(1, 4, 2));
}