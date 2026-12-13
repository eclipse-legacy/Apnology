# Apnology

Apnology is a JavaScript Next.js e-commerce MVP for Bangladesh, based on `Ecommerce_System_Requirements_Analysis_SRS.docx.txt`.

## What is implemented

- Responsive storefront, Firestore-backed product detail pages, category and sale-price filters, search, and cursor pagination
- Firebase email/password registration with required email verification, sign-in, and password reset
- Browser-persistent cart; current prices and stock are reloaded before checkout
- Authenticated and guest cash-on-delivery checkout with server-calculated totals, stock checks, atomic inventory decrement, and idempotent order creation
- Customer profile and up to five saved delivery addresses, password updates, order history, status tracking, and eligible order cancellation
- Reauthenticated self-service account deletion; order records are retained with customer details and UID-based links anonymized
- Verified email is required for account features and signed-in checkout; guest checkout remains available
- Role-protected admin catalog, inventory, percentage discounts, and order workflows; Super Admin-configurable Inside/Outside Dhaka delivery fees
- Up to eight product images, uploaded through short-lived, staff-authorized Cloudflare R2 URLs and shown in a product gallery
- Firestore rules deny all direct client reads and writes; the server uses Firebase Admin credentials
- Audit records for product, order, delivery-setting, and bootstrap role changes

## Local setup

Use Node.js 20.9 or newer.

1. Create a Firebase project. Enable Email/Password in Firebase Authentication and create a Cloud Firestore database.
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

## Server and hosting

The trusted API currently uses Next.js Node.js Route Handlers with Firebase Admin and the AWS S3-compatible R2 SDK. Run it on a Node.js-compatible Next.js host. The SRS proposes Cloudflare Workers/OpenNext; a Cloudflare Worker deployment has **not** been configured or verified for these Node.js API routes. Before deploying there, validate the chosen OpenNext adapter and Firebase Admin compatibility or move these APIs to a dedicated Worker.

Add platform-level rate limiting for public and authenticated API routes before production. Hosting, a public domain, HTTPS, monitoring, and Firebase/R2 credentials are not configured in this repository.

## Remaining SRS work

This covers the core must-have shopping and order-management slice, not every SRS release. Returns/refunds, sales analytics and exports, reviews, notifications, theme customization, audit-log viewing, and a Super Admin UI for account/role management remain to be built. Staff roles can currently be assigned with the trusted CLI script. Account suspension and production rate limiting also need completion before a production launch.
