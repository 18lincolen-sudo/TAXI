import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { HelmetProvider } from 'react-helmet-async';
import { Route, Routes } from 'react-router-dom';
import { StaticRouter } from 'react-router-dom/server.js';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const siteUrl = 'https://taxi-pro-il.netlify.app';
const routeModules = [
  ['/about', '/pages/About.tsx', 'About'],
  ['/services', '/pages/Services.tsx', 'Services'],
  ['/compare', '/pages/CompareTaxis.tsx', 'CompareTaxis'],
  ['/faq', '/pages/FAQ.tsx', 'FAQ'],
  ['/blog', '/pages/Blog.tsx', 'Blog']
];

const escapeXml = value => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&apos;');

export async function prerenderPassenger(outputDirectory = path.resolve(root, 'dist', 'passenger')) {
  const previousPwaSetting = process.env.TAXI_DISABLE_PWA;
  process.env.TAXI_DISABLE_PWA = 'true';
  let vite;

  try {
    vite = await createServer({
      configFile: path.resolve(root, 'vite.config.ts'),
      mode: 'passenger',
      root,
      server: { middlewareMode: true },
      appType: 'custom',
      logLevel: 'error'
    });
    const templatePath = path.resolve(outputDirectory, 'index.html');
    const template = await readFile(templatePath, 'utf8');
    if (!template.includes('<!-- PASSENGER_SEO_START -->') || !template.includes('<!-- PASSENGER_SEO_END -->')) {
      throw new Error('Passenger HTML is missing the SEO head markers.');
    }
    if (!template.includes('<!-- PASSENGER_ROOT_START -->') || !template.includes('<!-- PASSENGER_ROOT_END -->')) {
      throw new Error('Passenger HTML is missing the pre-rendered root markers.');
    }

    const pages = [];
    for (const [route, modulePath, exportName] of routeModules) {
      const pageModule = await vite.ssrLoadModule(modulePath);
      pages.push([route, pageModule[exportName]]);
    }

    const blogModule = await vite.ssrLoadModule('/data/blogArticles.ts');
    const blogPostModule = await vite.ssrLoadModule('/pages/BlogPost.tsx');
    const i18nModule = await vite.ssrLoadModule('/config/passengerI18n.tsx');
    const blogArticles = blogModule.blogArticles;
    for (const article of blogArticles) {
      if (!/^[a-z0-9-]+$/.test(article.slug)) {
        throw new Error(`Unsafe passenger blog slug: ${article.slug}`);
      }
      pages.push([`/blog/${article.slug}`, blogPostModule.BlogPost]);
    }

    const sitemapPaths = ['/', ...pages.map(([route]) => route)];
    const sitemap = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...sitemapPaths.map(route => `  <url><loc>${escapeXml(`${siteUrl}${route === '/' ? '/' : route}`)}</loc></url>`),
      '</urlset>',
      ''
    ].join('\n');
    await writeFile(path.resolve(outputDirectory, 'sitemap.xml'), sitemap, 'utf8');

    for (const [route, Page] of pages) {
      const helmetContext = {};
      const page = route.startsWith('/blog/')
        ? React.createElement(
            Routes,
            null,
            React.createElement(Route, { path: '/blog/:slug', element: React.createElement(Page) })
          )
        : React.createElement(Page);
      const element = React.createElement(
        HelmetProvider,
        { context: helmetContext },
        React.createElement(
          StaticRouter,
          { location: route },
          React.createElement(i18nModule.PassengerI18nProvider, null, page)
        )
      );
      const body = renderToString(element);
      const helmet = helmetContext.helmet;
      if (!helmet?.title?.toString() || !helmet?.link?.toString().includes('rel="canonical"')) {
        throw new Error(`Passenger route ${route} did not render a title and canonical URL.`);
      }
      const seoHead = [
        helmet.title.toString(),
        helmet.meta.toString(),
        helmet.link.toString(),
        helmet.script.toString()
      ].filter(Boolean).join('\n');
      const pageHtml = template
        .replace(/<!-- PASSENGER_SEO_START -->[\s\S]*?<!-- PASSENGER_SEO_END -->/, seoHead)
        .replace(/<!-- PASSENGER_ROOT_START -->[\s\S]*?<!-- PASSENGER_ROOT_END -->/, body);

      const relativeOutput = route === '/' ? 'index.html' : path.join(route.slice(1), 'index.html');
      const routeOutput = path.resolve(outputDirectory, relativeOutput);
      if (!routeOutput.startsWith(`${path.resolve(outputDirectory)}${path.sep}`) && routeOutput !== templatePath) {
        throw new Error(`Passenger route escaped its output directory: ${route}`);
      }
      await mkdir(path.dirname(routeOutput), { recursive: true });
      await writeFile(routeOutput, pageHtml, 'utf8');
    }

    const rootHtml = template
      .replace('<!-- PASSENGER_SEO_START -->', '')
      .replace('<!-- PASSENGER_SEO_END -->', '')
      .replace('<!-- PASSENGER_ROOT_START -->', '')
      .replace('<!-- PASSENGER_ROOT_END -->', '');
    await writeFile(templatePath, rootHtml, 'utf8');

    return { outputDirectory, pages: pages.length };
  } finally {
    if (vite) await vite.close();
    if (previousPwaSetting === undefined) delete process.env.TAXI_DISABLE_PWA;
    else process.env.TAXI_DISABLE_PWA = previousPwaSetting;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outputDirectory = process.argv[2] ? path.resolve(process.argv[2]) : undefined;
  const result = await prerenderPassenger(outputDirectory);
  console.info(`Pre-rendered ${result.pages} passenger content pages and generated sitemap.xml in ${result.outputDirectory}`);
}
