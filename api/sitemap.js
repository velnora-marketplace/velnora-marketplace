const SUPABASE_URL = 'https://cnrpialsgpkeowqybmur.supabase.co';
const SUPABASE_KEY = 'sb_publishable__vGDkXenHxwVBGUtCIjyNg_TjLjt-AZ';
const SITE = 'https://velnora-marketplace.vercel.app';

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  try {
    const headers = { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY };
    const [productsResponse, sellersResponse] = await Promise.all([
      fetch(SUPABASE_URL + '/rest/v1/products?select=id,created_at,updated_at&active=eq.true&approval_status=eq.approved&order=created_at.desc&limit=5000', { headers }),
      fetch(SUPABASE_URL + '/rest/v1/sellers?select=id&status=eq.approved&limit=2000', { headers })
    ]);
    if (!productsResponse.ok || !sellersResponse.ok) throw new Error('Unable to read public catalog');
    const [products, sellers] = await Promise.all([productsResponse.json(), sellersResponse.json()]);
    const urls = [
      { loc: SITE + '/', priority: '1.0', changefreq: 'daily' },
      { loc: SITE + '/about.html', priority: '0.5', changefreq: 'monthly' },
      ...products.map(p => ({ loc: SITE + '/product.html?id=' + encodeURIComponent(p.id), priority: '0.8', changefreq: 'daily', lastmod: p.updated_at || p.created_at })),
      ...sellers.map(s => ({ loc: SITE + '/store.html?id=' + encodeURIComponent(s.id), priority: '0.6', changefreq: 'weekly' }))
    ];
    const xml = '<?xml version="1.0" encoding="UTF-8"?>' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      urls.map(u => '<url><loc>' + u.loc + '</loc>' +
        (u.lastmod ? '<lastmod>' + new Date(u.lastmod).toISOString() + '</lastmod>' : '') +
        '<changefreq>' + u.changefreq + '</changefreq><priority>' + u.priority + '</priority></url>').join('') +
      '</urlset>';
    res.statusCode = 200;
    res.end(xml);
  } catch (error) {
    res.statusCode = 503;
    res.end('<?xml version="1.0" encoding="UTF-8"?><error>Sitemap temporarily unavailable</error>');
  }
};
