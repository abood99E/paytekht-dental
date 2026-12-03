// Paytekht Dental — connection settings.
// Leave the placeholders as they are to run in DEMO mode (in-browser sample clinic).
// `npm run setup` fills these in for production. The anon key is public by design:
// every table is protected by Row Level Security in the database.
window.PTD_CONFIG = {
  SUPABASE_URL: "https://YOUR-PROJECT-REF.supabase.co",
  SUPABASE_ANON_KEY: "YOUR-ANON-PUBLIC-KEY",
  // Web Push for "it's your turn" alerts on patients' phones (see supabase/functions/queue-push). Optional.
  VAPID_PUBLIC_KEY: "",
  // Paytekht sales WhatsApp for one-tap supply orders from Inventory → Forecast (e.g. "9647xxxxxxxxx"). Empty = copy the order instead.
  PAYTEKHT_ORDER_PHONE: "",
  APP_VERSION: "1.0.0",
};
