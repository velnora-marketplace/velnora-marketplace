const SUPABASE_URL = 'https://cnrpialsgpkeowqybmur.supabase.co';
const SUPABASE_KEY = 'sb_publishable__vGDkXenHxwVBGUtCIjyNg_TjLjt-AZ';
const SITE = 'https://velnora-marketplace.vercel.app';

async function readPublicRows(path) {
  const response = await fetch(SUPABASE_URL + path, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: 'Bearer ' + SUPABASE_KEY
    }
  });

  if (!response.ok) {
    throw new Error('Supabase sitemap query failed with status ' + response.status);
  }

  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Supabase sitemap query returned an invalid response');
  }

  return data;
}

function validLastmod(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : '<lastmod>' + date.toISOString() + '</lastmod>';
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');

  try {
    const [products, sellers] = await Promise.all([
      readPublicRows('/rest/v1/products?select=id,category,created_at,updated_at&active=eq.true&approval_status=eq.approved&order=created_at.desc&limit=5000'),
      readPublicRows('/rest/v1/sellers?select=id,created_at&status=eq.approved&limit=2000')
    ]);

    const categoryPages = [
      { key: 'fashion', path: '/category-fashion.html' },
      { key: 'beauty', path: '/category-beauty.html' },
      { key: 'accessories', path: '/category-accessories.html' },
      { key: 'lifestyle', path: '/category-lifestyle.html' }
    ];
    const liveCategories = new Set(products.map(product => String(product.category || '').toLowerCase()));
    const urls = [
      { loc: SITE + '/', priority: '1.0', changefreq: 'daily' },
      { loc: SITE + '/about.html', priority: '0.6', changefreq: 'monthly' },
      { loc: SITE + '/brand-profile.html', priority: '0.8', changefreq: 'monthly' },
      { loc: SITE + '/why-velnora.html', priority: '0.8', changefreq: 'monthly' },
      ...categoryPages
        .filter(category => liveCategories.has(category.key))
        .map(category => ({ loc: SITE + category.path, priority: '0.7', changefreq: 'weekly' })),
      ...products
        .filter(product => product && product.id !== undefined && product.id !== null)
        .map(product => ({
          loc: SITE + '/product.html?id=' + encodeURIComponent(product.id),
          priority: '0.8',
          changefreq: 'daily',
          lastmod: product.updated_at || product.created_at
        })),
      ...sellers
        .filter(seller => seller && seller.id !== undefined && seller.id !== null)
        .map(seller => ({
          loc: SITE + '/store.html?id=' + encodeURIComponent(seller.id),
          priority: '0.6',
          changefreq: 'weekly',
          lastmod: seller.created_at
        }))
    ];

    const xml = '<?xml version="1.0" encoding="UTF-8"?>' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      urls.map(url =>
        '<url><loc>' + url.loc + '</loc>' +
        validLastmod(url.lastmod) +
        '<changefreq>' + url.changefreq + '</changefreq>' +
        '<priority>' + url.priority + '</priority></url>'
      ).join('') +
      '</urlset>';

    res.statusCode = 200;
    res.end(xml);
  } catch (error) {
    console.error('VELNORA sitemap generation failed:', error);
    res.setHeader('Retry-After', '300');
    res.statusCode = 503;
    res.end('<?xml version="1.0" encoding="UTF-8"?><error>Sitemap temporarily unavailable. Please retry.</error>');
  }
};
