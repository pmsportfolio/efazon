/**
 * Centralized SEO, Social Profile & Analytics Configuration for EFAZONE India Pvt Ltd
 * -------------------------------------------------------------------------------
 * Leave unverified fields as empty strings ('') until confirmed official values
 * are supplied. Empty fields MUST NOT be emitted into Organization.sameAs,
 * Organization.email, Organization.foundingDate, or analytics snippets.
 */

export const SITE_SEO_CONFIG = {
  // Update when a permanent custom domain is connected & verified
  productionOrigin: 'https://efazon-e.vercel.app',

  organization: {
    legalName: 'EFAZONE India Pvt Ltd',
    telephone: '+91-9856-668-822',
    // Verified Indian registered/branch address on homepage & footer
    address: {
      streetAddress: 'Ward No 6, Building No 586, Triprangode Village, Cheriyaparappur',
      addressLocality: 'Malappuram',
      addressRegion: 'Kerala',
      postalCode: '676108',
      addressCountry: 'IN',
    },
    // Pending verification — DO NOT use 2017 (2017 was only the business idea)
    foundingDate: '',
    // Pending verification — supply official company email when available
    email: '',
  },

  // Add ONLY verified official profile URLs; helper below builds Organization.sameAs
  socialProfiles: {
    facebook: 'https://www.facebook.com/p/Efazone-India-Pvt-Ltd-100089327104304/',
    instagram: 'https://www.instagram.com/efazoneofficial?cnvx=d2tuNjF6eHc2bWhj',
    linkedin: '',
    youtube: '',
  },

  // Pending supply — leave empty until real GA4 Measurement ID (e.g. G-XXXXXXXXXX) is provided
  analytics: {
    ga4MeasurementId: '',
  },
};

export function getVerifiedSameAsUrls(config = SITE_SEO_CONFIG) {
  const urls = Object.values(config?.socialProfiles || {})
    .map((u) => String(u || '').trim())
    .filter((u) => /^https:\/\//i.test(u));
  return Array.from(new Set(urls));
}
