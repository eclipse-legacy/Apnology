# Apnology

Apnology is a JavaScript Next.js e-commerce MVP for Bangladesh, based on `Ecommerce_System_Requirements_Analysis_SRS.docx.txt`.

## What is implemented

- Responsive storefront, Firestore-backed product detail pages, category and sale-price filters, search, and cursor pagination
- Persistent light/dark theme with a responsive product grid that adapts card widths to available space
- Firebase email/password registration with required email verification, Google sign-in, and password reset
- Browser-persistent cart; current prices and stock are reloaded before checkout
- Authenticated and guest cash-on-delivery checkout with server-calculated totals, stock checks, atomic inventory decrement, and idempotent order creation
- Customer profile and up to five saved delivery addresses, password updates, order history, status tracking, and eligible order cancellation
- Reauthenticated self-service account deletion; retained orders, returns, refunds, and inventory activity are anonymized and rekeyed where needed
- Verified email is required for account features and signed-in checkout; guest checkout remains available
- Role-protected admin dashboard and catalog, inventory, percentage discounts, and paginated order management with status filters, tracking history, printable invoices, and bulk status updates; Super Admin-configurable Inside/Outside Dhaka delivery fees
- Inventory stock overview with low/out-of-stock alerts, product and variant adjustments, and movement history for orders, cancellations, and catalog edits
- Staff customer directory with contact details, saved profiles, recent order history, and multi-select account removal with linked-record anonymization
- Full-order return requests within seven days of delivery, with staff approval/rejection and manually recorded refunds; delivery fees are excluded and the app does not send payouts
- Optional wholesale prices and minimum quantities can be configured per product or variant; buyers explicitly choose normal retail or wholesale pricing, and both are verified against inventory at checkout
- Sales analytics with daily, weekly, monthly, and yearly views; equal-period comparisons; product/category performance; aggregate customer metrics; and a transparent 30-day forecast based on the prior 90-day daily average
- PDF (browser print), Excel workbook, and CSV analytics exports; staff-managed operating expenses and cost-price fields for products and purchasable variants
- Profit analytics use cost snapshots captured when an order is placed and subtract recorded operating expenses; older orders without cost snapshots are marked incomplete, and unrecorded taxes/fees/fulfilment costs are excluded
- Dashboard conversion metrics remain unavailable until storefront visitor analytics are configured
- Product management with editable categories and subcategories, product and purchasable variant SKU/barcode and cost tracking, featured products, archiving, and multi-select permanent removal guarded against pending or confirmed orders
- Variant-aware storefront, cart, checkout, inventory updates, and order history; variant stock is restored when an eligible order is cancelled
- Product reviews require a delivered purchase and staff moderation before publication; admin tools show best-selling products from non-cancelled order quantities
- Up to eight product images, uploaded through short-lived, staff-authorized Cloudflare R2 URLs and shown in a product gallery
- Firestore rules deny all direct client reads and writes; the server uses Firebase Admin credentials
- Audit records for product, category, review, order, delivery-setting, and bootstrap role changes

## Local setup

Use Node.js 20.9 or newer.

1. Create a Firebase project. Enable Email/Password and Google sign-in in Firebase Authentication and create a Cloud Firestore database.
2. Copy `.env.example` to `.env.local`. Set the `NEXT_PUBLIC_FIREBASE_*` values from Firebase project settings, `FIREBASE_PROJECT_ID`, and `FIREBASE_SERVICE_ACCOUNT_JSON` to the complete service-account JSON. The service-account JSON is privileged: keep it only in `.env.local` or a server secret manager. Never use a `NEXT_PUBLIC_` prefix for it.
3. Install dependencies and deploy the deny-by-default database rules and indexes:

   ```bash
   npm install
   npx firebase-tools login
   npm run firebase:deploy-rules -- --project YOUR_FIREBASE_PROJECT_ID
   ```

4. Seed the empty product catalog with editable starter products:

   ```bash
   npm run seed:products
   ```

   Seeding refuses to run if the `products` collection is not empty.

5. Start the app:

   ```bash
   npm run dev
   ```

6. Register through `/login`. In Firebase Console, find the new account's UID, then assign the first Super Admin role from this trusted local environment:

   ```bash
   npm run admin:set-role -- FIREBASE_USER_UID super_admin
   ```

   Assign `admin` to staff accounts in the same way. Role claims are managed server-side; users cannot grant themselves staff roles. After a role update, the user must sign in again.

## Cloudflare R2 image uploads

Create an R2 bucket and an S3 API token with access limited to that bucket. Set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, and `R2_PUBLIC_BASE_URL` in `.env.local`. `R2_PUBLIC_BASE_URL` must be an HTTPS public bucket/custom-domain base URL.

Configure bucket CORS to allow `PUT` from the exact storefront origins and allow the `Content-Type` request header. The app creates random object keys and 5-minute signed upload URLs, limited to JPEG, PNG, WebP, or AVIF files up to 8 MB each. Admins can attach up to eight images per product.

Products can have a 0–100% discount. The storefront, cart, and server-verified COD checkout use the rounded whole-BDT sale price; the original price and discount are retained in order snapshots. Customers choose Inside Dhaka or Outside Dhaka at checkout. Super Admins configure each delivery fee; defaults are ৳80 and ৳120 respectively, and delivery is charged on every order.

The admin catalog supports up to 50 products per page, category/subcategory maintenance, optional unique product and variant codes, featured placement, archiving, and permanent removal of selected products when no pending or confirmed order references them. Historical order, inventory, and review records remain after product removal. Customer removal deletes the selected accounts and anonymizes their linked orders, returns, refunds, reviews, and inventory activity. A product with variants takes its displayed base price from the lowest variant price and its inventory total from variant stock. Sales analytics use the `Asia/Dhaka` timezone, exclude cancelled orders, compare equal-length reporting periods, and show customer data only as aggregate counts. Legacy order lines without saved cost snapshots are excluded from complete profit totals. Firestore composite indexes are defined in `firestore.indexes.json`; deploy them before relying on category/subcategory filtered catalog queries.

## Server and hosting

The trusted API currently uses Next.js Node.js Route Handlers with Firebase Admin and the AWS S3-compatible R2 SDK. Run it on a Node.js-compatible Next.js host. The SRS proposes Cloudflare Workers/OpenNext; a Cloudflare Worker deployment has **not** been configured or verified for these Node.js API routes. Before deploying there, validate the chosen OpenNext adapter and Firebase Admin compatibility or move these APIs to a dedicated Worker.

Add platform-level rate limiting for public and authenticated API routes before production. Hosting, a public domain, HTTPS, monitoring, and Firebase/R2 credentials are not configured in this repository.

## Remaining SRS work

This covers the core must-have shopping and order-management slice, not every SRS release. Returns/refunds, financial sales exports, notifications, theme customization, audit-log viewing, and a Super Admin UI for account/role management remain to be built. Staff roles can currently be assigned with the trusted CLI script. Account suspension and production rate limiting also need completion before a production launch.
