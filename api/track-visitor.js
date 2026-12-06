const SUPABASE_URL = "https://cnrpialsgpkeowqybmur.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable__vGDkXenHxwVBGUtCIjyNg_TjLjt-AZ";

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const visitorId = body && body.visitor_id;
    if (typeof visitorId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitorId)) {
      return res.status(400).json({ error: "Invalid visitor id" });
    }

    // These location headers are injected by Vercel from the request IP.
    // We intentionally do not store the IP address or precise coordinates.
    const countryCode = String(req.headers["x-vercel-ip-country"] || "").slice(0, 2).toUpperCase() || null;
    const regionCode = String(req.headers["x-vercel-ip-country-region"] || "").slice(0, 3).toUpperCase() || null;
    const lastPage = typeof body.last_page === "string" && /^\/[a-zA-Z0-9_./-]{0,170}$/.test(body.last_page) ? body.last_page : null;

    const response = await fetch(SUPABASE_URL + "/rest/v1/rpc/track_site_visitor", {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: "Bearer " + SUPABASE_ANON_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        p_visitor_id: visitorId,
        p_country_code: countryCode,
        p_region_code: regionCode,
        p_last_page: lastPage
      })
    });

    if (!response.ok) {
      const detail = await response.text();
      console.error("Visitor tracking failed:", response.status, detail.slice(0, 300));
      return res.status(502).json({ error: "Could not record visit" });
    }

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Visitor tracking error:", error);
    return res.status(500).json({ error: "Visitor tracking unavailable" });
  }
};
