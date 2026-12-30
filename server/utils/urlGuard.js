const net = require('net');
const dns = require('dns').promises;

// SSRF guard for URLs the server fetches on behalf of a client.
//
// NOT covered:
// - Redirects: only the submitted URL is checked, so a public page that
//   redirects to an internal address is not caught here.
// - DNS rebinding: the HTTP client resolves the hostname again when it
//   connects, so a name that changes its answer after this check gets through.

// Kept as two lists because a BlockList treats IPv4 and IPv4-mapped IPv6
// addresses as equivalent: with ::ffff:0:0/96 in a shared list, every IPv4
// address could match.
const blockedIPv4 = new net.BlockList();
blockedIPv4.addSubnet('0.0.0.0', 8, 'ipv4'); // "this" network
blockedIPv4.addSubnet('10.0.0.0', 8, 'ipv4'); // private
blockedIPv4.addSubnet('100.64.0.0', 10, 'ipv4'); // carrier-grade NAT
blockedIPv4.addSubnet('127.0.0.0', 8, 'ipv4'); // loopback
blockedIPv4.addSubnet('169.254.0.0', 16, 'ipv4'); // link-local, cloud metadata
blockedIPv4.addSubnet('172.16.0.0', 12, 'ipv4'); // private
blockedIPv4.addSubnet('192.168.0.0', 16, 'ipv4'); // private

const blockedIPv6 = new net.BlockList();
blockedIPv6.addAddress('::', 'ipv6'); // unspecified
blockedIPv6.addAddress('::1', 'ipv6'); // loopback
blockedIPv6.addSubnet('::ffff:0:0', 96, 'ipv6'); // IPv4-mapped
blockedIPv6.addSubnet('fc00::', 7, 'ipv6'); // unique local
blockedIPv6.addSubnet('fe80::', 10, 'ipv6'); // link-local

function badUrl(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function isBlockedAddress(address) {
  const ip = address.split('%')[0]; // drop an IPv6 zone id (fe80::1%eth0)
  return net.isIPv4(ip)
    ? blockedIPv4.check(ip, 'ipv4')
    : blockedIPv6.check(ip, 'ipv6');
}

/**
 * Resolves if `url` is an http(s) URL whose host is public. Rejects with a
 * statusCode 400 error if it is not, or with the DNS error if the hostname
 * cannot be resolved.
 */
async function assertPublicUrl(url) {
  // getLinkPreview splits its input on whitespace and may fetch a later URL
  // than the one parsed here, so whitespace is not allowed.
  if (typeof url !== 'string' || /\s/.test(url)) {
    throw badUrl('URL must be a valid http or https URL');
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch (_) {
    throw badUrl('URL must be a valid http or https URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw badUrl('URL must be a valid http or https URL');
  }

  // URL already lowercases the host and normalizes IPv4 forms such as
  // 127.1 or 0x7f000001 to dotted decimal.
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');

  let blocked;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    blocked = true;
  } else if (net.isIP(hostname)) {
    blocked = isBlockedAddress(hostname);
  } else {
    const addresses = await dns.lookup(hostname, { all: true });
    blocked = addresses.some(({ address }) => isBlockedAddress(address));
  }

  if (blocked) {
    throw badUrl('URL must not point to a local or private address');
  }
}

module.exports = { assertPublicUrl };
