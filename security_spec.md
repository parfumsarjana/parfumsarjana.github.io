# Security Specification for Parfum Sarjana Marketplace

## 1. Data Invariants
1. **Product Integrity**: Only verified admins (`samdhiwani123@gmail.com` or `/admins/{uid}`) may create, update, or delete `/products/{productId}` documents. Public visitors can only read active products (`active == true`).
2. **PII Isolation**: Customer PII (`customerName`, `customerWhatsapp`, `address`) lives exclusively in `/orders/{orderCode}`, which has `allow get, list: if isAdmin()` and cannot be read or listed by guests.
3. **Atomic Tracking Projection**: Every guest order creation must atomically create `/orderTracking/{orderCode}` (containing only non-PII status summary and `whatsappLast4`) verified via `existsAfter(/databases/$(database)/documents/orders/$(orderCode))`.
4. **Strict Field & Timestamp Bounds**: Every write validates exact required/allowed keys (`hasAll` + `hasOnly`), string `.size()` bounds, positive numerical constraints, and server timestamp integrity (`request.time`).
5. **No Public Order Enumeration**: `allow list` on `/orders`, `/orderTracking`, and `/promos` is restricted strictly to verified admins.

## 2. The "Dirty Dozen" Attack Payloads
1. **Shadow Field Injection on Order**: Guest creates `/orders/PS-TEST-01` with extra `isAdminApproved: true` field -> **Expected: PERMISSION_DENIED**.
2. **Status Shortcutting on Order Create**: Guest creates `/orders/PS-TEST-02` with `status: "completed"` or `paymentStatus: "paid"` -> **Expected: PERMISSION_DENIED**.
3. **Orphaned Order Tracking**: Guest creates `/orderTracking/PS-FAKE-01` without a matching `/orders/PS-FAKE-01` in the same batch -> **Expected: PERMISSION_DENIED**.
4. **PII Read Attempt by Guest**: Unauthenticated user calls `getDoc` or `getDocs` on `/orders` -> **Expected: PERMISSION_DENIED**.
5. **Tracking Collection Scrape**: Unauthenticated user calls `getDocs(collection(db, 'orderTracking'))` -> **Expected: PERMISSION_DENIED**.
6. **Product Price Tampering**: Non-admin user attempts `updateDoc` on `/products/prod-1` to lower `minPrice` to `1` -> **Expected: PERMISSION_DENIED**.
7. **Unverified Admin Email Spoof**: User with `email: 'samdhiwani123@gmail.com'` and `email_verified: false` tries to write `/products/prod-2` -> **Expected: PERMISSION_DENIED**.
8. **ID Poisoning**: Attacker writes `/orders/${'A'.repeat(200)}` or `/orders/../../etc` -> **Expected: PERMISSION_DENIED**.
9. **Client Timestamp Forgery**: Guest creates `/orders/PS-TEST-03` with backdated `createdAt` instead of `request.time` -> **Expected: PERMISSION_DENIED**.
10. **Negative Total / Price**: Guest creates `/orders/PS-TEST-04` with `total: -50000` or `items: []` -> **Expected: PERMISSION_DENIED**.
11. **Promo List Scraping**: Unauthenticated user queries `getDocs(collection(db, 'promos'))` -> **Expected: PERMISSION_DENIED**.
12. **Self-Assigned Admin Escalation**: Authenticated non-admin user attempts `setDoc` on `/admins/{uid}` -> **Expected: PERMISSION_DENIED**.
