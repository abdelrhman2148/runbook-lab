// Affiliate links live ONLY here. Leave `url` empty until the owner has an approved account.
// While `url` is empty, <AffiliateLink> renders plain text (no link), and no affiliate notice is shown.
// After adding a real URL, set `enabled: true`.
//
// How to get each URL:
//  - digitalocean: apply via https://www.digitalocean.com/affiliates (CJ). Use the deep-link generated in CJ.
//  - cloudways:    apply via https://www.cloudways.com/en/web-hosting-affiliate-program.php
export interface Affiliate {
  name: string;
  url: string; // PASTE REAL TRACKING URL HERE (do not commit placeholders that look real)
  enabled: boolean;
  blurb: string;
}

export const AFFILIATES: Record<string, Affiliate> = {
  digitalocean: {
    name: 'DigitalOcean',
    url: '', // e.g. https://www.jdoqocy.com/click-XXXXXXX-XXXXXXXX  (from CJ)
    enabled: false,
    blurb: 'Simple cloud VMs, managed Kubernetes and App Platform.',
  },
  cloudways: {
    name: 'Cloudways',
    url: '', // e.g. https://www.cloudways.com/en/?id=XXXXXX
    enabled: false,
    blurb: 'Managed cloud hosting on DigitalOcean, AWS or Google Cloud.',
  },
};

export const anyAffiliateEnabled = () =>
  Object.values(AFFILIATES).some((a) => a.enabled && a.url.startsWith('https://'));
