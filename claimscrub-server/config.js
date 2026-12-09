// Settings shared across the server. Change the price here, in one place.
module.exports = {
  REPORT_PRICE_CENTS: 2000, // $20.00 flat — never a percentage of anything.
  CURRENCY: 'usd',

  // Shown on Stripe's payment page, just above the Pay button (Markdown allowed,
  // up to 1,200 characters). Keep it in line with the Terms of Service.
  REFUND_NOTICE: '**All sales are final — no refunds.** Your ClaimScrub report is a digital product delivered instantly after payment.',

  // The page Stripe sends the customer back to after paying or cancelling.
  // The tool page reads the report id from the address and picks up from there.
  SUCCESS_PATH: process.env.SUCCESS_PATH || '/claimscrub-tool.html',
  CANCEL_PATH: process.env.CANCEL_PATH || '/claimscrub-tool.html',

  // Limits on what /api/audit accepts, so a bad or hostile request can't flood it.
  MAX_ITEMS: 500,

  // How long data is kept before it is deleted automatically (see retention.js).
  // Keep these in line with the Privacy Policy.
  RETENTION: {
    unpaidReportDays: 30,     // reports nobody paid for
    paidReportDays: 90,       // paid reports (the customer can reopen them until then)
    feedbackBillTextDays: 30, // bill text someone chose to attach to feedback
    feedbackDays: 365,        // the feedback messages themselves
  },
};
