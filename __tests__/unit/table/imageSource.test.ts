import { IMAGE_USER_AGENT, imageSource } from '@/components/ui/imageSource';

describe('imageSource', () => {
  const card = 'https://cards.scryfall.io/small/front/a/b/abc.jpg?1';
  it('Android asks Scryfall for a picture with the app\'s own name, never the HTTP library\'s default', () => {
    expect(imageSource(card, 'android')).toEqual({ uri: card, headers: { 'User-Agent': IMAGE_USER_AGENT } });
    expect(imageSource('https://svgs.scryfall.io/card-symbols/W.svg', 'android').headers).toBeDefined();
    expect(IMAGE_USER_AGENT).not.toMatch(/okhttp/i);
  });
  it('iOS and web are unchanged, and so is a picture from anywhere else', () => {
    expect(imageSource(card, 'ios')).toEqual({ uri: card });
    expect(imageSource(card, 'web')).toEqual({ uri: card });
    expect(imageSource('https://example.com/a.jpg', 'android')).toEqual({ uri: 'https://example.com/a.jpg' });
  });
});
