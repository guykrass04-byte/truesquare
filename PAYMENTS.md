# Payments from India: findings (2026-12-01)

Answers SPEC.md open question 1. Checked against each provider's own pages on 2026-12-01. Nothing was signed up for.

| Provider | Indian individual? | Payout to India | Fee (on a $12 sale) | Merchant of record | License keys | Verdict |
|---|---|---|---|---|---|---|
| **Dodo Payments** | Yes, PAN only, no GST or company needed [HIGH] | Indian bank account; $5 + 1% per international payout (docs, per search) [MED] | 4% + 40¢, +1.5% for international cards ≈ $1.06 [HIGH] | Yes, handles customer tax incl. GST [HIGH] | Yes, with activation limits and validate API [HIGH] | **Pick** |
| **Polar** | Yes; India listed, works despite Stripe invite-only [HIGH] | Indian bank account in INR via Stripe Connect Express; no "borderless" accounts [HIGH] | Starter 5% + 50¢ ≈ $1.10 (orgs created after 2026-05-27) [HIGH] | Yes [HIGH] | Yes, with activation limits and validate API [HIGH] | Strong backup |
| **Gumroad** | Yes [HIGH] | Indian bank account in INR, paid Tuesdays [HIGH] | 10% + 50¢ ≈ $1.70; 30% via Discover [HIGH] | Yes, since 2025-01-01 [HIGH] | Yes (Gumroad license API, not re-checked today) [LOW] | Works, most expensive |
| **Lemon Squeezy** | Yes | PayPal only, unless Stripe pre-approved your account (invite-only in India since May 2024) [HIGH] | not re-checked; PayPal payouts reported at 3% (up to $30) [LOW] | Yes | Yes | Workable, but PayPal fees and FX hit |
| **ExtensionPay** | No in practice | Needs your own Stripe account, which is invite-only in India [MED] | Stripe + 5% ExtensionPay [LOW] | No (Stripe is not MoR) | Built for extensions | **Out** |
| **Paddle** | Unclear; no official confirmation for Indian sole traders [LOW] | Wire or Payoneer, monthly, $100 min, no INR [MED] | 5% + 50¢ | Yes | No native keys | Skip unless they confirm |

## Recommendation

Dodo Payments: built for Indian sellers, PAN-only onboarding, merchant of record (so no global VAT/GST work for you), native license keys the extension can check, and the lowest fee on a one-time sale. Polar is the backup with near-identical features.

Before signing up, check: Dodo's current India payout fee on the dashboard, and whether an extension (digital software) passes their product review. Income tax on the payouts is still yours to file in India.

## Sources

- https://docs.dodopayments.com/miscellaneous/faq (Q30, Q31, Q35: individuals with PAN, GST handling)
- https://dodopayments.com/pricing (4% + 15¢ India domestic, +1.5% international)
- https://docs.dodopayments.com/miscellaneous/pricing-and-fee-structure (payout fees, via search; not fetched)
- https://docs.dodopayments.com/features/license-keys
- https://polar.sh/docs/merchant-of-record/supported-countries.md (India listed; FAQ on Stripe invite-only)
- https://polar.sh/docs/merchant-of-record/fees.md
- https://polar.sh/docs/features/benefits/license-keys.md
- https://gumroad.com/help/article/13-getting-paid (India INR bank payouts)
- https://gumroad.com/pricing (10% + 50¢, MoR since 2025)
- https://docs.lemonsqueezy.com/help/getting-started/supported-countries (India footnote: PayPal unless Stripe pre-approved)
- https://extensionpay.com/articles/add-stripe-payments-to-chrome-extensions
- https://www.paddle.com/help/manage/get-paid/when-and-how-do-i-get-paid
