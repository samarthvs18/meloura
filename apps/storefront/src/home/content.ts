export type HomeSection =
  | { kind: 'hero'; tagline: string; art: string; smallArt: string }
  | { kind: 'social'; handle: string; url: string }
  | { kind: 'editorial' | 'banner'; text: string };
export const sections: Array<HomeSection & { visible: boolean }> = [
  {
    kind: 'hero',
    visible: true,
    tagline: 'Somewhere between craving and poetry',
    art: '/studies/botanical-1000.webp',
    smallArt: '/studies/botanical-540.webp',
  },
  {
    kind: 'social',
    visible: true,
    handle: '@themeloura.in',
    url: 'https://www.instagram.com/themeloura.in/',
  },
];
