// src/hooks/usePageMeta.js
import { useEffect } from 'react';
import { BRAND_NAME, getCanonicalUrl } from '../config/site';
import { DEFAULT_OG_IMAGE } from '../config/seo';

const DEFAULT_TITLE = `${BRAND_NAME} | Verified Flag Football Rankings & Recruiting`;
const DEFAULT_DESCRIPTION =
  'The Standard for Verified Flag Football Rankings & Recruiting. Powered by DNA Athletics.';

export const usePageMeta = ({
  title,
  description,
  ogTitle,
  ogDescription,
  ogImage,
  canonicalPath,
  robots,
  jsonLd,
} = {}) => {
  const serializedJsonLd = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    const resolvedTitle = title || DEFAULT_TITLE;
    const resolvedDescription = description || DEFAULT_DESCRIPTION;
    const resolvedOgTitle = ogTitle || resolvedTitle;
    const resolvedOgDescription = ogDescription || resolvedDescription;
    const resolvedOgImage = ogImage || DEFAULT_OG_IMAGE;
    const resolvedPath =
      canonicalPath || (typeof window !== 'undefined' ? window.location.pathname : '/');
    const canonicalHref = getCanonicalUrl(resolvedPath);

    document.title = resolvedTitle;

    const setMeta = (selector, attrName, attrValue, content) => {
      let el = document.querySelector(selector);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrValue);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    setMeta('meta[name="description"]', 'name', 'description', resolvedDescription);
    setMeta('meta[property="og:title"]', 'property', 'og:title', resolvedOgTitle);
    setMeta('meta[property="og:description"]', 'property', 'og:description', resolvedOgDescription);
    setMeta('meta[property="og:url"]', 'property', 'og:url', canonicalHref);
    setMeta('meta[property="og:image"]', 'property', 'og:image', resolvedOgImage);
    setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', resolvedOgTitle);
    setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', resolvedOgDescription);
    setMeta('meta[name="twitter:image"]', 'name', 'twitter:image', resolvedOgImage);

    const existingRobots = document.querySelector('meta[name="robots"]');
    if (robots) {
      setMeta('meta[name="robots"]', 'name', 'robots', robots);
    } else if (existingRobots) {
      existingRobots.remove();
    }

    let canonicalEl = document.querySelector('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonicalHref);

    const existingJsonLd = document.querySelector('script[data-rushline-jsonld="true"]');
    if (serializedJsonLd) {
      const scriptEl = existingJsonLd || document.createElement('script');
      scriptEl.setAttribute('type', 'application/ld+json');
      scriptEl.setAttribute('data-rushline-jsonld', 'true');
      scriptEl.textContent = serializedJsonLd;
      if (!existingJsonLd) {
        document.head.appendChild(scriptEl);
      }
    } else if (existingJsonLd) {
      existingJsonLd.remove();
    }

    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [title, description, ogTitle, ogDescription, ogImage, canonicalPath, robots, serializedJsonLd]);
};
