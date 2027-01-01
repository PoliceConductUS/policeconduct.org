// The forms API's reply when reCAPTCHA scores a submission below the minimum
// score. The API blocks and logs it on purpose, so the page does not report
// it to Sentry as a site error.
export const BOT_BLOCK_ERROR = "reCAPTCHA risk score too low.";

export const isBotBlock = (message) => message === BOT_BLOCK_ERROR;
