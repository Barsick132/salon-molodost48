import { z } from 'zod';

// Use the same crop anchors in both editors and their public previews.
export const PhotoFocus = z
  .enum([
    'left top',
    'center top',
    'right top',
    'left center',
    'center',
    'right center',
    'left bottom',
    'center bottom',
    'right bottom',
  ])
  .default('center');
export type PhotoFocus = z.infer<typeof PhotoFocus>;
