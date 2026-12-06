const SUPABASE_URL = "https://cnrpialsgpkeowqybmur.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable__vGDkXenHxwVBGUtCIjyNg_TjLjt-AZ";

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Vary", "Authorization");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const auth = String(req.headers.authorization || "");
  if (!auth.startsWith("Bearer ") || auth.length < 20) {
    return res.status(401).json({ error: "يلزم تسجيل الدخول لإجراء فحص الإدارة." });
  }
  try {
    const userResponse = await fetch(SUPABASE_URL + "/auth/v1/user", {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: auth }
    });
    if (!userResponse.ok) return res.status(401).json({ error: "انتهت جلسة الإدارة. سجّل الدخول مرة أخرى." });
    const user = await userResponse.json();
    const profileResponse = await fetch(SUPABASE_URL + "/rest/v1/profiles?select=role&id=eq." + encodeURIComponent(user.id), {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: auth }
    });
    if (!profileResponse.ok) return res.status(503).json({ error: "تعذر التحقق من صلاحية الإدارة." });
    const profiles = await profileResponse.json();
    if (!profiles.some(profile => profile.role === "admin")) return res.status(403).json({ error: "غير مصرح بإجراء فحص الإدارة." });

    const services = [
      { name: "قاعدة بيانات المنتجات", path: "/rest/v1/products?select=id&limit=1" },
      { name: "الطلبات", path: "/rest/v1/orders?select=id&limit=1" },
      { name: "حسابات المتاجر", path: "/rest/v1/sellers?select=id&limit=1" },
      { name: "رسائل دعم العملاء", path: "/rest/v1/support_messages?select=id&limit=1" }
    ];
    const checks = await Promise.all(services.map(async service => {
      try {
        const response = await fetch(SUPABASE_URL + service.path, {
          headers: { apikey: SUPABASE_ANON_KEY, Authorization: auth }
        });
        return response.ok
          ? { name: service.name, ok: true, detail: "قاعدة البيانات تستجيب ويمكن الوصول إلى الخدمة." }
          : { name: service.name, ok: false, detail: "تعذر الوصول إلى الخدمة (HTTP " + response.status + ")." };
      } catch (error) {
        return { name: service.name, ok: false, detail: "فشل الاتصال بخدمة قاعدة البيانات." };
      }
    }));
    return res.status(200).json({ ok: checks.every(check => check.ok), checked_at: new Date().toISOString(), checks });
  } catch (error) {
    console.error("Admin health check failed:", error);
    return res.status(503).json({ error: "تعذر إكمال فحص حالة الموقع مؤقتًا." });
  }
};
