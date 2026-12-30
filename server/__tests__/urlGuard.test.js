// Unit tests for server/utils/urlGuard.js. dns is mocked, so no real lookups happen.

jest.mock('dns', () => ({ promises: { lookup: jest.fn() } }));

const { lookup } = require('dns').promises;
const { assertPublicUrl } = require('../utils/urlGuard');

const resolvesTo = (...addresses) => lookup.mockResolvedValue(
  addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }))
);

beforeEach(() => {
  lookup.mockReset();
});

describe('assertPublicUrl', () => {
  test.each([
    'ftp://example.com/file',
    'file:///etc/passwd',
    'data:text/html,hello',
    'example.com/no-scheme',
    'not a url',
    '',
    undefined
  ])('rejects %p, which is not an http(s) URL', async (url) => {
    await expect(assertPublicUrl(url)).rejects.toMatchObject({ statusCode: 400 });
    expect(lookup).not.toHaveBeenCalled();
  });

  test('rejects whitespace, which could hide a second URL from the check', async () => {
    await expect(assertPublicUrl('http://a_b.example/ http://internal.example/'))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  test.each([
    'http://localhost/',
    'http://LOCALHOST:3000/',
    'http://localhost./',
    'http://app.localhost/',
    'http://0.0.0.0/',
    'http://127.0.0.1:5000/health',
    'http://127.1/',
    'http://2130706433/',
    'http://0x7f000001/',
    'http://10.0.0.1/',
    'http://100.64.0.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://172.16.0.1/',
    'http://172.31.255.255/',
    'http://192.168.1.1/',
    'http://user:pass@192.168.1.1/',
    'http:10.0.0.1/',
    'http://[::]/',
    'http://[::1]/',
    'http://[fc00::1]/',
    'http://[fd12:3456::1]/',
    'http://[fe80::1]/',
    'http://[::ffff:127.0.0.1]/'
  ])('rejects %s without a DNS lookup', async (url) => {
    await expect(assertPublicUrl(url)).rejects.toMatchObject({ statusCode: 400 });
    expect(lookup).not.toHaveBeenCalled();
  });

  test.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.0.1',
    '169.254.169.254',
    '::1',
    'fd00::1',
    'fe80::1',
    'fe80::1%eth0',
    '::ffff:10.0.0.1'
  ])('rejects a hostname resolving to %s', async (address) => {
    resolvesTo(address);
    await expect(assertPublicUrl('https://internal.example/'))
      .rejects.toMatchObject({ statusCode: 400 });
    expect(lookup).toHaveBeenCalledWith('internal.example', { all: true });
  });

  test('rejects when only one of several resolved addresses is private', async () => {
    resolvesTo('93.184.216.34', '10.0.0.1');
    await expect(assertPublicUrl('https://mixed.example/'))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  test('accepts a hostname whose addresses are all public', async () => {
    resolvesTo('93.184.216.34', '2606:4700::1111');
    await expect(assertPublicUrl('https://example.com/a?b=c')).resolves.toBeUndefined();
  });

  test.each([
    'http://8.8.8.8/',
    'http://172.15.0.1/',
    'http://172.32.0.1/',
    'http://169.253.0.1/',
    'http://[2606:4700::1111]/'
  ])('accepts public IP literal %s', async (url) => {
    await expect(assertPublicUrl(url)).resolves.toBeUndefined();
  });

  test('propagates DNS failures so an unresolvable host is never fetched', async () => {
    const dnsError = new Error('getaddrinfo ENOTFOUND missing.example');
    lookup.mockRejectedValue(dnsError);
    await expect(assertPublicUrl('https://missing.example/')).rejects.toBe(dnsError);
  });
});
