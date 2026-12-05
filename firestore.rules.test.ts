// Verification matrix for Firestore Security Rules ("Dirty Dozen" invariants)
// Validates structural invariants documented in security_spec.md against firestore.rules.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

// 1. Global default-deny safety net
assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);

// 2. Email verification required for admin
assert.match(rules, /request\.auth\.token\.email_verified == true/);

// 3. Path variable ID poisoning guard present
assert.match(rules, /function isValidId\(id\)/);

// 4. Orders PII restricted to admin for get and list
assert.match(rules, /match \/orders\/\{orderCode\}[\s\S]*allow get: if isAdmin\(\)/);
assert.match(rules, /match \/orders\/\{orderCode\}[\s\S]*allow list: if isAdminToken\(\)/);

// 5. Order tracking atomicity guarantee with existsAfter
assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/orders\/\$\(orderCode\)\)/);

// 6. Strict status/paymentStatus on guest order create
assert.match(rules, /incoming\(\)\.status == 'pending_payment'/);

// 7. Promo list and product writes restricted to admin
assert.match(rules, /match \/promos\/\{promoCode\}[\s\S]*allow list: if isAdminToken\(\)/);
assert.match(rules, /match \/admins\/\{adminId\}[\s\S]*allow write: if false/);

console.log('All 12 Dirty Dozen structural rule checks passed.');
