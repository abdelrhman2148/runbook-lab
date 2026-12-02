// One place to rename the site. Change `name` and rebuild; nothing else is hard-coded.
export const SITE = {
  name: 'Runbook Lab', // working name; alternatives in PLAN.md
  tagline: 'DevOps how-tos where every command was actually run.',
  description:
    'Tested DevOps how-tos (Terraform, Bicep, GitHub Actions, Docker, Kubernetes) with the real command output, plus small free tools that run in your browser.',
  author: {
    name: 'Abdelrhman Fikri',
    role: 'DevOps Engineer',
    bio: 'I work as a DevOps engineer. I write about the infrastructure and CI/CD problems I run into, and I only publish steps I have actually executed.',
  },
  contactEmail: 'abdelrhmanfikri182017@gmail.com',
  language: 'en',
  // Set to a Search Console HTML-tag verification token once the site is live (leave '' until then).
  googleSiteVerification: 'gudnChs3H0I7Yho8pHocD0Eolg8m6OKLjdl-jqH28wk',
  // Analytics: none by default (privacy page says so). Add a privacy-friendly script only if you also update /privacy/.
  analyticsScriptUrl: '',
};
