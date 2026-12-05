import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string().max(70),
    description: z.string().min(80).max(170),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    tags: z.array(z.string()).min(1),
    draft: z.boolean().default(false),
    // Optional hero/social image: a file under public/media/<slug>/. Used as the og:image / social card and for cross-post covers. Shown above the post only if inPage is true (default false so the answer stays on the first screen).
    hero: z.object({ src: z.string().startsWith('/media/'), alt: z.string().min(10), width: z.number(), height: z.number(), inPage: z.boolean().default(false) }).optional(),
    // ids from src/data/products.ts: the author's own products matched to the topic (first = main match).
    products: z.array(z.string()).default([]),
    // Set (with a reason) ONLY when no product honestly fits this post.
    ctaNone: z.string().optional(),
    // ids from src/config/affiliates.ts. A box is rendered only for ones the owner has enabled.
    affiliates: z.array(z.string()).default([]),
    // Every post must say exactly what was run, where, and what was NOT tested.
    tested: z.object({
      date: z.coerce.date(),
      environment: z.string(),
      versions: z.array(z.string()).min(1),
      evidence: z.string(), // folder name under /evidence/
      notTested: z.string(),
    }),
  }),
});

export const collections = { posts };
