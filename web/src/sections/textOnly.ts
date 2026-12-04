import { buildText } from './common';
import type { SectionModule } from './types';

/** Plain copy, full width: conclusions and limitations. */
export const textOnly: SectionModule = (ctx) => {
  const text = buildText(ctx, { cap: 40 });
  ctx.el.classList.add('single');
  text.setStatsVisible(true, false);
  return { update() { /* nothing animates */ } };
};
