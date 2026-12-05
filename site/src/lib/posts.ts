import { getCollection } from 'astro:content';
export async function getPosts() {
  const all = await getCollection('posts', (p) => !p.data.draft || process.env.PREVIEW_DRAFTS === '1')  // PREVIEW_DRAFTS=1 is for local review builds only;
  return all.sort((a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime());
}
