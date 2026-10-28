import React from 'react';
import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';

const PASSENGER_SITE_URL = 'https://taxi-pro-il.netlify.app';

interface SeoMetaProps {
  title: string;
  description: string;
  canonicalUrl?: string;
  type?: 'website' | 'article' | 'profile';
  imageUrl?: string;
  schemaData?: Record<string, unknown>;
}

export const SeoMeta: React.FC<SeoMetaProps> = ({
  title,
  description,
  canonicalUrl,
  type = 'website',
  imageUrl,
  schemaData
}) => {
  const { pathname } = useLocation();
  const finalTitle = title.includes('TAXIPRO') ? title : `${title} | TAXIPRO`;
  const defaultImage = `${PASSENGER_SITE_URL}/branding/taxipro-og-image.png`;
  const ogImg = imageUrl || defaultImage;
  const canonicalPath = new URL(canonicalUrl || pathname, PASSENGER_SITE_URL).pathname.replace(/\/+$/, '') || '/';
  const finalCanonicalUrl = `${PASSENGER_SITE_URL}${canonicalPath}`;
  
  const defaultSchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${PASSENGER_SITE_URL}/#organization`,
        "name": "TAXIPRO",
        "url": `${PASSENGER_SITE_URL}/`,
        "logo": {
          "@type": "ImageObject",
          "url": `${PASSENGER_SITE_URL}/branding/taxipro-logo-flat.svg`,
          "contentUrl": `${PASSENGER_SITE_URL}/branding/taxipro-logo-flat.svg`
        }
      },
      {
        "@type": "WebSite",
        "@id": `${PASSENGER_SITE_URL}/#website`,
        "url": `${PASSENGER_SITE_URL}/`,
        "name": "TAXIPRO",
        "inLanguage": "he-IL"
      },
      {
        "@type": "WebPage",
        "@id": `${finalCanonicalUrl}#webpage`,
        "url": finalCanonicalUrl,
        "name": finalTitle,
        "description": description,
        "isPartOf": { "@id": `${PASSENGER_SITE_URL}/#website` },
        "inLanguage": "he-IL"
      },
      ...(schemaData ? [schemaData] : [])
    ]
  };

  return (
    <Helmet>
      {/* Core SEO Meta Tags */}
      <title>{finalTitle}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={finalCanonicalUrl} />

      {/* Direct AI / Bot instructions for Snippet Previews */}
      <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />

      {/* Open Graph / Facebook / WhatsApp */}
      <meta property="og:type" content={type} />
      <meta property="og:url" content={finalCanonicalUrl} />
      <meta property="og:title" content={finalTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={ogImg} />
      {ogImg === defaultImage && <meta property="og:image:type" content="image/png" />}
      {ogImg === defaultImage && <meta property="og:image:width" content="1200" />}
      {ogImg === defaultImage && <meta property="og:image:height" content="630" />}
      {ogImg === defaultImage && <meta property="og:image:alt" content="TAXIPRO — נסיעות חכמות, יחד ובקלות" />}
      <meta property="og:site_name" content="TAXIPRO ישראל" />
      <meta property="og:locale" content="he_IL" />

      {/* Twitter Cards */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:url" content={finalCanonicalUrl} />
      <meta name="twitter:title" content={finalTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={ogImg} />
      {ogImg === defaultImage && <meta name="twitter:image:alt" content="TAXIPRO — נסיעות חכמות, יחד ובקלות" />}

      {/* JSON-LD Schema.org Data */}
      <script type="application/ld+json">
        {JSON.stringify(defaultSchema)}
      </script>
    </Helmet>
  );
};
