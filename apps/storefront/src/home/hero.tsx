import { Entrance } from './entrance';
import { BotanicalPath } from '../components/motion';
import type { HomeSection } from './content';
export function BotanicalHero({
  content,
  menu,
}: {
  content: Extract<HomeSection, { kind: 'hero' }>;
  menu: boolean;
}) {
  return (
    <Entrance>
      <div className="hero-spread">
        <div className="hero-type">
          <BotanicalPath path="M5 32 Q53 32 110 5 M36 30 Q43 13 62 12 Q53 26 36 30 M67 21 Q78 24 91 16 Q77 15 67 21" />
          <h1>MÉLOURA</h1>
          <p>{content.tagline}</p>
          {menu && (
            <a className="menu-cta" href="/shop">
              Explore the chocolate menu <span aria-hidden="true">→</span>
            </a>
          )}
        </div>
        <img
          className="botanical-plate"
          fetchPriority="high"
          src={content.art}
          srcSet={content.smallArt + ' 540w, ' + content.art + ' 1000w'}
          sizes="(max-width:639px) 90vw, 50vw"
          width="1000"
          height="670"
          alt="Decorative cacao engraving with ribbed pods and branching leaves"
        />
      </div>
    </Entrance>
  );
}
