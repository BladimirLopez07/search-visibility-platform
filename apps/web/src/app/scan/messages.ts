import { isPublicScanError, type PublicScanError } from "@svp/core";

const SCAN_ERRORS: Record<PublicScanError, string> = {
  unreachable: "We couldn't reach this site. Check the address and try again.",
  blocked_by_site: "This site's firewall blocked our scanner. Allow SVPBot in Cloudflare or your security plugin, then try again.",
  blocked_address: "That address can't be scanned.",
  robots_disallowed: "This site asks crawlers not to visit, so we didn't scan it.",
  not_html: "That address doesn't return a web page.",
  timeout: "The site took too long to respond. Try again in a few minutes.",
  internal: "Something went wrong on our side. Try again in a minute.",
};

export const scanErrorMessage = (code: string | null) => SCAN_ERRORS[code && isPublicScanError(code) ? code : "internal"];

export const FORM_MESSAGES = {
  captcha: "Please complete the security check and try again.",
  invalid_url: "Enter a website address, like example.com.",
  rate_limited: "You've run several scans recently. Try again in an hour, or sign in for more.",
  unavailable: "Scanning is unavailable right now. Try again in a minute.",
} as const;
