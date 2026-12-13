# Apnology

A JavaScript Next.js storefront prototype based on the Apnology Software Requirements Specification.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Included in this first MVP slice

- Responsive storefront and seeded product collection
- Product search and category filters
- Shopping bag with quantity controls, subtotal, and delivery fee
- Cash-on-delivery checkout form with browser-persisted demo orders
- BDT formatting and Bangladesh-oriented delivery messaging

## Important: demo checkout only

This starter has no Firebase project, authentication, Firestore, Cloudflare Worker, R2 bucket, or production order API configured. The sample catalogue and cart are client-side, and a submitted demo order is saved only in the current browser. It is not sent to the shop and must not be used to accept real orders. Do not treat frontend checks as authorization or trust client-submitted prices or stock.

Before taking real orders, implement and deploy the trusted backend described in the SRS: Firebase ID-token verification, server-side price/stock validation, idempotent order creation with atomic inventory updates, authorization for staff actions, Firestore security rules, audit logging, and appropriate handling of customer data. Configure Firebase Authentication/Firestore and Cloudflare Worker/R2 credentials server-side; never put privileged credentials in client code. Also add the requested admin workflows, order tracking, returns, and analytics as backend-backed features.

## Project structure

- `src/app/page.js` — interactive storefront prototype
- `src/app/globals.css` — responsive visual system
- `src/app/layout.js` — app shell and SEO metadata
