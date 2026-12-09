# 🌾 Bharathi Krushi Seva Kendra – Agriculture Consultancy Web Application

A full-stack, responsive web application and consultancy management system designed specifically for **Krushi Seva Kendras**, agrochemical retailers, and agricultural consultants in India.

---

## 🌟 Key Modules & Features Implemented

### 1. 🏢 Admin Dashboard
- **Branding Header**: Displays Krushi Seva Kendra Logo, Shop Name, Owner Name, and Tagline.
- **Consultancy Metrics**:
  - **Active Farmers Count**: Live count of registered farmers.
  - **Active Plots Count**: Total supervised farm plots.
  - **Total Area Under Consultancy**: Real-time aggregated area accurately calculated and displayed in **Acre and Guntha** ($1\text{ Acre} = 40\text{ Guntha}$).
- **Today's Scheduled Sprays**: Automatic feed showing all sprays scheduled for today across all farmers' plots based on their planting/sowing dates, with **1-Click WhatsApp advisory dispatch**.

### 2. ⚙️ Side Menu 1: General Master
- **A. Company / Shop Name**: Manage shop name, tagline, mobile, official WhatsApp number, email, address, license number, and GSTIN.
- **B. Year Master**: Add and toggle active financial/agriculture years (e.g., `2026–27`, `2027–28`).
- **C. Unit Master**: Units for chemicals and fertilizers (`ml`, `ltr`, `gm`, `kg`, `bag`).
- **D. Login Settings**: Change Admin Email ID and Password.
- **E. Location Master**: Admins can manually add states, districts, talukas,
  and villages in order, and delete entries. Deleting a parent location also
  deletes its child locations. New farmer registration uses cascading
  dropdowns for the saved locations.

### 3. 💊 Side Menu 2: Medicine Master
- **A. Medicine Company**: Add and manage manufacturers (Syngenta, Bayer, UPL, Dhanuka, BASF, FMC, Sumitomo, etc.).
- **B. Medicine Categories**: Fungicide, Bactericides, Chemical Insecticides, Organic Insecticides, Acaricides, Nematicides, Organic Fungicides, Growth Hormones / Nutrients.
- **C. Medicine Master**: Add, edit, delete, and search medicines (Liquid / Powder / Granules, Company, Category, Unit).
- **D. Fertilizer Master**: Add, edit, delete, and search fertilizers (10:26:26, DAP, 12:61:00, 00:52:34, 13:00:45, Calcium Nitrate, Urea) with application methods.

### 4. 🚿 Side Menu 3: Spray Master / Schedule Master
- Standard crop-wise spray schedules (Tomato, Sugarcane, Ginger, Watermelon, etc.).
- Defines Day (e.g. Day 4, Day 10), Time (Morning/Evening), Medicine, Quantity, Unit, Water Required, and Notes.
- **Master Rule**: Edits made here update the standard master template only.

### 5. 🌾 Side Menu 4: Fertilizer Schedule Master
- Crop-wise fertilizer schedules.
- Defines Day, Growth Stage (Basal, Vegetative, Flowering, Fruit setting), Fertilizer, Quantity, Unit, Method (Drip, Broadcasting, Soil drenching), and Notes.

### 6. 👨‍🌾 Side Menu 5: Farmer Master & Multi-Plot Management
- **Add Farmer**:
  - Personal Info: Full Name, Mobile, WhatsApp, Opening Balance Type (Credit / Debit), Opening Balance (₹), Registration Date.
  - Location Info: State $\rightarrow$ District $\rightarrow$ Taluka $\rightarrow$ Village cascading selection.
  - Website Login: Username & Password for the farmer.
  - Admins can update a farmer's login ID and mobile number, and reset their password from the farmer profile; leaving the new password blank keeps the current password.
  - Admins can save a farmer's Aadhaar number and upload a profile photo while adding a farmer or later from the individual farmer profile. Aadhaar is encrypted at rest and shown only as its last four digits to admins; the photo is shown to that farmer in their panel.
  - Profile photos accept JPG, PNG, or WebP files. Larger photos are resized and compressed to fit the 1 MB limit before being stored with the application database state. Admins can update or remove a farmer's photo from the farmer details page.
  - **Multiple Plots**: Add multiple plots per farmer (e.g. Plot 1: Sugarcane 2 Acre, Plot 2: Ginger 20 Guntha).
  - **Automatic Master Cloning**: Automatically initializes and clones the standard master spray and fertilizer schedules for each new plot based on the Sowing Date!

### 7. 🎯 Personalized Schedule Customization Logic (Core Feature)
- **The Golden Rule**: When the Admin edits or swaps a medicine/fertilizer for a specific farmer (e.g., changing Medicine A to Medicine B due to a field disease), **only that farmer's plot schedule is updated**.
- The Master Schedule remains completely unchanged for all other farmers.
- Admin can customize: Day, Medicine, Quantity, Water volume, Timing, or Add/Delete days.
- One-click **"Reset from Master Template"** button available if re-sync is ever required.

### 8. 📅 Admin-Controlled Progressive Schedule Release
- Admins can release a crop schedule in day ranges for an individual farmer and plot.
- Set Days is the cumulative released limit: extending Day 25 to Day 35 releases only Day 26–35.
- Farmer schedule responses hide unreleased days; progress and append-only extension history are stored with the application database.
- Released schedules become completed when the crop reaches the final released day. The farmer sees an in-panel completion notice, and completed schedules are highlighted for admins to extend.
- Farmer/plot schedule progress is separate and does not change the master template.
- Farmer and admin plot pages show a day-by-day timeline with dates and completed/today/upcoming status; unreleased days and their details are not returned by the plot timeline API.
- Admins can save a note for any released day; farmers see it on that day's timeline and in the dashboard notifications on the scheduled day.
- Changes to a released farmer-specific spray/fertilizer schedule, admin notes, and newly released days appear in the farmer dashboard's recent schedule updates.
- The backend calculates the crop day from the schedule start date using the India calendar date.

### 9. 💬 1-Click WhatsApp Advisory Integration
- "Send to WhatsApp" button on any scheduled day.
- Pre-fills professional, structured advisory text in regional language / English:
  - Farmer Name, Crop, Plot Area
  - Day & Time (Morning / Evening)
  - Medicine & Dosage Quantity
  - Water Required
  - Crucial Notes & Weather Warnings
  - Kendra Name & Helpline
- Uses zero-cost `wa.me` deep linking: opens WhatsApp Web or WhatsApp mobile app directly.

### 10. 🔔 Dated Schedule Reminders
- Admins assign an exact calendar date to personalized spray and fertilizer entries in the farmer's profile.
- The Farmer Panel shows activities on their scheduled date and lists upcoming activities with their dates.
- For a Marathi WhatsApp reminder, an admin can click **Send WhatsApp** beside a schedule. WhatsApp opens with a prepared message; the admin reviews and sends it manually.
- This simple mode does not require WhatsApp Business API credentials, templates, database setup, or a scheduled job.

### 11. 📱 Farmer Panel (Mobile-First)
- Secure, read-only login for farmers using their Username & Password.
- Farmer and admin sessions are restored when the app is reopened and expire after 30 days; logging out ends the session immediately.
- The sixth dashboard card opens the AI Farming Assistant for personalized crop and schedule questions.
- Strict data privacy: Farmers see **only their own plots and schedules**.
- **Today's Schedule Highlight**: Displays today's active spray or fertilizer requirement prominently.
- **My Plots**: Open a plot card to view its own day-wise timeline and schedule details.
- **Released Timeline**: Browse completed, today's, and upcoming released days with spray/fertilizer details.
- **Bilingual**: Toggle between **English** and **मराठी (Marathi)** with one click.

Admins can open a farmer's plot timeline to view or customize an individual released day. The existing per-plot edit API keeps these changes separate from the master schedule. The admin dashboard also summarizes progress for each released plot.

Schedule completion is surfaced in the farmer panel and admin dashboard. WhatsApp remains a manual, review-before-send action; no automatic WhatsApp delivery is configured.

### 12. 📔 Farmer Farm Diary
- Farmers open the existing Farm Diary dashboard from their panel to record plot-specific activities, products, quantities, costs, notes, and optional photos.
- Daily entries calculate total expense on the server from product, labour, and other expenses. Farmers can search, filter, sort, edit, and delete their own records.
- Expense cards, a six-month chart, plot/crop summaries, and season-wise reports are calculated from each farmer's records. Reports can be printed or saved as PDF through the browser print dialog.
- Farmers can attach JPG, PNG, or WebP photos. Larger photos are resized and compressed to fit the 1 MB limit. Photo data is stored with diary entries in the application's existing database state (local JSON for development and Supabase JSONB for persistent deployments); it is returned only through the authenticated farmer/admin diary API.
- Admins can view a farmer's diary history read-only from that farmer's Admin Panel profile.

### 13. 🌦️ Farmer Local Weather
- The Farmer Panel Weather card opens a five-day local forecast with current temperature, feels-like temperature, humidity, wind, and rain outlook.
- By default, the app resolves the farmer's saved village using Open-Meteo; farmers can optionally request device location through the browser. Device coordinates are not saved.
- Weather requests are authenticated and proxied through the server. Forecasts are approximate; farmers should check field conditions before spraying or irrigating.

### 14. 📈 Daily Market Rates
- Admins manually save crop, variety, state, district, date, price unit (kg or tonne), minimum/maximum/modal prices, and notes. Rates can be saved as private drafts or published to all farmers; published records are retained for history and can be corrected.
- Farmers can view only published rates, filter by crop/district/date (and by market for older records that include one), compare historical daily rates, and view crop-wise modal price trends. Today's rates are never substituted with an older date.
- Publishing a rate adds an update to the Farmer Panel notifications. Admin APIs are protected by the existing Admin session; farmer rate reads require that farmer's authenticated session.

---

## 🔑 Demo Login Credentials

The app starts with fictional demo data. The local JSON database at
`src/data/krushi_db.json` is ignored by Git so farmer and shop records are not
uploaded with the source. Do not deploy with the demo passwords below; change
them and configure real shop details securely before deployment.

### Admin Dashboard (प्रशासक)
- **URL**: `/login` (Switch to "Admin" tab)
- **Email**: `admin@krushi.com`
- **Password**: `admin123`

### Farmer Panel (शेतकरी)
- **URL**: `/login` (Switch to "Farmer Login" tab)
- **Farmer 1**: Username: `ramesh` | Password: `1234` *(Plots: Sugarcane 2 Acre, Ginger 20 Guntha)*
- **Farmer 2**: Username: `suresh` | Password: `1234` *(Plot: Tomato 1 Acre 20 Guntha - has a spray scheduled today!)*

---

## 🚀 How to Run Locally

```bash
# 1. Install dependencies (if not already installed)
npm install

# 2. Run the development server
npm run dev

# 3. Open in your browser
http://localhost:3000
```

## ☁️ Vercel Deployment with Supabase

Local development uses the JSON file only when `SUPABASE_URL` and both supported
Supabase key variables are unset. When `SUPABASE_URL` and either
`SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` are configured, local
development also uses Supabase. Vercel deployments require Supabase because
serverless deployments do not provide persistent writable application files.

The Capacitor `server.url` must point to the same stable production origin used
by the website. The app makes relative `/api/...` requests, so a different
Vercel deployment URL can connect it to another deployment and database
configuration. After changing `server.url`, run `npx cap sync android` and
rebuild/reinstall the Android app.

1. In the Supabase SQL Editor, create the private application-state table:

   ```sql
   create table if not exists public.krushi_app_state (
     id integer primary key check (id = 1),
     state jsonb not null
   );

   alter table public.krushi_app_state enable row level security;
   revoke all on table public.krushi_app_state from anon, authenticated;
   grant select, insert, update on table public.krushi_app_state to service_role;
   ```

2. In the Vercel project settings, add these environment variables for each
   deployment environment you use:
   - `SUPABASE_URL`: the Project URL from Supabase.
   - `SUPABASE_SECRET_KEY` (recommended): a server-only secret API key from
     Supabase API Keys settings. Keep it secret; do not use a `NEXT_PUBLIC_`
     variable or commit it to source control.
   - `SUPABASE_SERVICE_ROLE_KEY` (legacy): supported for existing deployments
     during migration. Prefer `SUPABASE_SECRET_KEY` for new deployments.
   - `ADMIN_SESSION_SECRET` (recommended): a long, random secret used to sign
     the HttpOnly admin session cookie.
   - `FARMER_SESSION_SECRET` (recommended): a long, random secret used to sign
     farmer session cookies.
   - `ADMIN_INITIAL_PASSWORD` (required when initializing a production database
     or replacing the built-in `admin123` demo password): a unique password of
     at least 12 characters. `ADMIN_INITIAL_EMAIL` optionally sets the initial
     production admin email. Keep these values server-only.
   - `FARMER_DATA_ENCRYPTION_KEY` (required to save Aadhaar numbers): a
     randomly generated 32-byte key encoded as 64 hexadecimal characters.
     Keep it secret and stable; never use a `NEXT_PUBLIC_` variable or commit it
     to source control. Set the same variable in `.env.local` for local
     development. Losing this key makes saved Aadhaar values unrecoverable.

   Keep configured session secrets stable across deployments. Rotating a
   configured session secret or the Supabase API key can require users to log
   in again. A random signing secret is also stored with the application
   database and rotated when a password is changed, invalidating existing
   sessions.
   Admin and farmer passwords are stored as scrypt hashes. Existing plaintext
   passwords are migrated automatically the first time the database is read;
   the production demo admin password is replaced with `ADMIN_INITIAL_PASSWORD`
   and the built-in demo farmer accounts are removed. A password change
   invalidates existing sessions. New admin and farmer passwords must contain
   at least 8 characters.
3. On first access, the app initializes an empty application-state table with
   its built-in starter data.

   Starter/demo records are only inserted when the application-state row does
   not exist. Deleting a farmer or plot is persistent; deleted demo records are
   not automatically restored on later requests.

If database-backed API routes return HTTP 500, inspect Vercel Function Logs for
`Supabase REST request failed` or `Supabase REST request did not receive a
response`. The logs include the HTTP status and Supabase error code/message
without logging the project URL or service-role key. Verify that the
`krushi_app_state` table exists and that the server-only
`SUPABASE_SERVICE_ROLE_KEY` has the documented table permissions.

The app does not automatically migrate existing records from a local JSON file
or an earlier deployment. Import any records you need to keep into Supabase
before switching production traffic.

### AI Assistant Configuration

The AI assistant stores conversations in the Supabase tables defined in
`supabase/migrations/20261127_ai_assistant.sql`. Apply that migration in the
Supabase SQL Editor before using the AI chat. Configure these server-only
environment variables locally in `.env.local` and in Vercel:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (recommended; server-only) or the legacy
  `SUPABASE_SERVICE_ROLE_KEY`
- `AI_API_KEY`
- `AI_API_BASE_URL` (optional; defaults to `https://api.openai.com/v1`)
- `AI_MODEL` (optional; defaults to `gpt-4o-mini`)

Never expose the Supabase secret or AI provider key through a `NEXT_PUBLIC_`
variable. Farmers must consent before their farm context is sent to the
configured AI provider.

### Farmer Annual Subscriptions

The optional farmer membership is an annual INR plan. Its initial price is
₹500; administrators can change the centrally stored price for future orders.
The website and Android app use the same subscription records and payment APIs
through the configured production backend.

Subscription access is verified on the server. Farmers can still log in, view
membership/payment history, renew, and contact the consultancy after expiry.
Protected farmer APIs require an active subscription; administrator APIs are
not subscription-gated. Expiry never deletes farmer profiles, plots, schedules,
diary entries, or payment history. An active renewal starts at the current
expiry date; a renewal after expiry starts at the captured payment time.

Before enabling subscriptions:

1. Review and apply `supabase/migrations/20261205_farmer_subscriptions.sql` and
   `supabase/migrations/20261207_free_subscription_duration.sql` and
   `supabase/migrations/20261207190446_revoke_free_access.sql` and
   `supabase/migrations/20261209_admin_subscription_cancellation.sql` manually
   to the intended Supabase project. The app does not apply migrations. These
   migrations add private service-role-only tables and functions; they do not
   modify or delete existing farmer data.
2. Subscription storage uses `SUPABASE_URL` and its server-side key by default.
   To use a separate Supabase project, set `PAYMENT_SUPABASE_URL` and
   `PAYMENT_SUPABASE_SECRET_KEY` (or the legacy
   `PAYMENT_SUPABASE_SERVICE_ROLE_KEY`) from `.env.example`. Configure these
   locally and in Vercel as needed.
   Razorpay key ID, key secret, and webhook secret must remain server-side.
   Never use `NEXT_PUBLIC_` for a credential. The key ID is returned only to an
   authenticated farmer when creating an order.
3. Configure a Razorpay webhook to
   `https://<your-production-domain>/api/subscription/webhook` and subscribe to
   `payment.captured`, `payment.authorized`, and `payment.failed`. Set the
   webhook signing secret as `RAZORPAY_WEBHOOK_SECRET`. Payment signatures are
   checked and Razorpay is queried server-side; only a captured payment
   activates access. Repeated webhooks and payment verification calls do not
   extend a subscription more than once.
4. Configure an approved WhatsApp Cloud API message template using the selected
   `WHATSAPP_SUBSCRIPTION_LANGUAGE`. The template body must accept two text
   parameters: farmer name and expiry date. The default language is Marathi
   (`mr`); use an approved English template and set `en` if preferred. Add
   `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
   `WHATSAPP_GRAPH_API_VERSION`, and `WHATSAPP_SUBSCRIPTION_TEMPLATE`. Missing
   credentials or invalid phone numbers are recorded as failed deliveries; the
   app does not report a WhatsApp send as successful unless the Cloud API
   accepts it.
5. Set a random `CRON_SECRET` in Vercel. `vercel.json` schedules the daily job
   at 03:00 UTC (08:30 India time). The job claims due reminders safely and
   records in-app and WhatsApp delivery attempts. In-app reminders are shown in
   each farmer's subscription page.
6. Configure Razorpay test credentials and a test webhook before accepting
   live payments. Verify the whole checkout/capture/refund/support workflow
   using Razorpay's test mode. Apply the migration and deploy only after
   reviewing and approving those operational changes.

Administrators can search/filter farmer access, review payment and manual-grant
audit history, export a CSV, change the annual plan price, and grant/extend a
subscription with a required audit reason from **Farmer Subscriptions**. They
can also cancel any active subscription immediately from the farmer list.
Cancellation requires an audit reason, ends access immediately, and does not
issue a refund or delete payment/farmer records. The separate **Free access**
revocation action preserves any earlier paid access period. Price changes
affect new orders only; existing orders retain their recorded amount.
`npm test` runs the focused session, access, cancellation, and signature tests. The
database-level renewal/idempotency checks are in
`supabase/tests/farmer_subscriptions.sql`; run them only against an isolated
test database after applying the migration there. The script uses a transaction
and rolls its synthetic records back.

---

## 🛠️ Technology Stack
- **Framework**: Next.js 16 (App Router, React 19, TypeScript)
- **Styling**: Tailwind CSS v4 with custom responsive design
- **Icons**: Lucide React
- **Storage / Database**: Local JSON file for development; Supabase JSONB storage for persistent Vercel deployments
- **WhatsApp Integration**: Manual `wa.me` links with prepared Marathi messages
