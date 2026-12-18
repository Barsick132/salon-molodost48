// Public fields rendered by the Worker for each route, also returned to the SPA.
export interface SeoMetadata {
  title: string;
  description: string;
  canonical: string | null;
  image: string | null;
  siteName: string;
  structuredData: object | null;
  robots: string;
  siteVerification: string | null;
}
