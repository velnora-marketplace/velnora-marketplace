const fs = require('fs');
const path = require('path');

const SUPABASE_URL = 'https://cnrpialsgpkeowqybmur.supabase.co';
const SUPABASE_KEY = 'sb_publishable__vGDkXenHxwVBGUtCIjyNg_TjLjt-AZ';
const SITE = 'https://velnora-marketplace.vercel.app';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
}

function safeImage(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.href : '';
  } catch (_) {
    return '';
  }
}

function updateTag(html, id, attribute, value) {
  const tags = html.match(/<(?:meta|link)[^>]*>/gi) || [];
  const tag = tags.find(item => item.includes('id="' + id + '"'));
  if (!tag) return html;
  const attrPattern = new RegExp(attribute + '="[^"]*"', 'i');
  const replacement = attribute + '="' + escapeHtml(value) + '"';
  const updated = attrPattern.test(tag)
    ? tag.replace(attrPattern, replacement)
    : tag.replace(/>$/, ' ' + replacement + '>');
  return html.replace(tag, updated);
}

function salePrice(product) {
  const start = product.sale_starts_at ? Date.parse(product.sale_starts_at) : NaN;
  const end = product.sale_ends_at ? Date.parse(product.sale_ends_at) : NaN;
  const sale = Number(product.sale_price);
  const base = Number(product.price) || 0;
  return product.sale_price !== null && product.sale_price !== undefined &&
    product.sale_price !== '' && Number.isFinite(sale) && sale >= 0 && sale < base &&
    Number.isFinite(start) && Number.isFinite(end) && Date.now() >= start && Date.now() < end
    ? sale : base;
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    return res.end('Method Not Allowed');
  }

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const id = String(rawId || '');
  if (!/^[0-9]{1,18}$/.test(id)) {
    res.statusCode = 404;
    return res.end('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>المنتج غير متاح | VELNORA</title><h1>المنتج غير متاح</h1><a href="/">العودة إلى المتجر</a></html>');
  }

  try {
    const response = await fetch(
      SUPABASE_URL + '/rest/v1/products?select=id,name,description,price,sale_price,sale_starts_at,sale_ends_at,image_url,stock,active,approval_status&id=eq.' + encodeURIComponent(id) + '&active=eq.true&approval_status=eq.approved&limit=1',
      { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY } }
    );
    if (!response.ok) throw new Error('Product lookup failed: ' + response.status);
    const rows = await response.json();
    if (!Array.isArray(rows) || !rows.length) {
      res.statusCode = 404;
      return res.end('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>المنتج غير متاح | VELNORA</title><h1>هذا المنتج غير متاح حاليًا</h1><a href="/">العودة إلى المتجر</a></html>');
    }

    const product = rows[0];
    const name = String(product.name || 'منتج VELNORA').trim();
    const title = name + ' | VELNORA Egypt Marketplace';
    const description = String(product.description || ('تسوق ' + name + ' من VELNORA في مصر.'))
      .replace(/\s+/g, ' ').slice(0, 155);
    const url = SITE + '/product.html?id=' + encodeURIComponent(product.id);
    const image = safeImage(product.image_url) || (SITE + '/');
    const price = salePrice(product);
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name,
      description,
      image: safeImage(product.image_url) ? [image] : undefined,
      sku: String(product.id),
      brand: { '@type': 'Brand', name: 'VELNORA Egypt Marketplace' },
      offers: {
        '@type': 'Offer',
        url,
        priceCurrency: 'EGP',
        price: String(price),
        availability: Number(product.stock) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        itemCondition: 'https://schema.org/NewCondition'
      }
    };

    const templatePath = path.join(process.cwd(), 'product-template.html');
    let html = fs.readFileSync(templatePath, 'utf8');
    const titleStart = html.indexOf('<title>');
    const titleEnd = html.indexOf('</title>', titleStart);
    if (titleStart !== -1 && titleEnd !== -1) {
      html = html.slice(0, titleStart) + '<title>' + escapeHtml(title) + '</title>' + html.slice(titleEnd + 8);
    }
    html = updateTag(html, 'seoDescription', 'content', description);
    html = updateTag(html, 'ogTitle', 'content', title);
    html = updateTag(html, 'ogDescription', 'content', description);
    html = updateTag(html, 'ogImage', 'content', image);
    html = updateTag(html, 'ogUrl', 'content', url);
    html = updateTag(html, 'canonicalUrl', 'href', url);
    html = updateTag(html, 'productRobots', 'content', 'index,follow');
    const breadcrumbSchema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: 'المنتجات', item: SITE + '/#products' },
        { '@type': 'ListItem', position: 3, name, item: url }
      ]
    };
    const safeSchema = JSON.stringify(schema).split('<').join(String.fromCharCode(92) + 'u003c');
    const safeBreadcrumb = JSON.stringify(breadcrumbSchema).split('<').join(String.fromCharCode(92) + 'u003c');
    html = html.replace('</head>', '<script type="application/ld+json" id="productJsonLd">' +
      safeSchema + '</script><script type="application/ld+json" id="breadcrumbJsonLd">' +
      safeBreadcrumb + '</script></head>');

    res.statusCode = 200;
    if (req.method === 'HEAD') return res.end();
    return res.end(html);
  } catch (error) {
    console.error('VELNORA server-rendered product page failed:', error);
    res.setHeader('Retry-After', '60');
    res.statusCode = 503;
    return res.end('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>تعذر تحميل المنتج | VELNORA</title><h1>تعذر تحميل المنتج مؤقتًا</h1><a href="/">العودة إلى المتجر</a></html>');
  }
};
