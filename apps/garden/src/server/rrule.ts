import umd from 'rrule';

/**
 * rrule ships its ESM build only through the bundler-only "module" field, so Node, tsx, vitest and the
 * esbuild server bundle all load its UMD build, where the default import is the whole library (the types
 * describe the ESM build, where it is RRule itself).
 */
export const { RRule } = umd as unknown as typeof import('rrule');
