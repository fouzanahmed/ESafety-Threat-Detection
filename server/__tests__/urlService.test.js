// Unit tests for server/services/urlService.js: the pure helpers and the SSRF
// guard in extractContent. No network access: dns, axios, getLinkPreview and
// videoDownloadService (which touches the filesystem on construction) are mocked.

jest.mock('../utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn()
}));
jest.mock('dns', () => ({ promises: { lookup: jest.fn() } }));
jest.mock('axios',() => ({ get: jest.fn() }));
jest.mock('link-preview-js', () => ({ getLinkPreview: jest.fn() }));
jest.mock('../services/videoDownloadService', () => ({ downloadAndAnalyze: jest.fn() }));

const { lookup } = require('dns').promises;
const axios = require('axios');
const { getLinkPreview } = require('link-preview-js');
const videoDownloadService = require('../services/videoDownloadService');
const urlService = require('../services/urlService');

function expectNoFetch() {
  expect(axios.get).not.toHaveBeenCalled();
  expect(getLinkPreview).not.toHaveBeenCalled();
  expect(videoDownloadService.downloadAndAnalyze).not.toHaveBeenCalled();
}

beforeEach(() => {
  jest.resetAllMocks();
});

describe('urlService.extractContent', () => {
  test('rethrows the guard error for an internal address without fetching', async () => {
    await expect(urlService.extractContent('http://169.254.169.254/latest/meta-data/'))
      .rejects.toMatchObject({
        statusCode: 400,
        message: 'URL must not point to a local or private address'
      });
    expectNoFetch();
  });

  test.each([
    'https://internal.example/',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://x.com/user'
  ])('rejects %s without fetching when it resolves to a private address', async (url) => {
    lookup.mockResolvedValue([{ address: '10.0.0.1', family: 4 }]);
    await expect(urlService.extractContent(url)).rejects.toMatchObject({ statusCode: 400 });
    expectNoFetch();
  });

  test('extracts content from a host with a public address', async () => {
    lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    getLinkPreview.mockResolvedValue({ title: 'Example' });
    axios.get.mockResolvedValue({ data: '<p>Hello</p>' });

    await expect(urlService.extractContent('https://example.com/'))
      .resolves.toMatchObject({ type: 'web', title: 'Example', text: 'Hello' });
  });

  test('keeps the generic error, without fetching, when the DNS lookup fails', async () => {
    lookup.mockRejectedValue(new Error('getaddrinfo ENOTFOUND missing.example'));
    const error = await urlService.extractContent('https://missing.example/').catch((e) => e);
    expect(error.message).toBe('Failed to extract content from URL');
    expect(error.statusCode).toBeUndefined();
    expectNoFetch();
  });
});

describe('urlService.detectContentType', () => {
  test.each([
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ',
    'https://www.tiktok.com/@user/video/123',
    'https://vimeo.com/76979871',
    'https://www.instagram.com/reel/Cabc123/',
    'https://www.instagram.com/reels/Cabc123/',
    'https://www.instagram.com/p/Cabc123/',
    'HTTPS://WWW.YOUTUBE.COM/watch?v=dQw4w9WgXcQ',
    'youtube.com/watch?v=dQw4w9WgXcQ'
  ])('%s -> video', (url) => {
    expect(urlService.detectContentType(url)).toBe('video');
  });

  test.each([
    'https://www.instagram.com/someuser/',
    'https://www.instagram.com/popular/',
    'https://twitter.com/user/status/1',
    'https://x.com/user/status/1',
    'https://mobile.twitter.com/user',
    'https://www.facebook.com/page',
    'https://old.reddit.com/r/test'
  ])('%s -> social', (url) => {
    expect(urlService.detectContentType(url)).toBe('social');
  });

  test.each([
    // Hosts that merely contain a platform domain as a substring
    'https://www.netflix.com/browse',
    'https://www.dropbox.com/s/abc',
    'https://box.com/files',
    'https://notreddit.com/r/test',
    'https://myyoutube.com/watch?v=dQw4w9WgXcQ',
    'https://fakeinstagram.com/p/abc',
    // Platform domain appears only in the path or query
    'https://example.com/redirect?to=https://x.com/user',
    'https://evil.example/youtube.com/watch?v=dQw4w9WgXcQ',
    // Platform domain used as a prefix of an unrelated host
    'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
    'https://example.com/',
    'not a url',
    ''
  ])('%s -> web', (url) => {
    expect(urlService.detectContentType(url)).toBe('web');
  });
});

describe('urlService.detectSocialPlatform', () => {
  test.each([
    ['https://www.instagram.com/someuser/', 'instagram'],
    ['https://twitter.com/user', 'twitter'],
    ['https://x.com/user', 'twitter'],
    ['https://www.x.com/user', 'twitter'],
    ['https://www.facebook.com/page', 'facebook'],
    ['https://m.facebook.com/page', 'facebook'],
    ['https://www.reddit.com/r/test', 'reddit'],
    ['https://www.netflix.com/browse', 'unknown'],
    ['https://www.dropbox.com/s/abc', 'unknown'],
    ['https://example.com/?ref=reddit.com', 'unknown'],
    ['not a url', 'unknown']
  ])('%s -> %s', (url, expected) => {
    expect(urlService.detectSocialPlatform(url)).toBe(expected);
  });
});

describe('urlService.extractYouTubeId', () => {
  test.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/v/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ']
  ])('%s -> %s', (url, expected) => {
    expect(urlService.extractYouTubeId(url)).toBe(expected);
  });

  test.each([
    'https://www.youtube.com/',
    'https://vimeo.com/76979871',
    'https://youtu.be/short'
  ])('%s -> null', (url) => {
    expect(urlService.extractYouTubeId(url)).toBeNull();
  });
});

describe('urlService.stripHtml', () => {
  test('removes tags and collapses whitespace', () => {
    expect(urlService.stripHtml('<p>Hello   <b>world</b></p>\n\n<div>again</div>'))
      .toBe('Hello world again');
  });

  test('drops script and style blocks including their contents', () => {
    const html =
      '<html><head><style>body { color: red; }</style></head>' +
      '<body>Visible<script>alert("hidden")</script> text</body></html>';
    expect(urlService.stripHtml(html)).toBe('Visible text');
  });

  test('handles attributes and mixed-case tags', () => {
    expect(urlService.stripHtml('<A HREF="https://x.com">link</A><SCRIPT type="x">bad()</SCRIPT>'))
      .toBe('link');
  });

  test('returns empty string for markup-only input', () => {
    expect(urlService.stripHtml('  <br/> <hr> ')).toBe('');
  });
});
