// The colours of the map: one hue, from low to high.
const RAMP = {
  light: ['#dfe2f2', '#b9c0e3', '#929cd1', '#6b77bb', '#4752a0', '#28327a'],
  dark: ['#2b3052', '#404a80', '#5966ad', '#7a87cf', '#a3ade9', '#d5dbfb'],
};
export const UNKNOWN = { light: '#efece5', dark: '#26272a' };

const stepOf = (value, limits) => limits.filter((limit) => value >= limit).length;

export const rampColors = (limits, theme) => {
  const colors = RAMP[theme];
  const first = Math.floor((colors.length - limits.length - 1) / 2);

  return colors.slice(first, first + limits.length + 1);
};

export const rampColor = (value, limits, theme) => rampColors(limits, theme)[stepOf(value, limits)];
